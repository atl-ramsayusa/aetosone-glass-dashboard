"""AetosOne Glass Home: adds the Glass Home dashboard to Home Assistant.

The dashboard is an ordinary stored one, so the visual editor and Dashboard Studio
can change it. The bundled dashboard.yaml is only its first content.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

from homeassistant.components import frontend
from homeassistant.components.lovelace.const import (
    LOVELACE_DATA,
    MODE_STORAGE,
    ConfigNotFound,
)
from homeassistant.components.lovelace.dashboard import LovelaceStorage
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryError
from homeassistant.helpers import issue_registry as ir
from homeassistant.util.yaml import load_yaml_dict

from .const import (
    DOMAIN,
    GLASS_CARDS_URL,
    ICON,
    ISSUE_NO_GLASS_CARDS,
    TITLE,
    URL_PATH,
)

ITEM = {
    "id": DOMAIN,
    "url_path": URL_PATH,
    "title": TITLE,
    "icon": ICON,
    "show_in_sidebar": True,
    "require_admin": False,
}


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Register the dashboard; fill it in the first time."""
    dashboards = hass.data[LOVELACE_DATA].dashboards
    if URL_PATH in dashboards:
        raise ConfigEntryError(
            translation_domain=DOMAIN, translation_key="address_taken"
        )

    store = LovelaceStorage(hass, ITEM)
    try:
        await store.async_load(False)
    except ConfigNotFound:
        await store.async_save(await hass.async_add_executor_job(_bundled))

    dashboards[URL_PATH] = store
    frontend.async_register_built_in_panel(
        hass,
        "lovelace",
        sidebar_title=TITLE,
        sidebar_icon=ICON,
        frontend_url_path=URL_PATH,
        config={"mode": MODE_STORAGE},
        require_admin=False,
    )

    await _async_check_glass_cards(hass)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Take the dashboard out of the sidebar. Its content stays stored."""
    frontend.async_remove_panel(hass, URL_PATH)
    hass.data[LOVELACE_DATA].dashboards.pop(URL_PATH, None)
    ir.async_delete_issue(hass, DOMAIN, ISSUE_NO_GLASS_CARDS)
    return True


async def async_remove_entry(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Delete the stored dashboard with the integration."""
    await LovelaceStorage(hass, ITEM).async_delete()


def _bundled() -> dict[str, Any]:
    """Read the dashboard that comes with the integration."""
    return load_yaml_dict(str(Path(__file__).parent / "dashboard.yaml"))


async def _async_check_glass_cards(hass: HomeAssistant) -> None:
    """Raise a repair while the Glass Cards resource is missing."""
    resources = hass.data[LOVELACE_DATA].resources
    if not getattr(resources, "loaded", True):
        await resources.async_load()
        resources.loaded = True

    if any("glass-cards" in item.get("url", "") for item in resources.async_items()):
        ir.async_delete_issue(hass, DOMAIN, ISSUE_NO_GLASS_CARDS)
        return

    ir.async_create_issue(
        hass,
        DOMAIN,
        ISSUE_NO_GLASS_CARDS,
        is_fixable=False,
        severity=ir.IssueSeverity.WARNING,
        translation_key=ISSUE_NO_GLASS_CARDS,
        translation_placeholders={"url": GLASS_CARDS_URL},
        learn_more_url=GLASS_CARDS_URL,
    )
