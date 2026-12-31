"""Set up AetosOne Glass Home from the user interface."""

from __future__ import annotations

from typing import Any

from homeassistant.components.lovelace.const import LOVELACE_DATA
from homeassistant.config_entries import ConfigFlow, ConfigFlowResult

from .const import DOMAIN, TITLE, URL_PATH


class GlassHomeConfigFlow(ConfigFlow, domain=DOMAIN):
    """One confirmation, no options."""

    VERSION = 1

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Confirm, unless a dashboard already has the address."""
        if URL_PATH in self.hass.data[LOVELACE_DATA].dashboards:
            return self.async_abort(reason="address_taken")
        if user_input is None:
            return self.async_show_form(step_id="user")
        return self.async_create_entry(title=TITLE, data={})
