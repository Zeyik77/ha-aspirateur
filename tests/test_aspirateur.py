"""Tests de l'intégration Aspirateurs."""

from unittest.mock import AsyncMock, patch

import pytest
from datetime import timedelta

from pytest_homeassistant_custom_component.common import MockConfigEntry, async_fire_time_changed, async_mock_service

from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ServiceValidationError
from homeassistant.util import dt as dt_util

from custom_components.aspirateur.const import DOMAIN
from custom_components.aspirateur.manager import format_duration

RDC = "vacuum.roborock_qrevo_edge_series"
ETAGE = "vacuum.xiaomi_robot_vacuum_x20"
P = "roborock_qrevo_edge_series"
X = "xiaomi_robot_vacuum_x20"


def _entry() -> MockConfigEntry:
    return MockConfigEntry(
        domain=DOMAIN, title="Aspirateurs",
        data={"robots": [
            {"key": "rez_de_chaussee", "name": "Rez-de-chaussée", "vacuum": RDC, "profile": "roborock"},
            {"key": "etage", "name": "Étage", "vacuum": ETAGE, "profile": "xiaomi"},
        ]},
        options={"notify": ["mobile_app_iphone_thomas"]},
    )


async def _setup(hass: HomeAssistant):
    hass.states.async_set(RDC, "docked")
    hass.states.async_set(ETAGE, "docked")
    hass.states.async_set(f"sensor.{P}_erreur_de_l_aspirateur", "none")
    hass.states.async_set(f"sensor.{P}_duree_de_nettoyage", "0")
    hass.states.async_set(f"sensor.{P}_surface_de_nettoyage", "0")
    hass.states.async_set(f"sensor.{P}_temps_restant_filtre", "540000", {"unit_of_measurement": "s"})
    hass.states.async_set(f"sensor.{X}_error", "none")
    hass.states.async_set(f"sensor.{X}_filter_time_left", "100", {"unit_of_measurement": "h"})
    hass.states.async_set(f"sensor.{X}_filter_left", "66")
    notify = async_mock_service(hass, "notify", "mobile_app_iphone_thomas")
    press = async_mock_service(hass, "button", "press")
    entry = _entry()
    entry.add_to_hass(hass)
    with patch("custom_components.aspirateur.async_setup_card", AsyncMock()):
        assert await hass.config_entries.async_setup(entry.entry_id)
        await hass.async_block_till_done()
    return entry, notify, press


def test_format_duration():
    assert format_duration(158) == "2:38"
    assert format_duration(5) == "0:05"
    assert format_duration(None) == "—"


async def test_entities_and_attributes(hass: HomeAssistant):
    await _setup(hass)
    state = hass.states.get("sensor.aspirateur_rez_de_chaussee")
    assert state.attributes["integration"] == "aspirateur"
    assert state.attributes["vacuum"] == RDC
    assert len(state.attributes["history"]) == 7
    assert hass.states.get("sensor.aspirateur_etage_stock_filter").state == "0"
    assert state.attributes["wear"]["filter"]["time"] == "150:00"
    assert hass.states.get("sensor.aspirateur_etage").attributes["wear"]["filter"]["percent"] == 66


async def test_cleaning_history_and_notification(hass: HomeAssistant):
    _, notify, _ = await _setup(hass)
    hass.states.async_set(RDC, "cleaning")
    await hass.async_block_till_done()
    hass.states.async_set(f"sensor.{P}_duree_de_nettoyage", "9480")  # 158 min
    hass.states.async_set(f"sensor.{P}_surface_de_nettoyage", "41.6")
    await hass.async_block_till_done()
    hass.states.async_set(RDC, "returning")
    await hass.async_block_till_done()
    hass.states.async_set(RDC, "docked")
    await hass.async_block_till_done()
    assert not notify  # délai de grâce : pas encore terminé
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(minutes=7))
    await hass.async_block_till_done()
    attrs = hass.states.get("sensor.aspirateur_rez_de_chaussee").attributes
    assert attrs["total_count_7d"] == 1
    assert attrs["total_minutes_7d"] == 158
    assert attrs["total_area_7d"] == 41.6
    assert notify and notify[-1].data["message"] == "2:38 · 42 m²"


