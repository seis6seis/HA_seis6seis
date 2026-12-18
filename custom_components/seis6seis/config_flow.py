"""Alta desde la interfaz: no necesita ningún dato."""

from homeassistant.config_entries import ConfigFlow, ConfigFlowResult

from . import DOMAIN


class Seis6seisConfigFlow(ConfigFlow, domain=DOMAIN):
    """Flujo de configuración."""

    VERSION = 1

    async def async_step_user(self, user_input=None) -> ConfigFlowResult:
        """Confirma la instalación."""
        if user_input is None:
            return self.async_show_form(step_id="user")
        return self.async_create_entry(title="Seis6seis", data={})
