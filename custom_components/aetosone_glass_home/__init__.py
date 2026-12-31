"""Aetosone-Glass-dashboard: the Glass Studio page, Smart Home and the Glass Home dashboard.

Glass Studio lists the dashboards and opens them in Dashboard Studio, the editor that
comes with Glass Cards. Glass Home is optional and an ordinary stored dashboard, so the
visual editor and Dashboard Studio can change it. The bundled dashboard.yaml is only its
first content.

Smart Home is a dashboard that builds itself in the browser (www/smart-home.js). It is offered
under Settings > Dashboards > Add dashboard.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig
from homeassistant.components.lovelace.const import (
    LOVELACE_DATA,
    MODE_STORAGE,
    ConfigNotFound,
)
from homeassistant.components.lovelace.dashboard import LovelaceStorage
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryError
from homeassistant.helpers import config_validation as cv, issue_registry as ir
from homeassistant.helpers.typing import ConfigType
from homeassistant.loader import async_get_integration
from homeassistant.util.yaml import load_yaml_dict

from .const import (
    CONF_DASHBOARD,
    DOMAIN,
    GLASS_CARDS_URL,
    ICON,
    ISSUE_NO_GLASS_CARDS,
    STATIC_URL,
    STUDIO_ICON,
    STUDIO_TITLE,
    STUDIO_URL_PATH,
    TITLE,
    URL_PATH,
)

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

ITEM = {
    "id": DOMAIN,
    "url_path": URL_PATH,
    "title": TITLE,
    "icon": ICON,
    "show_in_sidebar": True,
    "require_admin": False,
}


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Serve the page's code. Once: a path cannot be registered again on reload."""
    await hass.http.async_register_static_paths(
        [StaticPathConfig(STATIC_URL, str(Path(__file__).parent / "www"), True)]
    )
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Add the Glass Studio page and, if this entry has it, the dashboard."""
    with_dashboard = entry.data.get(CONF_DASHBOARD, True)
    taken = hass.data.get(frontend.DATA_PANELS, {})
    for path in (STUDIO_URL_PATH, *([URL_PATH] if with_dashboard else [])):
        if path in taken or path in hass.data[LOVELACE_DATA].dashboards:
            raise ConfigEntryError(
                translation_domain=DOMAIN,
                translation_key="address_taken",
                translation_placeholders={"path": path},
            )

    if with_dashboard:
        await _async_add_dashboard(hass)
    await _async_add_studio(hass)
    frontend.add_extra_js_url(hass, await _async_smart_home_url(hass))
    await _async_check_glass_cards(hass)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Take both out of the sidebar. The dashboard's content stays stored."""
    frontend.async_remove_panel(hass, STUDIO_URL_PATH)
    frontend.remove_extra_js_url(hass, await _async_smart_home_url(hass))
    if entry.data.get(CONF_DASHBOARD, True):
        frontend.async_remove_panel(hass, URL_PATH)
        hass.data[LOVELACE_DATA].dashboards.pop(URL_PATH, None)
    ir.async_delete_issue(hass, DOMAIN, ISSUE_NO_GLASS_CARDS)
    return True


async def async_remove_entry(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Delete the stored dashboard with the integration."""
    if entry.data.get(CONF_DASHBOARD, True):
        await LovelaceStorage(hass, ITEM).async_delete()


async def _async_add_dashboard(hass: HomeAssistant) -> None:
    """Register the dashboard; fill it in the first time."""
    store = LovelaceStorage(hass, ITEM)
    try:
        await store.async_load(False)
    except ConfigNotFound:
        await store.async_save(await hass.async_add_executor_job(_bundled))

    hass.data[LOVELACE_DATA].dashboards[URL_PATH] = store
    frontend.async_register_built_in_panel(
        hass,
        "lovelace",
        sidebar_title=TITLE,
        sidebar_icon=ICON,
        frontend_url_path=URL_PATH,
        config={"mode": MODE_STORAGE},
        require_admin=False,
    )


async def _async_add_studio(hass: HomeAssistant) -> None:
    """Register the page that opens the editor. Only administrators can save dashboards."""
    version = (await async_get_integration(hass, DOMAIN)).version
    await panel_custom.async_register_panel(
        hass,
        frontend_url_path=STUDIO_URL_PATH,
        webcomponent_name="aetosone-glass-studio",
        sidebar_title=STUDIO_TITLE,
        sidebar_icon=STUDIO_ICON,
        module_url=f"{STATIC_URL}/glass-studio.js?v={version}",
        config={"glass_cards_url": GLASS_CARDS_URL},
        require_admin=True,
    )


async def _async_smart_home_url(hass: HomeAssistant) -> str:
    """Return the address of Smart Home's code. A new version is a new address."""
    version = (await async_get_integration(hass, DOMAIN)).version
    return f"{STATIC_URL}/smart-home.js?v={version}"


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
