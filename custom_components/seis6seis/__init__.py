"""Seis6seis: tarjetas propias para el panel de la casa."""

from pathlib import Path

from homeassistant.components.frontend import add_extra_js_url, remove_extra_js_url
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.loader import async_get_integration

DOMAIN = "seis6seis"
URL_BASE = "/seis6seis_static"


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Sirve el JavaScript de las tarjetas y lo carga en el frontend."""
    integration = await async_get_integration(hass, DOMAIN)
    if DOMAIN not in hass.data:
        folder = str(Path(__file__).parent / "frontend")
        await hass.http.async_register_static_paths(
            [StaticPathConfig(URL_BASE, folder, False)]
        )
    url = f"{URL_BASE}/seis6seis.js?v={integration.version}"
    hass.data[DOMAIN] = url
    add_extra_js_url(hass, url)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Deja de cargar las tarjetas."""
    remove_extra_js_url(hass, hass.data[DOMAIN])
    return True
