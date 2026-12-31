"""Capteurs : un par aspirateur (suivi) et un par stock."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from homeassistant.components.sensor import SensorDeviceClass, SensorEntity
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.util import dt as dt_util

from . import AspirateurConfigEntry
from .const import DOMAIN, ITEM_ICONS, ITEM_NAMES, SIGNAL_UPDATE, STOCK_ITEMS
from .manager import Manager, Robot


async def async_setup_entry(hass: HomeAssistant, entry: AspirateurConfigEntry, async_add_entities: AddEntitiesCallback) -> None:
    manager: Manager = entry.runtime_data
    entities: list[SensorEntity] = []
    for robot in manager.robots.values():
        entities.append(RobotSensor(entry, robot))
        entities.extend(StockSensor(entry, robot, item) for item in STOCK_ITEMS)
    async_add_entities(entities)


class _Base(SensorEntity):
    _attr_should_poll = False
    _attr_has_entity_name = False

    def __init__(self, robot: Robot) -> None:
        self.robot = robot

    async def async_added_to_hass(self) -> None:
        self.async_on_remove(async_dispatcher_connect(self.hass, SIGNAL_UPDATE, self._refresh))

    @callback
    def _refresh(self) -> None:
        self.async_write_ha_state()


class RobotSensor(_Base):
    """Suivi d'un aspirateur : état = date du dernier nettoyage ; historique, usure et stocks en attributs."""

    _attr_device_class = SensorDeviceClass.TIMESTAMP
    _attr_icon = "mdi:robot-vacuum"

    def __init__(self, entry: AspirateurConfigEntry, robot: Robot) -> None:
        super().__init__(robot)
        self._attr_unique_id = f"{entry.entry_id}_{robot.key}"
        self._attr_name = f"Aspirateur {robot.name}"
        self.entity_id = f"sensor.aspirateur_{robot.key}"

    @property
    def native_value(self) -> datetime | None:
        return dt_util.parse_datetime(self.robot.last_clean) if self.robot.last_clean else None

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return self.robot.attributes()


class StockSensor(_Base):
    """Stock d'un consommable (modifiable depuis la carte)."""

    _attr_native_unit_of_measurement = "pcs"

    def __init__(self, entry: AspirateurConfigEntry, robot: Robot, item: str) -> None:
        super().__init__(robot)
        self.item = item
        self._attr_unique_id = f"{entry.entry_id}_{robot.key}_stock_{item}"
        self._attr_name = f"Aspirateur {robot.name} stock {ITEM_NAMES[item].lower()}"
        self._attr_icon = ITEM_ICONS[item]
        self.entity_id = f"sensor.aspirateur_{robot.key}_stock_{item}"

    @property
    def native_value(self) -> int:
        return self.robot.stocks[self.item]
