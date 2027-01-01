"""Constantes de l'intégration Aspirateurs."""

from __future__ import annotations

from typing import Any

DOMAIN = "aspirateur"
VERSION = "1.0.3"
PLATFORMS = ["sensor"]

CARD_URL = "/aspirateur/aspirateur-card.js"
CARD_FILE = "aspirateur-card.js"

CONF_ROBOTS = "robots"
CONF_KEY = "key"
CONF_NAME = "name"
CONF_PROFILE = "profile"
CONF_VACUUM = "vacuum"

HISTORY_DAYS = 7
SIGNAL_UPDATE = f"{DOMAIN}_update"

# Consommables dont le stock est géré par l'intégration
STOCK_ITEMS = ["filter", "main_brush", "side_brush", "mop", "bag"]
# Consommables suivis par le robot (usure)
WEAR_ITEMS = ["filter", "main_brush", "side_brush", "mop", "sensors"]

ITEM_NAMES = {
    "filter": "Filtre",
    "main_brush": "Brosse principale",
    "side_brush": "Brosse latérale",
    "mop": "Serpillière",
    "bag": "Sac",
    "sensors": "Capteurs",
}
ITEM_ICONS = {
    "filter": "mdi:air-filter",
    "main_brush": "mdi:broom",
    "side_brush": "mdi:pinwheel-outline",
    "mop": "mdi:waves",
    "bag": "mdi:package-variant",
    "sensors": "mdi:eye-outline",
}
# Durée de vie nominale (heures) quand le robot ne donne pas de pourcentage
LIFETIMES = {"filter": 150, "main_brush": 300, "side_brush": 200, "mop": 80, "sensors": 30}

# Réglages communs (service aspirateur.configure)
DEFAULT_SETTINGS: dict[str, Any] = {
    "notify": [],            # services notify.* sans le préfixe (ex. mobile_app_iphone_thomas)
    "finished": True,        # nettoyage terminé
    "error": True,           # robot bloqué ou en erreur
    "wear": True,            # consommable à changer
    "stock": True,           # stock bas
    "station": True,         # eau de la station
    "back": True,            # retour à la normale
    "critical": False,       # alerte critique iPhone pour les erreurs
    "repeat": 30,            # rappel (min) tant que l'erreur dure, 0 = aucun
    "warn_percent": 20,
    "crit_percent": 10,
    "stock_min": 1,
    "min_minutes": 3,        # nettoyages plus courts ignorés
}

# Entités par défaut selon le profil ; {p} = identifiant de l'aspirateur sans « vacuum. »
PROFILES: dict[str, dict[str, Any]] = {
    "roborock": {
        "label": "Roborock",
        "battery": "sensor.{p}_batterie",
        "area": "sensor.{p}_surface_de_nettoyage",
        "duration": "sensor.{p}_duree_de_nettoyage",
        "duration_divisor": 60,
        "error": "sensor.{p}_erreur_de_l_aspirateur",
        "wear_unit": "s",
        "wear": {
            "filter": {"time": "sensor.{p}_temps_restant_filtre", "reset": "button.{p}_reinitialiser_le_consommable_du_filtre_a_air"},
            "main_brush": {"time": "sensor.{p}_temps_restant_brosse_principale", "reset": "button.{p}_reinitialiser_le_consommable_de_la_brosse_principale"},
            "side_brush": {"time": "sensor.{p}_temps_restant_brosse_laterale", "reset": "button.{p}_reinitialiser_le_consommable_de_la_brosse_laterale"},
            "sensors": {"time": "sensor.{p}_temps_restant_capteurs", "reset": "button.{p}_reinitialiser_le_consommable_du_capteur"},
        },
        # (entité, valeur qui déclenche l'alerte, message)
        "station": [
            ("binary_sensor.{p}_dock_reservoir_d_eau_propre", "on", "Eau propre à remplir"),
            ("binary_sensor.{p}_dock_reservoir_d_eau_sale", "on", "Eau sale à vider"),
            ("binary_sensor.{p}_penurie_d_eau", "on", "Manque d’eau dans le robot"),
        ],
    },
    "xiaomi": {
        "label": "Xiaomi / Dreame",
        "battery": "sensor.{p}_battery_level",
        "area": "sensor.{p}_cleaned_area",
        "duration": "sensor.{p}_cleaning_time",
        "duration_divisor": 1,
        "error": "sensor.{p}_error",
        "wear_unit": "h",
        "wear": {
            "filter": {"time": "sensor.{p}_filter_time_left", "pct": "sensor.{p}_filter_left", "reset": "button.{p}_reset_filter"},
            "main_brush": {"time": "sensor.{p}_main_brush_time_left", "pct": "sensor.{p}_main_brush_left", "reset": "button.{p}_reset_main_brush"},
            "side_brush": {"time": "sensor.{p}_side_brush_time_left", "pct": "sensor.{p}_side_brush_left", "reset": "button.{p}_reset_side_brush"},
            "mop": {"time": "sensor.{p}_mop_pad_time_left", "pct": "sensor.{p}_mop_pad_left", "reset": "button.{p}_reset_mop_pad"},
        },
        "station": [
            ("sensor.{p}_low_water_warning", "!no_warning", "Eau de la station à remplir"),
        ],
    },
}

ERROR_LABELS = {
    "lidar_blocked": "Capteur laser bloqué",
    "bumper_stuck": "Pare-chocs coincé",
    "wheels_suspended": "Roues soulevées",
    "cliff_sensor_error": "Capteur antichute sale ou défaillant",
    "main_brush_jammed": "Brosse principale bloquée",
    "side_brush_jammed": "Brosse latérale bloquée",
    "side_brush_stuck": "Brosse latérale bloquée",
    "wheels_jammed": "Roues bloquées",
    "robot_trapped": "Robot coincé",
    "no_dustbin": "Bac à poussière absent",
    "strainer_error": "Problème de filtre",
    "compass_error": "Boussole défaillante",
    "optical_flow_sensor_dirt": "Capteur de sol sale",
    "vertical_bumper_pressed": "Pare-chocs enfoncé",
    "dock_locator_error": "Station introuvable",
    "return_to_dock_fail": "Retour à la station impossible",
    "low_battery": "Batterie faible",
    "charging_error": "Erreur de charge",
    "water_empty": "Réservoir d’eau vide",
}
NO_ERROR = {"none", "no_error", "unknown", "unavailable", "", "ok"}
CLEANING_STATES = {"cleaning", "segment_cleaning", "zone_cleaning"}