async def test_mop_wash_mid_run_is_not_the_end(hass: HomeAssistant):
    _, notify, _ = await _setup(hass)
    hass.states.async_set(ETAGE, "cleaning")
    await hass.async_block_till_done()
    hass.states.async_set(f"sensor.{X}_cleaning_time", "40")
    hass.states.async_set(ETAGE, "returning")
    await hass.async_block_till_done()
    hass.states.async_set(ETAGE, "docked")  # lavage des serpillères
    await hass.async_block_till_done()
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(minutes=3))
    await hass.async_block_till_done()
    hass.states.async_set(ETAGE, "cleaning")  # il repart
    await hass.async_block_till_done()
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(minutes=10))
    await hass.async_block_till_done()
    assert not [n for n in notify if "terminé" in n.data["title"]]


async def test_short_run_ignored(hass: HomeAssistant):
    _, notify, _ = await _setup(hass)
    hass.states.async_set(RDC, "cleaning")
    await hass.async_block_till_done()
    hass.states.async_set(RDC, "docked")
    await hass.async_block_till_done()
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(minutes=7))
    await hass.async_block_till_done()
    assert hass.states.get("sensor.aspirateur_rez_de_chaussee").attributes["total_count_7d"] == 0
    assert not notify


async def test_error_critical_and_recovery(hass: HomeAssistant):
    _, notify, _ = await _setup(hass)
    await hass.services.async_call(DOMAIN, "configure", {"critical": True}, blocking=True)
    hass.states.async_set(f"sensor.{X}_error", "wheels_jammed")
    await hass.async_block_till_done()
    assert notify[-1].data["message"] == "Roues bloquées"
    assert notify[-1].data["data"]["push"]["sound"]["critical"] == 1
    hass.states.async_set(f"sensor.{X}_error", "none")
    await hass.async_block_till_done()
    assert "de nouveau disponible" in notify[-1].data["title"]


async def test_wear_alert_and_auto_stock(hass: HomeAssistant):
    _, notify, _ = await _setup(hass)
    await hass.services.async_call(DOMAIN, "adjust_stock", {"robot": "etage", "item": "filter", "value": 2}, blocking=True)
    hass.states.async_set(f"sensor.{X}_filter_left", "8")
    await hass.async_block_till_done()
    assert "à changer maintenant" in notify[-1].data["title"]
    hass.states.async_set(f"sensor.{X}_filter_left", "100")  # remplacé depuis l'application
    await hass.async_block_till_done()
    assert hass.states.get("sensor.aspirateur_etage_stock_filter").state == "1"
    assert "à racheter" in notify[-1].data["title"]


async def test_replace_item_presses_button_once(hass: HomeAssistant):
    _, _, press = await _setup(hass)
    await hass.services.async_call(DOMAIN, "adjust_stock", {"robot": "etage", "item": "filter", "value": 3}, blocking=True)
    await hass.services.async_call(DOMAIN, "replace_item", {"robot": "etage", "item": "filter"}, blocking=True)
    assert press[-1].data["entity_id"] == f"button.{X}_reset_filter"
    hass.states.async_set(f"sensor.{X}_filter_left", "100")
    await hass.async_block_till_done()
    assert hass.states.get("sensor.aspirateur_etage_stock_filter").state == "2"  # décompté une seule fois


async def test_services_validation(hass: HomeAssistant):
    await _setup(hass)
    with pytest.raises(ServiceValidationError):
        await hass.services.async_call(DOMAIN, "adjust_stock", {"robot": "inconnu", "item": "filter", "delta": 1}, blocking=True)
    await hass.services.async_call(DOMAIN, "adjust_stock", {"robot": "etage", "item": "bag", "delta": -5}, blocking=True)
    assert hass.states.get("sensor.aspirateur_etage_stock_bag").state == "0"
    await hass.services.async_call(DOMAIN, "configure", {"notify": ["mobile_app_iphone_julie"], "repeat": 0}, blocking=True)
    attrs = hass.states.get("sensor.aspirateur_etage").attributes
    assert attrs["settings"]["notify"] == ["mobile_app_iphone_julie"]


async def test_test_notification(hass: HomeAssistant):
    _, notify, _ = await _setup(hass)
    await hass.services.async_call(DOMAIN, "test", {}, blocking=True)
    assert notify[-1].data["title"] == "Aspirateurs · essai"
    assert notify[-1].data["data"]["notification_icon"] == "mdi:robot-vacuum"
