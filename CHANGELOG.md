# Changelog

## 1.2.4

- Les sections (Réglages, Carte, Station, Entretien, Historique) ne gardent plus leur état ouvert : tout est replié à chaque ouverture de la page ou retour sur l'application.

## 1.2.3

- Le nettoyage n'est plus déclaré terminé dès que le robot retourne à la station : un délai de 6 minutes est laissé, pour ne pas envoyer de faux « nettoyage terminé » pendant le lavage des serpillères. S'il repart, le nettoyage continue (même passage dans l'historique).

## 1.2.2

- Le mode de vidage (Roborock) et la fréquence de vidage (Xiaomi) passent des réglages à la section Station.

## 1.2.1

- Carte un cran plus compacte : pastilles, ronds d'icônes, textes et espacements réduits d'environ 10 %.

## 1.2.0

- Carte homogène : tous les blocs (Réglages, Pièces, Carte, Station, Entretien, Historique) partagent le même cadre, la même pastille ronde et le même en-tête, avec un résumé à droite (« 2 sélectionnées », « 8 passages », alertes).
- Les pièces passent en ronds d'icônes, comme les réglages.
- La bannière reste inchangée.

## 1.1.1

- Tiroir : ordre Mode de nettoyage, Aspiration, Intensité d'eau, Parcours de lavage, Mode de vidage.
- La carte sélectionnée sort du tiroir : un sélecteur dédié au-dessus (boutons directs jusqu'à 3 cartes), masqué s'il n'y a qu'une carte.

## 1.1.0

- Réglages en tiroir, façon appli Xiaomi : une ligne résumé (« Les deux · Équilibré · Modéré ») que l'on touche ou tire vers le haut pour ouvrir des ronds d'icônes (mode, aspiration, eau…). Le tiroir reste ouvert ou fermé d'une visite à l'autre.
- Option `settingsStyle: tiles` pour retrouver les anciennes tuiles.

## 1.0.4

- Notification de stock plus courte : « Brosse principale (0) · Filtre (1) ».
- Fin de nettoyage détectée plus sûrement (quel que soit l'état intermédiaire du robot, durée mesurée par l'horloge si le capteur est absent).
- Un remplacement n'est détecté que si l'usure remonte à 90 % ou plus (évite les faux remplacements).

## 1.0.3

- Carte : la section Carte passe avant Station et Entretien, et l'Historique est désormais tout en bas.

## 1.0.2

- Stock : une seule notification « À racheter » par robot, qui liste tous les consommables concernés (au lieu d'une notification par pièce).

## 1.0.1

- Les notifications portent l'icône d'un robot aspirateur (comme le frigo avec son icône de frigo).

## 1.0.0

Première version.

- Une seule carte `custom:aspirateur-card` avec un onglet par aspirateur et un onglet de réglages.
- Reprend toutes les fonctions de la carte `roborock-qrevo-card` : démarrer / pause / retour, sélection des pièces fusionnée dans « Démarrer », réglages en tuiles avec menus, réglage général ou par pièce (Xiaomi / Dreame), station et entretien repliables, anneau de batterie vert / orange / rouge, bandeau d'erreur.
- Section repliable « Carte » dans chaque onglet : la carte de zones (par exemple `xiaomi-vacuum-map-card`) se déclare avec `map_card:` et suit l'onglet.
- Historique des 7 derniers jours (surface, durée, nombre de nettoyages) pour chaque robot.
- Stocks de consommables gérés par l'intégration (remplace les `counter.*`), décomptés automatiquement au remplacement.
- Notifications iPhone intégrées : nettoyage terminé, robot bloqué (avec rappel et alerte critique), consommable à changer, stock bas, eau de la station, retour à la normale.
- La carte est servie par l'intégration et déclarée toute seule dans les ressources.
