from homeassistant.components.frontend import DATA_EXTRA_MODULE_URL, DATA_PANELS
from homeassistant.components.lovelace.const import LOVELACE_DATA
from homeassistant.config_entries import ConfigEntryState
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.helpers import issue_registry as ir
from homeassistant.setup import async_setup_component
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.aetosone_glass_home.const import (
    CONF_DASHBOARD,
    DOMAIN,
    ISSUE_NO_GLASS_CARDS,
    STUDIO_URL_PATH,
    URL_PATH,
)


async def _add(hass, dashboard=True):
    assert await async_setup_component(hass, "lovelace", {})
    flow = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "user"})
    assert flow["type"] is FlowResultType.FORM
    done = await hass.config_entries.flow.async_configure(
        flow["flow_id"], {CONF_DASHBOARD: dashboard}
    )
    await hass.async_block_till_done()
    assert done["type"] is FlowResultType.CREATE_ENTRY
    return done["result"]


async def test_adds_the_dashboard(hass):
    entry = await _add(hass)
    assert entry.state is ConfigEntryState.LOADED
    assert hass.data[DATA_PANELS][URL_PATH].sidebar_title == "Glass Home"
    config = await hass.data[LOVELACE_DATA].dashboards[URL_PATH].async_load(False)
    assert config["views"][0]["cards"][0]["type"] == "custom:glass-dashboard"


async def test_an_edit_survives_a_reload(hass):
    entry = await _add(hass)
    await hass.data[LOVELACE_DATA].dashboards[URL_PATH].async_save({"views": []})
    assert await hass.config_entries.async_reload(entry.entry_id)
    config = await hass.data[LOVELACE_DATA].dashboards[URL_PATH].async_load(False)
    assert config == {"views": []}


async def test_removing_takes_it_all_away(hass, hass_storage):
    entry = await _add(hass)
    assert f"lovelace.{DOMAIN}" in hass_storage
    await hass.config_entries.async_remove(entry.entry_id)
    assert URL_PATH not in hass.data[DATA_PANELS]
    assert URL_PATH not in hass.data[LOVELACE_DATA].dashboards
    assert f"lovelace.{DOMAIN}" not in hass_storage


async def test_never_touches_an_existing_dashboard(hass):
    assert await async_setup_component(hass, "lovelace", {})
    mine = object()
    hass.data[LOVELACE_DATA].dashboards[URL_PATH] = mine
    flow = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "user"})
    flow = await hass.config_entries.flow.async_configure(
        flow["flow_id"], {CONF_DASHBOARD: True}
    )
    assert flow["type"] is FlowResultType.FORM
    assert flow["errors"] == {CONF_DASHBOARD: "address_taken"}

    done = await hass.config_entries.flow.async_configure(flow["flow_id"], {CONF_DASHBOARD: False})
    await hass.async_block_till_done()
    assert done["result"].state is ConfigEntryState.LOADED
    assert STUDIO_URL_PATH in hass.data[DATA_PANELS]
    await hass.config_entries.async_remove(done["result"].entry_id)
    assert hass.data[LOVELACE_DATA].dashboards[URL_PATH] is mine


async def test_the_studio_page(hass, hass_client):
    entry = await _add(hass, dashboard=False)
    panel = hass.data[DATA_PANELS][STUDIO_URL_PATH]
    assert panel.require_admin
    assert URL_PATH not in hass.data[DATA_PANELS]
    client = await hass_client()
    code = await client.get(panel.config["_panel_custom"]["module_url"])
    assert code.status == 200
    assert "aetosone-glass-studio" in await code.text()

    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.config_entries.async_unload(entry.entry_id)
    assert STUDIO_URL_PATH not in hass.data[DATA_PANELS]


async def test_smart_home_is_offered(hass, hass_client):
    entry = await _add(hass, dashboard=False)
    (url,) = [u for u in hass.data[DATA_EXTRA_MODULE_URL].urls if "smart-home" in u]
    code = await (await hass_client()).get(url)
    assert code.status == 200
    assert "ll-strategy-dashboard-aetosone-smart-home" in await code.text()
    await hass.config_entries.async_unload(entry.entry_id)
    assert url not in hass.data[DATA_EXTRA_MODULE_URL].urls


async def test_an_entry_from_0_1_keeps_its_dashboard(hass):
    assert await async_setup_component(hass, "lovelace", {})
    entry = MockConfigEntry(domain=DOMAIN, data={})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    assert URL_PATH in hass.data[DATA_PANELS]
    assert STUDIO_URL_PATH in hass.data[DATA_PANELS]


async def test_says_when_glass_cards_is_missing(hass):
    entry = await _add(hass)
    issues = ir.async_get(hass)
    assert issues.async_get_issue(DOMAIN, ISSUE_NO_GLASS_CARDS)
    await hass.data[LOVELACE_DATA].resources.async_create_item(
        {"res_type": "module", "url": "/marketplace/glass-cards/glass-cards.js"}
    )
    await hass.config_entries.async_reload(entry.entry_id)
    assert not issues.async_get_issue(DOMAIN, ISSUE_NO_GLASS_CARDS)
