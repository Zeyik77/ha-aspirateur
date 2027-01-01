# Aspirateurs

[![Ouvrir dans HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=Zeyik77&repository=ha-aspirateur&category=integration)

Intégration Home Assistant pour deux aspirateurs robots (Roborock et Xiaomi / Dreame) : une carte à onglets, un historique sur 7 jours, les stocks de consommables et les notifications iPhone, le tout dans une seule intégration. Elle remplace la carte `roborock-qrevo-card`, les compteurs `counter.*` et les automatisations de notification.

![Aperçu](images/apercu.png)

## Installation avec HACS

1. HACS → ⋮ → **Dépôts personnalisés** → `https://github.com/Zeyik77/ha-aspirateur` → catégorie **Intégration**.
2. Installe **Aspirateurs**, puis redémarre Home Assistant.
3. **Paramètres → Appareils et services → Ajouter une intégration → Aspirateurs** : choisis tes aspirateurs et les téléphones à notifier.

La carte est servie par l'intégration et ajoutée toute seule aux ressources du tableau de bord : il n'y a rien à copier dans `/config/www`. Après une mise à jour, vide le cache de l'appli.

## La carte

```yaml
type: custom:aspirateur-card
selector: input_select.aspirateur   # facultatif : garde ton sélecteur synchronisé avec l'onglet
robots:
  rez_de_chaussee:
    rooms:
      - { name: Cuisine, segment: 1 }
      - { name: WC, segment: 2 }
      - { name: Couloir, segment: 3 }
      - { name: Salle de bains, segment: 5 }
  etage:
    rooms:
      - { name: Palier, segment: 1, map: 1er Étage }
      - { name: Chambre, segment: 2, map: 1er Étage }
      - { name: WC, segment: 4, map: 1er Étage }
      - { name: Dressing, segment: 5, map: 1er Étage }
      - { name: Bureau, segment: 7, map: 1er Étage }
```

Pour afficher la carte de zones, ajoute `map_card:` à un robot : c'est la configuration complète de la carte tierce, par exemple `xiaomi-vacuum-map-card` (à installer avec HACS). Elle apparaît dans la section repliable « Carte » de l'onglet. Pour plusieurs cartes selon l'état du robot, mets un `vertical-stack` de `conditional`.

Tout est facultatif. Les noms sous `robots:` sont les identifiants des aspirateurs (le nom saisi à l'installation, sans accents ni espaces : `rez_de_chaussee`, `etage`). Sans `rooms`, la carte lit les pièces du Roborock avec `roborock.get_maps`. Chaque robot accepte aussi les options de l'ancienne carte (`cleanService`, `lifetimes`, `settings`, `warnPercent`, `critPercent`, entités à la place de celles par défaut…).

Les entités du robot sont déduites de l'identifiant de l'aspirateur (`vacuum.roborock_qrevo_edge_series`, `vacuum.xiaomi_robot_vacuum_x20`), avec les noms d'entités des intégrations Roborock et Tasshack/Dreame.

Dans l'onglet ⚙ :

- les téléphones à notifier et les types d'alertes ;
- l'alerte critique iPhone, le rappel tant que l'erreur dure, l'envoi d'un essai ;
- les seuils d'usure (orange, rouge) et de stock bas ;
- les stocks de consommables de chaque robot, avec + / −.

Les durées sont affichées au format `2:38`.

## Notifications

| Alerte | Déclencheur |
| --- | --- |
| Nettoyage terminé | Le robot rentre ou s'arrête après un nettoyage d'au moins 3 min : durée et surface |
| Robot bloqué | Erreur du robot, avec rappel toutes les 30 min et alerte critique si elle est activée |
| De nouveau disponible | L'erreur est résolue |
| Consommable à changer | Il reste moins de 20 % (orange) puis 10 % (rouge) |
| Stock bas | Après un remplacement, il reste 1 pièce ou moins |
| Station | Eau propre à remplir, eau sale à vider, manque d'eau |

Tous les seuils se règlent sur la carte. Les notifications partent vers les services `notify.mobile_app_…` choisis.

## Fonctionnement

- **Historique** : un nettoyage commence quand l'aspirateur passe en `cleaning` et se termine quand il rentre (`returning`, `docked`, `idle`). La surface et la durée viennent des capteurs du robot ; les 7 derniers jours sont conservés. Les nettoyages de moins de 3 minutes sont ignorés.
- **Stocks** : chaque consommable a un stock modifiable. Réinitialiser un consommable depuis la carte presse le bouton du robot et décompte le stock. Si tu le fais depuis l'application du robot, l'intégration voit le compteur d'usure repartir et décompte aussi (une seule fois).
- **Pause pendant un nettoyage** : elle ne termine pas le nettoyage.

## Entités et actions

Pour chaque aspirateur (`<id>` = `rez_de_chaussee`, `etage`…) :

| Entité | Contenu |
| --- | --- |
| `sensor.aspirateur_<id>` | Date du dernier nettoyage ; attributs : `history` (7 jours), `wear`, `stocks`, `error`, `settings` |
| `sensor.aspirateur_<id>_stock_filter`, `_main_brush`, `_side_brush`, `_mop`, `_bag` | Stock de chaque consommable |

| Action | Rôle |
| --- | --- |
| `aspirateur.configure` | Règle les notifications et les seuils |
| `aspirateur.adjust_stock` | Ajoute ou retire des pièces (`robot`, `item`, `delta` ou `value`) |
| `aspirateur.replace_item` | Remet le compteur du robot à zéro et décompte le stock |
| `aspirateur.test` | Envoie une notification d'essai |

## Développement

```
pip install -r requirements_test.txt
python -m pytest
python card/build.py   # reconstruit la carte à partir de card/src
```


## Réglages

Par défaut les réglages sont dans un tiroir (ligne résumé, ronds d'icônes). Pour revenir aux anciennes tuiles, ajoute `settingsStyle: tiles` dans la configuration d'un robot.
