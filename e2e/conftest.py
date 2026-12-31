"""A real Home Assistant with Glass Cards and its demo devices, and a browser signed in to it.

Run these on their own: python -m pytest e2e (needs e2e/requirements.txt, and port 8123 free).
"""

from contextlib import contextmanager
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import time
import urllib.parse
import urllib.request

from playwright.sync_api import sync_playwright
import pytest

ROOT = Path(__file__).parents[1]
OUTPUT = Path(__file__).parent / "output"
URL = "http://localhost:8123"
GLASS_CARDS = "v1.12.5"
RESOURCE = "/local/community/glass-cards/glass-cards.js?v=test"
SCREENS = {
    "pc": {"width": 1280, "height": 800},
    "tablet": {"width": 820, "height": 1180},
    "phone": {"width": 390, "height": 844},
}


def _get(path, token):
    request = urllib.request.Request(URL + path, headers={"Authorization": f"Bearer {token}"})
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.load(response)


def _post(path, data, token=None, form=False):
    body = urllib.parse.urlencode(data) if form else json.dumps(data)
    headers = {} if form else {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    request = urllib.request.Request(URL + path, body.encode(), headers)
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.load(response)


def _install_glass_cards(target):
    url = f"https://codeload.github.com/martinargalas/glass-cards/tar.gz/refs/tags/{GLASS_CARDS}"
    with urllib.request.urlopen(url, timeout=120) as response:
        archive = tarfile.open(fileobj=io.BytesIO(response.read()))
    target.mkdir(parents=True)
    for member in archive.getmembers():
        parts = Path(member.name).parts
        if member.isfile() and len(parts) == 3 and parts[1] == "dist":
            (target / parts[2]).write_bytes(archive.extractfile(member).read())


@pytest.fixture(scope="session")
def tokens(tmp_path_factory):
    """Start Home Assistant with Glass Cards, a first user and this integration."""
    config = tmp_path_factory.mktemp("config")
    shutil.copytree(ROOT / "custom_components", config / "custom_components")
    _install_glass_cards(config / "www/community/glass-cards")
    (config / "configuration.yaml").write_text("frontend:\nconfig:\nlovelace:\ninput_boolean:\ndemo:\n")
    OUTPUT.mkdir(exist_ok=True)
    # The first start installs packages, and what needs one of them too early fails for good
    # (the demo devices did, on GitHub). So start once for the packages, then for the tests.
    with _home_assistant(tmp_path_factory.mktemp("packages"), "home-assistant-packages.log"):
        installs, quiet = -1, 0
        for _ in range(240):
            log = (OUTPUT / "home-assistant-packages.log").read_text()
            count = log.count("Attempting install of")
            quiet = quiet + 1 if count == installs and "Home Assistant initialized" in log else 0
            installs = count
            if quiet == 12:
                break
            time.sleep(1)
    with _home_assistant(config, "home-assistant.log") as process:
        yield _onboard(process)


@contextmanager
def _home_assistant(config, log_name):
    if not (config / "configuration.yaml").exists():
        (config / "configuration.yaml").write_text("frontend:\ndemo:\n")
    with (OUTPUT / log_name).open("w") as log:
        process = subprocess.Popen(
            [sys.executable, "-m", "homeassistant", "-v", "-c", str(config)], stdout=log, stderr=log
        )
        try:
            yield process
        finally:
            process.terminate()
            process.wait(60)


def _onboard(process):
    for _ in range(300):
        assert process.poll() is None, "Home Assistant stopped, see output/home-assistant.log"
        try:
            urllib.request.urlopen(f"{URL}/api/onboarding", timeout=5).close()
            break
        except OSError:
            time.sleep(1)
    client = f"{URL}/"
    code = _post(
        "/api/onboarding/users",
        {"client_id": client, "name": "Test", "username": "test", "password": "test-only", "language": "en"},
    )["auth_code"]
    tokens = _post(
        "/auth/token", {"grant_type": "authorization_code", "code": code, "client_id": client}, form=True
    )
    token = tokens["access_token"]
    for step in ("core_config", "analytics"):
        _post(f"/api/onboarding/{step}", {}, token)
    _post("/api/onboarding/integration", {"client_id": client, "redirect_uri": client}, token)
    flow = _post("/api/config/config_entries/flow", {"handler": "aetosone_glass_home"}, token)
    entry = _post(f"/api/config/config_entries/flow/{flow['flow_id']}", {"dashboard": True}, token)
    assert entry["type"] == "create_entry"
    # the first start installs packages; pages opened meanwhile stay on Home Assistant's "Loading"
    for _ in range(120):
        if _get("/api/config", token)["state"] == "RUNNING" and any(
            state["entity_id"] == "light.bed_light" for state in _get("/api/states", token)
        ):
            return tokens
        time.sleep(1)
    pytest.fail(f"Home Assistant did not start with its demo devices:\n{(OUTPUT / 'home-assistant.log').read_text()[-6000:]}")


@pytest.fixture(scope="session")
def browser():
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        yield browser
        browser.close()


@pytest.fixture
def open_page(browser, tokens, request):
    """Open the page a test works in, signed in, and keep a picture of how it ended."""
    contexts = []

    def _open(screen="pc"):
        context = browser.new_context(viewport=SCREENS[screen])
        contexts.append(context)
        saved = {**tokens, "hassUrl": URL, "clientId": f"{URL}/", "expires": int(time.time() * 1000) + 1_500_000}
        context.add_init_script(f"localStorage.setItem('hassTokens', {json.dumps(json.dumps(saved))})")
        return context.new_page()

    yield _open
    for context in contexts:
        print(context.pages[0].url, context.pages[0].locator("body").aria_snapshot()[:1500], sep="\n")
        context.pages[0].screenshot(path=OUTPUT / f"{request.node.name}.png")
        context.close()


def ws(page, message):
    page.wait_for_function("document.querySelector('home-assistant')?.hass?.user")
    return page.evaluate("m => document.querySelector('home-assistant').hass.callWS(m)", message)


def glass_cards(page, present):
    """Add or remove the Glass Cards resource."""
    found = [r for r in ws(page, {"type": "lovelace/resources"}) if "glass-cards" in r["url"]]
    if present and not found:
        ws(page, {"type": "lovelace/resources/create", "res_type": "module", "url": RESOURCE})
    for resource in [] if present else found:
        ws(page, {"type": "lovelace/resources/delete", "resource_id": resource["id"]})
