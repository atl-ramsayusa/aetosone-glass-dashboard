"""The Smart Home dashboard shows the home and follows its changes by itself."""

from conftest import OUTPUT, SCREENS, URL, glass_cards, ws
from playwright.sync_api import expect
import pytest

ROOMS = {
    "living_room": ["Living Room RGBWW Lights", "Living Room Window", "Living Room"],
    "kitchen": ["Kitchen Lights", "Kitchen Window"],
    "bedroom": ["Bedroom", "Bedroom Curtains"],
}
STRATEGY = {"strategy": {"type": "custom:aetosone-smart-home"}}


@pytest.fixture
def smart_home(open_page):
    """Open the dashboard; make it the first time."""

    def _open(screen="pc"):
        page = open_page(screen)
        page.goto(f"{URL}/glass-studio")
        glass_cards(page, present=True)
        boards = ws(page, {"type": "lovelace/dashboards/list"})
        if not any(b["url_path"] == "smart-home" for b in boards):
            ws(page, {"type": "lovelace/dashboards/create", "url_path": "smart-home", "title": "Smart Home", "mode": "storage"})
            for device in ws(page, {"type": "config/device_registry/list"}):
                for area, names in ROOMS.items():
                    if device["name"] in names:
                        ws(page, {"type": "config/device_registry/update", "device_id": device["id"], "area_id": area})
        ws(page, {"type": "lovelace/config/save", "url_path": "smart-home", "config": STRATEGY})
        page.goto(f"{URL}/smart-home/home")
        expect(page.locator("aetosone-badges").first).to_be_visible(timeout=40_000)
        return page

    return _open


def _device(page, name):
    return next(d for d in ws(page, {"type": "config/device_registry/list"}) if d["name"] == name)


def _details(inside, name):
    return inside.get_by_role("button", name=f"Details of {name}", exact=True)


@pytest.mark.parametrize("screen", SCREENS)
def test_shows_the_home(smart_home, screen):
    page = smart_home(screen)
    expect(page.locator("hui-error-card")).to_have_count(0)
    expect(page.locator("glass-people").locator("visible=true").first).to_be_visible()
    expect(page.locator("glass-clock-weather").locator("visible=true").first).to_be_visible()
    lights = page.get_by_role("listitem").filter(has_text="Lights")
    expect(lights).to_contain_text("on")
    page.wait_for_timeout(1500)
    page.screenshot(path=OUTPUT / f"smart-home-{screen}.png")

    lights.click()
    popup = page.get_by_role("dialog", name="All devices")
    expect(_details(popup, "Bed Light")).to_be_visible(timeout=15_000)
    expect(_details(popup, "Hvac")).to_have_count(0)
    page.wait_for_timeout(1500)
    page.screenshot(path=OUTPUT / f"smart-home-{screen}-devices.png")

    _details(popup, "Bed Light").click()
    dialog = page.get_by_role("dialog", name="Bed Light")
    expect(dialog.locator(".rows > :not(h4)").first).to_be_visible()
    expect(dialog).to_contain_text("Working")
    page.screenshot(path=OUTPUT / f"smart-home-{screen}-details.png")


def test_follows_rooms_names_and_devices(smart_home):
    page = smart_home()
    device = _device(page, "Bed Light")
    area = ws(page, {"type": "config/area_registry/create", "name": "Attic"})
    ws(page, {"type": "config/device_registry/update", "device_id": device["id"], "area_id": area["area_id"]})
    expect(page.locator("glass-room-card").filter(has_text="Attic")).to_be_visible(timeout=10_000)

    page.get_by_role("listitem").filter(has_text="Attic").click()
    expect(_details(page, "Bed Light").locator("visible=true")).to_be_visible(timeout=10_000)
    ws(page, {"type": "config/device_registry/update", "device_id": device["id"], "name_by_user": "Reading lamp"})
    expect(_details(page, "Reading lamp").locator("visible=true")).to_be_visible(timeout=10_000)

    ws(page, {"type": "config/device_registry/update", "device_id": device["id"], "disabled_by": "user"})
    expect(page.locator("glass-room-card").filter(has_text="Attic")).to_have_count(0, timeout=20_000)
    ws(page, {"type": "config/device_registry/update", "device_id": device["id"], "disabled_by": None, "area_id": None, "name_by_user": None})
    ws(page, {"type": "config/area_registry/delete", "area_id": area["area_id"]})


def test_a_new_entity_appears(smart_home):
    page = smart_home()
    expect(_details(page, "Garden pump")).to_have_count(0)
    made = ws(page, {"type": "input_boolean/create", "name": "Garden pump"})
    expect(_details(page, "Garden pump").locator("visible=true").first).to_be_visible(timeout=10_000)
    ws(page, {"type": "input_boolean/delete", "input_boolean_id": made["id"]})
    expect(_details(page, "Garden pump")).to_have_count(0, timeout=10_000)


def test_settings_change_the_dashboard(smart_home):
    """The form is Home Assistant's own; what it saves is what the dashboard is built from."""
    page = smart_home()
    page.get_by_role("button", name="Edit dashboard").click()
    form = page.locator("aetosone-smart-home-editor")
    form.get_by_text("Badges", exact=True).click()
    form.get_by_role("switch", name="Badges by category").press("Space")
    page.wait_for_timeout(500)
    page.screenshot(path=OUTPUT / "smart-home-settings.png")
    page.get_by_role("button", name="Save").click()
    expect(page.get_by_role("listitem").filter(has_text="Lights")).to_have_count(0, timeout=10_000)
    saved = ws(page, {"type": "lovelace/config", "url_path": "smart-home"})
    assert saved == {"strategy": {**STRATEGY["strategy"], "show_categories": False}}

    page.goto(f"{URL}/glass-studio")
    expect(page.get_by_text("Builds itself").first).to_be_visible(timeout=30_000)
    expect(page.get_by_role("button", name="Edit Smart Home")).to_have_count(0)
