# Robot en direct

Robot de trading crypto en argent fictif. Aucun ordre n'est passé, aucun compte n'est relié.

- `suivi/essai.js` relit les prix publics de Binance et complète `suivi/journal-essai.csv`, dont chaque ligne est scellée par la précédente.
- `index.html` applique les mêmes règles en direct dans le navigateur.
- `.github/workflows/robot.yml` relance le robot toutes les heures et met le site à jour.

Les règles sont figées depuis le 22 décembre 2026. Rien ici n'est un conseil d'investissement.

## Championnat des robots

20 robots en argent fictif, règles figées dans `suivi/championnat-regles.js`. `suivi/championnat.js` les fait passer toutes les heures, tient le journal scellé `talent/championnat/journal.csv` et écrit le classement. Les invités sont dans `talent/championnat/invites.json`.

## Notifications

`suivi/alertes.js` envoie les entrées et sorties du robot, et le classement du soir, par ntfy.sh. Il ne transmet que ce qui est déjà public sur le site.

## Portefeuilles en ligne

`suivi/comptes.js` fait tourner les robots des portefeuilles fictifs reliés, page fermée, et envoie leurs notifications. Le calcul est le même que dans la page (`suivi/moteur.js`). Chaque portefeuille est chiffré sur l'appareil (`suivi/coffre.js`) et passe par des relais Nostr (`suivi/courrier.js`) : `talent/comptes/` ne contient que des copies illisibles. Le nom et le mot de passe d'un compte ne quittent jamais l'appareil en clair : ils servent à calculer la clé qui ouvre la fiche de connexion.
