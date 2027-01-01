"""Suivi des aspirateurs : historique, stocks, usure et notifications."""

from __future__ import annotations

import logging
from datetime import datetime, timedelta
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import Event, HomeAssistant, State, callback
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.event import async_call_later, async_track_state_change_event, async_track_time_interval
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import (
    CLEANING_STATES, CONF_KEY, CONF_NAME, CONF_PROFILE, CONF_ROBOTS, CONF_VACUUM, DEFAULT_SETTINGS, DOMAIN, ERROR_LABELS,
    HISTORY_DAYS, ITEM_NAMES, LIFETIMES, NO_ERROR, PROFILES, SIGNAL_UPDATE, STOCK_ITEMS, WEAR_ITEMS,
)

_LOGGER = logging.getLogger(__name__)

# Délai avant de considérer un nettoyage terminé une fois le robot revenu à la station
FINISH_GRACE_SECONDS = 360
_UNAVAILABLE = ("unknown", "unavailable", None)


def format_duration(minutes: float | None) -> str:
    """Durée au format « 2:38 » (heures:minutes)."""
    if minutes is None:
        return "—"
    total = max(0, round(minutes))
    return f"{total // 60}:{total % 60:02d}"


def _number(state: State | None) -> float | None:
    if state is None or state.state in _UNAVAILABLE:
        return None
    try:
        return float(str(state.state).replace(",", "."))
    except ValueError:
        return None


