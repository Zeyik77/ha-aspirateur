"""Aspirateurs : historique, stocks, notifications et carte à onglets."""

from __future__ import annotations

import voluptuous as vol

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, ServiceCall
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.storage import Store
from homeassistant.helpers.typing import ConfigType

from .const import DOMAIN, PLATFORMS, STOCK_ITEMS, WEAR_ITEMS
from .frontend import async_remove_card, async_setup_card
from .manager import Manager

type AspirateurConfigEntry = ConfigEntry[Manager]

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)
ITEM = vol.In(WEAR_ITEMS + ["bag"])
_PERCENT = vol.All(vol.Coerce(int), vol.Range(min=1, max=99))


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Déclare les actions."""

    def manager() -> Manager:
        entries = hass.config_entries.async_loaded_entries(DOMAIN)
        if not entries:
            raise ServiceValidationError("L'intégration Aspirateurs n'est pas chargée")
        return entries[0].runtime_data

    def robot(call: ServiceCall):
        key = call.data["robot"]
        found = manager().robots.get(key)
        if found is None:
            raise ServiceValidationError(f"Aspirateur inconnu : {key} ({', '.join(manager().robots)})")
        return found

    async def configure(call: ServiceCall) -> None:
        await manager().async_configure(dict(call.data))

    async def adjust_stock(call: ServiceCall) -> None:
        item = call.data["item"]
        if item not in STOCK_ITEMS:
            raise ServiceValidationError(f"{item} : pas de stock pour ce consommable")
        robot(call).adjust(item, delta=call.data.get("delta"), value=call.data.get("value"))

    async def replace_item(call: ServiceCall) -> None:
        await robot(call).async_replace(call.data["item"])

    async def test(call: ServiceCall) -> None:
        await manager().async_test()

    hass.services.async_register(DOMAIN, "configure", configure, vol.Schema({
        vol.Optional("notify"): vol.All(cv.ensure_list, [cv.string]),
        vol.Optional("finished"): cv.boolean,
        vol.Optional("error"): cv.boolean,
        vol.Optional("wear"): cv.boolean,
        vol.Optional("stock"): cv.boolean,
        vol.Optional("station"): cv.boolean,
        vol.Optional("back"): cv.boolean,
        vol.Optional("critical"): cv.boolean,
        vol.Optional("repeat"): vol.All(vol.Coerce(int), vol.Range(min=0, max=1440)),
        vol.Optional("warn_percent"): _PERCENT,
        vol.Optional("crit_percent"): _PERCENT,
        vol.Optional("stock_min"): vol.All(vol.Coerce(int), vol.Range(min=0, max=50)),
        vol.Optional("min_minutes"): vol.All(vol.Coerce(int), vol.Range(min=0, max=60)),
    }))
    hass.services.async_register(DOMAIN, "adjust_stock", adjust_stock, vol.All(vol.Schema({
        vol.Required("robot"): cv.string,
        vol.Required("item"): ITEM,
        vol.Optional("delta"): vol.All(vol.Coerce(int), vol.Range(min=-999, max=999)),
        vol.Optional("value"): vol.All(vol.Coerce(int), vol.Range(min=0, max=999)),
    }), cv.has_at_least_one_key("delta", "value")))
    hass.services.async_register(DOMAIN, "replace_item", replace_item, vol.Schema({
        vol.Required("robot"): cv.string,
        vol.Required("item"): ITEM,
    }))
    hass.services.async_register(DOMAIN, "test", test, vol.Schema({}))
    return True


async def async_setup_entry(hass: HomeAssistant, entry: AspirateurConfigEntry) -> bool:
    manager = Manager(hass, entry)
    await manager.async_load()
    entry.runtime_data = manager
    await async_setup_card(hass)
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    manager.async_start()
    entry.async_on_unload(manager.async_stop)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: AspirateurConfigEntry) -> bool:
    if unloaded := await hass.config_entries.async_unload_platforms(entry, PLATFORMS):
        await entry.runtime_data.store.async_save(entry.runtime_data.data())
    return unloaded


async def async_remove_entry(hass: HomeAssistant, entry: AspirateurConfigEntry) -> None:
    await Store(hass, 1, f"{DOMAIN}.{entry.entry_id}").async_remove()
    await async_remove_card(hass)
