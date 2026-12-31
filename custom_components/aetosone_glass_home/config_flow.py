"""Set up Aetosone-Glass-dashboard from the user interface."""

from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.components.lovelace.const import LOVELACE_DATA
from homeassistant.config_entries import ConfigFlow, ConfigFlowResult

from .const import CONF_DASHBOARD, DOMAIN, STUDIO_TITLE, TITLE, URL_PATH


class GlassHomeConfigFlow(ConfigFlow, domain=DOMAIN):
    """One question: add the ready-made dashboard too?"""

    VERSION = 1

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Offer the dashboard, unless another one already has its address."""
        taken = URL_PATH in self.hass.data[LOVELACE_DATA].dashboards
        errors: dict[str, str] = {}
        if user_input is not None:
            if not (user_input[CONF_DASHBOARD] and taken):
                title = TITLE if user_input[CONF_DASHBOARD] else STUDIO_TITLE
                return self.async_create_entry(title=title, data=user_input)
            errors[CONF_DASHBOARD] = "address_taken"
        return self.async_show_form(
            step_id="user",
            data_schema=vol.Schema(
                {vol.Required(CONF_DASHBOARD, default=not taken): bool}
            ),
            errors=errors,
        )
