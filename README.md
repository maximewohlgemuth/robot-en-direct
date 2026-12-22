# Robot en direct

Robot de trading crypto en argent fictif. Aucun ordre n'est passé, aucun compte n'est relié.

- `suivi/essai.js` relit les prix publics de Binance et complète `suivi/journal-essai.csv`, dont chaque ligne est scellée par la précédente.
- `index.html` applique les mêmes règles en direct dans le navigateur.
- `.github/workflows/robot.yml` relance le robot toutes les 3 heures et met le site à jour.

Les règles sont figées depuis le 22 décembre 2026. Rien ici n'est un conseil d'investissement.
