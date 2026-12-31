"""Edit on the Glass Studio page opens the editor."""

from conftest import SCREENS, URL, glass_cards
from playwright.sync_api import expect
import pytest


def _go(page, path):
    """Move inside the open page, as Home Assistant's own links do."""
    page.evaluate(
        """path => { history.pushState(null, "", path);
        window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } })); }""",
        path,
    )


def _edit(page):
    page.get_by_role("button", name="Edit Glass Home").click(timeout=30_000)


def _expect_editor(page):
    expect(page.locator("dialog.glass-studio-dialog[open] glass-studio")).to_be_visible(timeout=40_000)


@pytest.mark.parametrize("screen", SCREENS)
def test_edit_opens_the_editor(open_page, screen):
    page = open_page(screen)
    page.goto(f"{URL}/glass-studio")
    glass_cards(page, present=True)
    page.reload()
    _edit(page)
    _expect_editor(page)


def test_edit_works_in_a_tab_from_before_glass_cards(open_page):
    """Home Assistant loads the card files once per page load; the tab here loaded none."""
    page = open_page()
    page.goto(f"{URL}/glass-studio")
    glass_cards(page, present=False)
    page.goto(f"{URL}/glass-home/home")
    page.locator("hui-root").wait_for(state="attached", timeout=40_000)
    page.wait_for_timeout(2000)  # the card files load after the dashboard appears
    glass_cards(page, present=True)
    _go(page, "/glass-studio")
    _edit(page)
    _expect_editor(page)


def test_edit_says_when_the_editor_is_missing(open_page):
    page = open_page()
    page.goto(f"{URL}/glass-studio")
    glass_cards(page, present=True)
    page.route("**/glass-editor.js*", lambda route: route.fulfill(status=404, body=""))
    page.reload()
    _edit(page)
    expect(page.get_by_role("alert")).to_contain_text("glass-editor.js could not be loaded (error 404)", timeout=20_000)
    expect(page.get_by_role("button", name="Edit Glass Home")).to_be_enabled()
