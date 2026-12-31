from unittest.mock import AsyncMock, patch

from homeassistant import config_entries
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType

from custom_components.aspirateur.const import DOMAIN


async def test_flow_creates_two_robots(hass: HomeAssistant):
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": config_entries.SOURCE_USER})
    assert result["type"] is FlowResultType.FORM
    with patch("custom_components.aspirateur.async_setup_card", AsyncMock()):
        result = await hass.config_entries.flow.async_configure(result["flow_id"], {
            "name_1": "Rez-de-chaussée", "vacuum_1": "vacuum.roborock_qrevo_edge_series", "profile_1": "roborock",
            "name_2": "Étage", "vacuum_2": "vacuum.xiaomi_robot_vacuum_x20", "profile_2": "xiaomi",
            "notify": ["mobile_app_iphone_thomas"],
        })
        await hass.async_block_till_done()
    assert result["type"] is FlowResultType.CREATE_ENTRY
    keys = [r["key"] for r in result["data"]["robots"]]
    assert keys == ["rez_de_chaussee", "etage"]
    assert result["options"]["notify"] == ["mobile_app_iphone_thomas"]


async def test_flow_same_name(hass: HomeAssistant):
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": config_entries.SOURCE_USER})
    result = await hass.config_entries.flow.async_configure(result["flow_id"], {
        "name_1": "Salon", "vacuum_1": "vacuum.a", "profile_1": "roborock",
        "name_2": "Salon", "vacuum_2": "vacuum.b", "profile_2": "xiaomi",
    })
    assert result["errors"] == {"base": "same_name"}
