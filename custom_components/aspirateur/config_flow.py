"""Configuration : un ou deux aspirateurs et les téléphones à notifier."""

from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.config_entries import ConfigFlow, ConfigFlowResult, OptionsFlow
from homeassistant.core import callback
from homeassistant.helpers import selector
from homeassistant.util import slugify

from .const import CONF_KEY, CONF_NAME, CONF_PROFILE, CONF_ROBOTS, CONF_VACUUM, DOMAIN, PROFILES


def guess_profile(entity_id: str) -> str:
    return "roborock" if "roborock" in entity_id else "xiaomi"


def _targets(hass) -> list[str]:
    return sorted(s for s in hass.services.async_services_for_domain("notify") if s.startswith("mobile_app_"))


class AspirateurConfigFlow(ConfigFlow, domain=DOMAIN):
    VERSION = 1

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        if self._async_current_entries():
            return self.async_abort(reason="single_instance_allowed")
        errors: dict[str, str] = {}
        if user_input is not None:
            robots = []
            for n in (1, 2):
                vacuum = user_input.get(f"vacuum_{n}")
                if not vacuum:
                    continue
                name = (user_input.get(f"name_{n}") or f"Aspirateur {n}").strip()
                robots.append({
                    CONF_KEY: slugify(name), CONF_NAME: name, CONF_VACUUM: vacuum,
                    CONF_PROFILE: user_input.get(f"profile_{n}") or guess_profile(vacuum),
                })
            if not robots:
                errors["base"] = "no_robot"
            elif len({r[CONF_KEY] for r in robots}) != len(robots):
                errors["base"] = "same_name"
            else:
                return self.async_create_entry(
                    title="Aspirateurs", data={CONF_ROBOTS: robots},
                    options={"notify": user_input.get("notify", [])})
        targets = _targets(self.hass)
        profile = selector.SelectSelector(selector.SelectSelectorConfig(
            options=[{"value": k, "label": v["label"]} for k, v in PROFILES.items()], mode=selector.SelectSelectorMode.DROPDOWN))
        vacuum = selector.EntitySelector(selector.EntitySelectorConfig(domain="vacuum"))
        schema = vol.Schema({
            vol.Required("name_1", default="Rez-de-chaussée"): str,
            vol.Required("vacuum_1"): vacuum,
            vol.Required("profile_1", default="roborock"): profile,
            vol.Optional("name_2", default="Étage"): str,
            vol.Optional("vacuum_2"): vacuum,
            vol.Optional("profile_2", default="xiaomi"): profile,
            vol.Optional("notify", default=targets[:1]): selector.SelectSelector(selector.SelectSelectorConfig(
                options=targets, multiple=True, mode=selector.SelectSelectorMode.DROPDOWN, custom_value=True)),
        })
        return self.async_show_form(step_id="user", data_schema=schema, errors=errors)

    @staticmethod
    @callback
    def async_get_options_flow(config_entry):
        return AspirateurOptionsFlow()


class AspirateurOptionsFlow(OptionsFlow):
    """Téléphones à notifier (le reste se règle sur la carte)."""

    async def async_step_init(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        if user_input is not None:
            await self.config_entry.runtime_data.async_configure({"notify": user_input["notify"]})
            return self.async_create_entry(data={**self.config_entry.options, "notify": user_input["notify"]})
        targets = _targets(self.hass)
        current = list(self.config_entry.options.get("notify", []))
        return self.async_show_form(step_id="init", data_schema=vol.Schema({
            vol.Optional("notify", default=current): selector.SelectSelector(selector.SelectSelectorConfig(
                options=sorted(set(targets + current)), multiple=True, mode=selector.SelectSelectorMode.DROPDOWN, custom_value=True)),
        }))
