// Notifications sur téléphone, par ntfy.sh (gratuit, sans compte). N'envoie que ce qui est déjà public sur le site. Argent fictif.
// Usage : node suivi/alertes.js robot             après essai.js : entrées et sorties du robot du site
//         node suivi/alertes.js championnat FICHIER   après championnat.js : le classement du soir, les éliminations
//         ajouter --sec pour afficher sans envoyer
const fs = require('fs'), path = require('path'), { NOM } = require('./marches.js'), { SAISON, ROBOTS } = require('./championnat-regles.js');
const SUJET = { robot: 'robot-en-direct-m7k2', championnat: 'championnat-robots-m7k2' }, SEC = process.argv.includes('--sec'), H = 36e5;
const fr = (v, n = 2) => Math.abs(v).toLocaleString('fr-FR', { minimumFractionDigits: n, maximumFractionDigits: n }), sg = (v, n = 2) => (+v.toFixed(n) > 0 ? '+' : +v.toFixed(n) < 0 ? '−' : '') + fr(v, n), px = v => v.toLocaleString('fr-FR', { minimumSignificantDigits: 5, maximumSignificantDigits: v >= 1e4 ? 7 : 5 }), appel = (u, o) => fetch(u, { signal: AbortSignal.timeout(15000), ...o });
// Rien n'est gardé ici : on relit les messages des 12 dernières heures pour ne jamais envoyer deux fois le même.
const BASE = process.env.NTFY || 'https://ntfy.sh'; // muet : rien dans le journal public, pour les portefeuilles
async function envoyer(sujet, l, muet = false) {
  const dit = muet ? () => {} : s => console.log(s); if (!l.length) return dit('Rien à envoyer'); let deja = [];
  if (!SEC) { const r = await appel(`${BASE}/${sujet}/json?poll=1&since=12h`); if (!r.ok) throw Error('lecture ' + r.status); deja = (await r.text()).split('\n').filter(Boolean).map(x => JSON.parse(x)); }
  for (const { title, message, unique, priority = 3, tags, click } of l) { if (deja.some(d => d.title === title && (unique || d.message === message))) continue; const corps = { topic: sujet, title, message, priority, tags, ...(click ? { click } : {}) }; if (SEC) { console.log(JSON.stringify(corps)); continue; } const r = await appel(BASE + '/', { method: 'POST', body: JSON.stringify(corps) }); if (!r.ok) throw Error('envoi ' + r.status); dit('Envoyé : ' + title); }
}
function robot(E, t = Date.now()) {
  const l = [], neuf = x => t - x < 6 * H, r = E.regles, entrees = [...E.trades, ...E.ouverts].filter(z => neuf(z.te)), sorties = E.trades.filter(z => neuf(z.ts)); // un même trade donne toujours exactement le même message
  const par = {}; for (const z of entrees) (par[z.te] ??= []).push(z);
  for (const te in par) { const q = par[te]; l.push({ t: +te, tags: ['robot'], title: q.length === 1 ? `${q[0].g > 0 ? 'Achat' : 'Vente'} ${NOM[q[0].c]}` : `Le robot prend ${q.length} trades`, message: (q.length === 1 ? `Entrée à ${px(q[0].pe)} $. Stop ${px(q[0].pe * (1 - q[0].g * r.stop / 100))} $, objectif ${px(q[0].pe * (1 + q[0].g * r.objectif / 100))} $.` : q.map(z => `${z.g > 0 ? 'Achat' : 'Vente'} ${NOM[z.c]} à ${px(z.pe)} $`).join('\n')) + '\nArgent fictif.' }); }
  for (const z of sorties) { const v = 100 * z.g * (z.ps / z.pe - 1) - r.frais; l.push({ t: z.ts, tags: [v > 0 ? 'white_check_mark' : 'x'], title: `${NOM[z.c]} : ${v > 0 ? 'objectif atteint' : 'stop touché'}`, message: `${sg(v)} %, soit ${sg(v * r.mise / 100)} € sur ${fr(r.mise, 0)} €. Entrée à ${px(z.pe)} $.\nArgent fictif.` }); }
  return l.sort((a, b) => a.t - b.t);
}
function championnat(E, t = Date.now()) {
  const l = [], tous = [...ROBOTS, ...E.invites], nom = id => tous.find(r => r.id === id)?.nom ?? id, rang = E.robots.filter(r => !r.sorti).map(r => ({ ...r, v: r.eur + r.ouverts.reduce((a, o) => a + o.lat, 0) })).sort((a, b) => b.v - a.v), h = new Date(t).getUTCHours();
  for (const c of E.coupes) if (t >= c && t - c < 6 * H) { const s = E.robots.filter(r => r.sorti === c); if (s.length) l.push({ priority: 4, tags: ['scissors'], unique: true, title: `${s.length} robot${s.length > 1 ? "s" : ""} éliminé${s.length > 1 ? "s" : ""}`, message: s.map(r => `${nom(r.id)} : ${sg(r.eur, 0)} €`).join('\n') }); }
  if (h >= 18 && h < 22 && E.robots.some(r => r.n)) { const p = rang.findIndex(r => r.id === 'hasard') + 1; l.push({ tags: ['trophy'], unique: true, title: `Classement du ${new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' })}`, message: rang.slice(0, 3).map((r, i) => `${i + 1}. ${nom(r.id)} : ${sg(r.v, 0)} €`).join('\n') + `\nLe hasard est ${p}${p === 1 ? 'er' : 'e'} sur ${rang.length}.` }); }
  return l;
}
module.exports = { robot, championnat, envoyer, SUJET };
if (require.main === module) (async () => { const q = process.argv[2]; if (q === 'robot') return envoyer(SUJET.robot, robot(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'talent', 'essai.json'), 'utf8')))); if (q === 'championnat') { const s = fs.readFileSync(process.argv[3], 'utf8'); return envoyer(SUJET.championnat, championnat(JSON.parse(s.replace('window.CHAMPIONNAT = ', '').replace(/;\s*$/, '')))); } throw Error('usage : robot ou championnat'); })().catch(e => console.log('Notifications non envoyées (' + e.message + '), le prochain passage réessaiera.')); // un souci de notification ne doit jamais bloquer le robot