class Robot:
    """Un aspirateur suivi."""

    def __init__(self, manager: Manager, conf: dict[str, Any], order: int, saved: dict[str, Any]) -> None:
        self.manager = manager
        self.hass = manager.hass
        self.key: str = conf[CONF_KEY]
        self.name: str = conf[CONF_NAME]
        self.profile_key: str = conf[CONF_PROFILE]
        self.vacuum: str = conf[CONF_VACUUM]
        self.order = order
        profile = PROFILES[self.profile_key]
        prefix = self.vacuum.split(".", 1)[1]
        self.profile = profile
        self.entities = {
            "battery": profile["battery"].format(p=prefix),
            "area": profile["area"].format(p=prefix),
            "duration": profile["duration"].format(p=prefix),
            "error": profile["error"].format(p=prefix),
        }
        self.wear: dict[str, dict[str, str]] = {
            item: {k: v.format(p=prefix) for k, v in ents.items()} for item, ents in profile["wear"].items()
        }
        self.station = [(e.format(p=prefix), expected, text) for e, expected, text in profile["station"]]

        self.stocks: dict[str, int] = {i: int(saved.get("stocks", {}).get(i, 0)) for i in STOCK_ITEMS}
        self.history: dict[str, dict[str, float]] = dict(saved.get("history", {}))
        self.last_clean: str | None = saved.get("last_clean")
        self.replaced: dict[str, str] = dict(saved.get("replaced", {}))
        self.run: dict[str, Any] | None = None
        self._finish_unsub: Any = None
        self.error_text: str = ""
        self.error_since: datetime | None = None
        self.error_reminded: datetime | None = None
        self.wear_level: dict[str, str] = {}
        self.wear_last: dict[str, float] = {}
        self.station_active: set[str] = set()
        self._ignore_jump: dict[str, datetime] = {}

    # ---------- lecture des entités ----------
    def state(self, entity: str) -> State | None:
        return self.hass.states.get(entity)

    def watched(self) -> list[str]:
        items = [self.vacuum, *self.entities.values()]
        for ents in self.wear.values():
            items.extend(ents.get(k) for k in ("time", "pct") if ents.get(k))
        items.extend(e for e, _, _ in self.station)
        return items

    def battery(self) -> float | None:
        return _number(self.state(self.entities["battery"]))

    def area(self) -> float | None:
        return _number(self.state(self.entities["area"]))

    def minutes(self) -> float | None:
        value = _number(self.state(self.entities["duration"]))
        return None if value is None else value / self.profile["duration_divisor"]

    def error(self) -> str:
        vac = self.state(self.vacuum)
        raw = self.state(self.entities["error"])
        text = str(raw.state) if raw is not None and raw.state not in _UNAVAILABLE else ""
        if text.lower() in NO_ERROR:
            text = ""
        if text:
            return ERROR_LABELS.get(text, text.replace("_", " ").capitalize())
        return "Erreur du robot" if vac is not None and vac.state == "error" else ""

    def wear_minutes(self, item: str) -> float | None:
        ents = self.wear.get(item)
        state = self.state(ents["time"]) if ents else None
        value = _number(state)
        if value is None:
            return None
        unit = str(state.attributes.get("unit_of_measurement") or self.profile["wear_unit"]).lower()
        if unit in ("h", "hr", "hrs", "hour", "hours"):
            return value * 60
        if unit in ("min", "mins", "minute", "minutes"):
            return value
        if unit in ("s", "sec", "secs", "second", "seconds"):
            return value / 60
        return None

    def wear_percent(self, item: str) -> float | None:
        ents = self.wear.get(item)
        if not ents:
            return None
        if ents.get("pct"):
            value = _number(self.state(ents["pct"]))
            if value is not None:
                return max(0.0, min(100.0, value))
        minutes = self.wear_minutes(item)
        life = LIFETIMES.get(item)
        if minutes is None or not life:
            return None
        return max(0.0, min(100.0, minutes / (life * 60) * 100))

    # ---------- historique ----------
    def prune(self) -> None:
        limit = (dt_util.now().date() - timedelta(days=HISTORY_DAYS - 1)).isoformat()
        self.history = {d: v for d, v in self.history.items() if d >= limit}

    def days(self) -> list[dict[str, Any]]:
        """Les 7 derniers jours, du plus ancien au plus récent."""
        today = dt_util.now().date()
        result = []
        for offset in range(HISTORY_DAYS - 1, -1, -1):
            day = (today - timedelta(days=offset)).isoformat()
            entry = self.history.get(day, {})
            result.append({
                "date": day,
                "area": round(entry.get("area", 0), 1),
                "minutes": round(entry.get("minutes", 0)),
                "count": int(entry.get("count", 0)),
            })
        return result

    def data(self) -> dict[str, Any]:
        return {"stocks": self.stocks, "history": self.history, "last_clean": self.last_clean, "replaced": self.replaced}

    # ---------- suivi ----------
    @callback
    def on_change(self, entity: str, old: State | None, new: State | None) -> None:
        if new is None:
            return
        if entity == self.vacuum:
            self._on_vacuum(old, new)
        if self.run is not None and entity in (self.entities["area"], self.entities["duration"]):
            self._track_run()
        if entity == self.entities["error"] or entity == self.vacuum:
            self._on_error()
        for item, ents in self.wear.items():
            if entity in (ents.get("time"), ents.get("pct")):
                self._on_wear(item)
        for ent, expected, text in self.station:
            if entity == ent:
                self._on_station(ent, new, expected, text)

    def _track_run(self) -> None:
        if self.run is None:
            return
        area, minutes = self.area(), self.minutes()
        if area is not None:
            self.run["area"] = max(self.run["area"], area)
        if minutes is not None:
            self.run["minutes"] = max(self.run["minutes"], minutes)

    def _on_vacuum(self, old: State | None, new: State) -> None:
        if new.state in CLEANING_STATES or new.state == "paused":
            # le robot repart (ex. après le lavage des serpillères) : on annule la fin
            self._cancel_finish()
        if new.state in CLEANING_STATES and self.run is None:
            self.run = {"start": dt_util.now().isoformat(), "area": 0.0, "minutes": 0.0}
            self._track_run()
        elif self.run is not None and new.state in CLEANING_STATES:
            self._track_run()
        elif self.run is not None and new.state in ("docked", "idle"):
            # Retour à la station : pas forcément la fin (lavage des serpillères en cours
            # de nettoyage). On attend un délai de grâce avant de conclure.
            if self._finish_unsub is None:
                self._finish_unsub = async_call_later(self.hass, FINISH_GRACE_SECONDS, self._finish_after_grace)

    def _cancel_finish(self) -> None:
        if self._finish_unsub is not None:
            self._finish_unsub()
            self._finish_unsub = None

    @callback
    def _finish_after_grace(self, _now: datetime) -> None:
        self._finish_unsub = None
        state = self.hass.states.get(self.vacuum)
        if self.run is not None and state is not None and state.state in ("docked", "idle", "unavailable", "unknown"):
            self._finish_run()

    def _finish_run(self) -> None:
        self._cancel_finish()
        run, self.run = self.run, None
        if run is None:
            return
        start = dt_util.parse_datetime(run["start"]) or dt_util.now()
        area = max(run["area"], self.area() or 0)
        minutes = max(run["minutes"], self.minutes() or 0)
        elapsed = (dt_util.now() - start).total_seconds() / 60
        if minutes <= 0 or minutes < elapsed / 4:
            # capteur de durée absent ou incohérent : on se fie à l'horloge
            minutes = elapsed
        settings = self.manager.settings
        if minutes < max(1, settings["min_minutes"]):
            _LOGGER.debug("%s : nettoyage de %.1f min ignoré (minimum %s)", self.name, minutes, settings["min_minutes"])
            return
        day = dt_util.as_local(start).date().isoformat()
        entry = self.history.setdefault(day, {"area": 0.0, "minutes": 0.0, "count": 0})
        entry["area"] += area
        entry["minutes"] += minutes
        entry["count"] += 1
        self.last_clean = dt_util.now().isoformat()
        self.prune()
        self.manager.save()
        self.manager.update()
        if settings["finished"]:
            parts = [format_duration(minutes)]
            if area:
                parts.append(f"{round(area)} m²")
            self.hass.async_create_task(self.manager.async_notify(
                f"{self.name} · nettoyage terminé", " · ".join(parts), tag=f"{self.key}_finished"))

    def _on_error(self) -> None:
        text = self.error()
        settings = self.manager.settings
        if text and not self.error_text:
            self.error_text = text
            self.error_since = self.error_reminded = dt_util.now()
            if settings["error"]:
                self.hass.async_create_task(self.manager.async_notify(
                    f"{self.name} · robot bloqué", text, critical=settings["critical"], tag=f"{self.key}_error"))
        elif text and text != self.error_text:
            self.error_text = text
        elif not text and self.error_text:
            previous, self.error_text, self.error_since, self.error_reminded = self.error_text, "", None, None
            if settings["error"] and settings["back"]:
                self.hass.async_create_task(self.manager.async_notify(
                    f"{self.name} · de nouveau disponible", f"« {previous} » est résolu", tag=f"{self.key}_error"))
        self.manager.update()

    async def async_remind(self) -> None:
        settings = self.manager.settings
        if not self.error_text or not settings["error"] or settings["repeat"] <= 0 or self.error_reminded is None:
            return
        now = dt_util.now()
        if now - self.error_reminded >= timedelta(minutes=settings["repeat"]):
            self.error_reminded = now
            since = format_duration((now - (self.error_since or now)).total_seconds() / 60)
            await self.manager.async_notify(
                f"{self.name} · toujours bloqué", f"{self.error_text} depuis {since}",
                critical=settings["critical"], tag=f"{self.key}_error")

    def _on_wear(self, item: str) -> None:
        pct = self.wear_percent(item)
        if pct is None:
            return
        settings = self.manager.settings
        last = self.wear_last.get(item)
        self.wear_last[item] = pct
        # Remontée brutale : consommable remplacé (bouton du robot ou application)
        if last is not None and pct - last >= 30 and pct >= 90:
            level = self.wear_level.pop(item, None)
            ignore = self._ignore_jump.pop(item, None)
            if item in STOCK_ITEMS and not (ignore and dt_util.now() - ignore < timedelta(minutes=2)):
                self.consume(item, notify=True)
            elif level:
                self.manager.update()
            return
        if pct <= settings["crit_percent"]:
            level = "crit"
        elif pct <= settings["warn_percent"]:
            level = "warn"
        else:
            self.wear_level.pop(item, None)
            return
        if self.wear_level.get(item) == level or (self.wear_level.get(item) == "crit" and level == "warn"):
            return
        self.wear_level[item] = level
        if settings["wear"]:
            stock = f" · {self.stocks[item]} en stock" if item in self.stocks else ""
            verb = "à changer maintenant" if level == "crit" else "bientôt à changer"
            self.hass.async_create_task(self.manager.async_notify(
                f"{self.name} · {ITEM_NAMES[item].lower()} {verb}", f"Il reste {round(pct)} %{stock}",
                critical=False, tag=f"{self.key}_wear_{item}"))

    def _on_station(self, entity: str, state: State, expected: str, text: str) -> None:
        value = state.state
        active = value not in _UNAVAILABLE and ((value != expected[1:]) if expected.startswith("!") else (value == expected))
        if active and entity not in self.station_active:
            self.station_active.add(entity)
            if self.manager.settings["station"]:
                self.hass.async_create_task(self.manager.async_notify(
                    f"{self.name} · station", text, tag=f"{self.key}_station_{entity}"))
        elif not active:
            self.station_active.discard(entity)

    # ---------- stocks ----------
    def consume(self, item: str, notify: bool = False) -> None:
        """Un consommable vient d'être remplacé : le stock baisse de un."""
        self.replaced[item] = dt_util.now().isoformat()
        self.wear_level.pop(item, None)
        if self.stocks.get(item, 0) > 0:
            self.stocks[item] -= 1
        self.manager.save()
        self.manager.update()
        settings = self.manager.settings
        if notify and settings["stock"] and self.stocks.get(item, 0) <= settings["stock_min"]:
            # Une seule notification par robot (même tag) qui liste tout ce qui manque.
            low = [i for i in STOCK_ITEMS if self.stocks.get(i, 0) <= settings["stock_min"]]
            text = " · ".join(f"{ITEM_NAMES[i]} ({self.stocks[i]})" for i in low)
            self.hass.async_create_task(self.manager.async_notify(
                f"{self.name} · à racheter", text, tag=f"{self.key}_stock"))

    def adjust(self, item: str, delta: int | None = None, value: int | None = None) -> None:
        if item not in self.stocks:
            raise ServiceValidationError(f"Stock inconnu : {item}")
        new = value if value is not None else self.stocks[item] + (delta or 0)
        self.stocks[item] = max(0, min(999, int(new)))
        self.manager.save()
        self.manager.update()

    async def async_replace(self, item: str) -> None:
        """Remet le compteur du robot à zéro puis décompte le stock."""
        button = self.wear.get(item, {}).get("reset")
        if item not in self.wear or not button:
            raise ServiceValidationError(f"{ITEM_NAMES.get(item, item)} : pas de remise à zéro pour ce robot")
        self._ignore_jump[item] = dt_util.now()
        await self.hass.services.async_call("button", "press", {"entity_id": button}, blocking=True)
        self.consume(item, notify=True) if item in STOCK_ITEMS else self.manager.update()

    # ---------- état exposé ----------
    def attributes(self) -> dict[str, Any]:
        wear = {}
        for item in self.wear:
            minutes = self.wear_minutes(item)
            pct = self.wear_percent(item)
            wear[item] = {
                "minutes": None if minutes is None else round(minutes),
                "time": format_duration(minutes),
                "percent": None if pct is None else round(pct),
                "level": self.wear_level.get(item, ""),
                "reset": self.wear[item].get("reset"),
            }
        days = self.days()
        return {
            "integration": DOMAIN,
            "kind": "robot",
            "robot": self.key,
            "name": self.name,
            "order": self.order,
            "profile": self.profile_key,
            "vacuum": self.vacuum,
            "stocks": dict(self.stocks),
            "wear": wear,
            "history": days,
            "total_area_7d": round(sum(d["area"] for d in days), 1),
            "total_minutes_7d": sum(d["minutes"] for d in days),
            "total_count_7d": sum(d["count"] for d in days),
            "total_time_7d": format_duration(sum(d["minutes"] for d in days)),
            "error": self.error_text,
            "settings": dict(self.manager.settings),
            "targets": self.manager.available_targets(),
            "friendly_name_short": self.name,
        }


