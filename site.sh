#!/bin/sh
# Assemble le site : la page, ses programmes et les prix. Appelé après chaque passage du robot.
set -e
rm -rf _site; mkdir -p _site/suivi/histoire
cp index.html entree.html terminal.html manifest.webmanifest sw.js _site/
cp -R icones _site/
cp suivi/essai-calculs.js suivi/essai-regles.js suivi/labo.js suivi/connexion.js suivi/courrier.js suivi/compte.js suivi/coffre.js suivi/moteur.js suivi/import.js suivi/pro.css suivi/pro.js suivi/porte.js suivi/coupure.js suivi/ligue.js suivi/appli.js suivi/championnat-regles.js suivi/championnat-passe.js suivi/marches.js suivi/site.css suivi/poste.js suivi/banc.js suivi/graphe.js suivi/langage.js suivi/oeil.js suivi/methode.js suivi/methode-passe.js suivi/defi.js suivi/auto-passe.js suivi/direct-donnees.js suivi/journal-essai.csv _site/suivi/
for c in btc eth xrp sol bnb doge ada link avax ltc sui trx; do
  { printf '(window.HIST ??= {}).%s = ' "$c"; cat "talent/$c.json"; echo ';'; } > "_site/suivi/histoire/$c.js"
done