class Manager:
    """Regroupe tous les aspirateurs, les réglages communs et le stockage."""

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry) -> None:
        self.hass = hass
        self.entry = entry
        self.store: Store = Store(hass, 1, f"{DOMAIN}.{entry.entry_id}")
        self.settings: dict[str, Any] = dict(DEFAULT_SETTINGS)
        self.robots: dict[str, Robot] = {}
        self._unsubs: list[Any] = []

    async def async_load(self) -> None:
        saved = await self.store.async_load() or {}
        self.settings.update(saved.get("settings", {}))
        self.settings["notify"] = list(self.entry.options.get("notify", self.settings["notify"]))
        for order, conf in enumerate(self.entry.data.get(CONF_ROBOTS, [])):
            robot = Robot(self, conf, order, saved.get("robots", {}).get(conf[CONF_KEY], {}))
            robot.prune()
            self.robots[robot.key] = robot

    def data(self) -> dict[str, Any]:
        return {"settings": self.settings, "robots": {k: r.data() for k, r in self.robots.items()}}

    @callback
    def save(self) -> None:
        self.store.async_delay_save(self.data, 5)

    @callback
    def update(self) -> None:
        async_dispatcher_send(self.hass, SIGNAL_UPDATE)

    @callback
    def async_start(self) -> None:
        entities = {e: r for r in self.robots.values() for e in r.watched()}
        for robot in self.robots.values():
            vac = self.hass.states.get(robot.vacuum)
            if vac is not None and vac.state in CLEANING_STATES:
                robot.run = {"start": dt_util.now().isoformat(), "area": 0.0, "minutes": 0.0}
                robot._track_run()
            for item in robot.wear:
                robot.wear_last[item] = robot.wear_percent(item) or 0
                pct = robot.wear_percent(item)
                if pct is not None and pct <= self.settings["warn_percent"]:
                    robot.wear_level[item] = "crit" if pct <= self.settings["crit_percent"] else "warn"
            robot.error_text = robot.error()
            robot.error_since = robot.error_reminded = dt_util.now() if robot.error_text else None
            for ent, expected, _ in robot.station:
                state = self.hass.states.get(ent)
                if state is not None and state.state not in _UNAVAILABLE:
                    if (state.state != expected[1:]) if expected.startswith("!") else (state.state == expected):
                        robot.station_active.add(ent)

        @callback
        def _changed(event: Event) -> None:
            entity = event.data["entity_id"]
            robot = entities.get(entity)
            if robot is not None:
                robot.on_change(entity, event.data.get("old_state"), event.data.get("new_state"))
                self.update()

        self._unsubs.append(async_track_state_change_event(self.hass, list(entities), _changed))

        async def _tick(_now: datetime) -> None:
            for robot in self.robots.values():
                await robot.async_remind()
            self.update()

        self._unsubs.append(async_track_time_interval(self.hass, _tick, timedelta(minutes=1)))

    @callback
    def async_stop(self) -> None:
        for robot in self.robots.values():
            robot._cancel_finish()
        for unsub in self._unsubs:
            unsub()
        self._unsubs.clear()

    # ---------- réglages ----------
    async def async_configure(self, changes: dict[str, Any]) -> None:
        self.settings.update(changes)
        if "notify" in changes:
            self.hass.config_entries.async_update_entry(
                self.entry, options={**self.entry.options, "notify": list(changes["notify"])})
        await self.store.async_save(self.data())
        self.update()

    def available_targets(self) -> list[str]:
        services = self.hass.services.async_services_for_domain("notify")
        return sorted(s for s in services if s.startswith("mobile_app_"))

    # ---------- notifications ----------
    async def async_notify(self, title: str, message: str, critical: bool = False, tag: str | None = None) -> None:
        data: dict[str, Any] = {"group": DOMAIN, "notification_icon": "mdi:robot-vacuum", "push": {"interruption-level": "active"}}
        if tag:
            data["tag"] = tag
        if critical:
            data.update({
                "push": {"interruption-level": "critical", "sound": {"name": "default", "critical": 1, "volume": 1.0}},
                "ttl": 0, "priority": "high",
            })
        for target in self.settings["notify"]:
            if not self.hass.services.has_service("notify", target):
                _LOGGER.warning("Service notify.%s introuvable", target)
                continue
            try:
                await self.hass.services.async_call(
                    "notify", target, {"title": title, "message": message, "data": data}, blocking=True)
            except Exception:  # noqa: BLE001 - une notification ratée ne doit rien bloquer
                _LOGGER.exception("Échec de la notification vers %s", target)

    async def async_test(self) -> None:
        if not self.settings["notify"]:
            raise ServiceValidationError("Aucun téléphone à notifier : choisis-en un dans les réglages")
        await self.async_notify("Aspirateurs · essai", "Les notifications fonctionnent.", critical=self.settings["critical"], tag="test")
