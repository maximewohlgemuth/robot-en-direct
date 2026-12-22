// Robot d'essai, en ARGENT FICTIF. Aucun ordre réel, aucun compte, aucune clé.
// Règles reprises du code ProRealTime et figées dans essai-regles.js. Ne pas modifier : c'est ce qui rend l'essai honnête.
// Usage : node essai.js            met à jour les prix, le journal, le résumé et les deux fichiers de la page
//         node essai.js --rejeu 2026-09-01T00:00Z DOSSIER   même calcul depuis une autre date, sans réseau, écrit ailleurs (contrôle)
const fs = require('fs'), path = require('path'), crypto = require('crypto'), B = require('./essai-calculs.js'), { REGLES, CRYPTOS, jouer, bougie, U, M5 } = require('./essai-regles.js');
const PAGE = path.join(__dirname, '..', 'talent');
const args = process.argv.slice(2), rejeu = args[0] === '--rejeu', DEBUT = Date.parse(rejeu ? args[1] : REGLES.debut), SORTIE = rejeu ? args[2] : __dirname, FIN = rejeu && args[3] ? Date.parse(args[3]) : Infinity;
const echec = m => { console.log('ECHEC : ' + m); process.exit(1); };
const ecrire = (f, t) => { fs.writeFileSync(f + '.tmp', t); fs.renameSync(f + '.tmp', f); };
const sceau = (avant, ligne) => crypto.createHash('sha256').update(avant + '|' + ligne).digest('hex').slice(0, 16);

const lireBase = c => JSON.parse(fs.readFileSync(path.join(PAGE, c + '.json'), 'utf8')), RECENT = path.join(PAGE, 'recent.json');

async function bougies(c, t, max) {
  const l = [];
  while (t <= max) {
    let k; for (let e = 0; ; e++) try { const r = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${c.toUpperCase()}USDT&interval=5m&startTime=${t}&limit=1000`, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw Error('réponse ' + r.status); k = await r.json(); break; } catch (x) { if (e === 2) throw Error(c + ' : ' + x.message); await new Promise(r => setTimeout(r, 1500)); }
    k = k.filter(q => q[0] <= max); if (!k.length) break; l.push(...k); t = k[k.length - 1][0] + M5; if (k.length < 1000) break;
  }
  return l;
}
async function rafraichir(recent) {
  const max = Math.floor((Date.now() - 20000) / M5) * M5 - M5; let n = 0; // dernière bougie déjà fermée
  const file = [...CRYPTOS], un = async () => { for (let c; c = file.shift();) {
    const morceaux = recent[c] ??= [], b = B.decoder([...lireBase(c), ...morceaux]), t0 = b.t0 + b.C.length * M5; let p = U(b.C[b.C.length - 1]), t = t0, d = '';
    if (t0 > max) continue; const l = await bougies(c, t0, max), v = new Map(l.map(q => [q[0], q])), fin = l.length ? l[l.length - 1][0] : t0 - M5;
    for (; t <= fin; t += M5) { const q = v.get(t), h = q ? U(+q[2]) : p, b = q ? U(+q[3]) : p, f = q ? U(+q[4]) : p; d += bougie(p, h, b, f); p = f; n++; }
    if (!d) continue; if (morceaux.length) morceaux[morceaux.length - 1].d += d; else morceaux.push({ t: t0 / 1000, p: U(b.C[b.C.length - 1]), d });
  } };
  await Promise.all([un(), un(), un(), un()]); return n;
}


const UTC = t => new Date(t).toISOString().slice(0, 16).replace('T', ' '), NOM = c => B.CRYPTOS[c][0], fr = (v, d = 2) => v.toFixed(d).replace('.', ',').replace('-', '−').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const TETE = 'Entrée UTC;Crypto;Sens;Prix entrée;Sortie UTC;Prix sortie;Gain avant frais;Mise;Sceau';
const ligne = t => [UTC(t.te), c2(t.c), t.g === 1 ? 'achat' : 'vente', t.pe, UTC(t.ts), t.ps, (REGLES.mise * t.r / 100).toFixed(2), REGLES.mise].join(';'), c2 = c => c.toUpperCase() + '/USDT';

async function principal() {
  let recent = fs.existsSync(RECENT) ? JSON.parse(fs.readFileSync(RECENT, 'utf8')) : {}, neuves = 0;
  if (!rejeu) { try { neuves = await rafraichir(recent); } catch (e) { echec('prix non récupérés (' + e.message + '). Rien n’a été modifié, le prochain passage rattrapera.'); } }
  const prix = {}; for (const c of CRYPTOS) prix[c] = B.decoder([...lireBase(c), ...(recent[c] || [])]);
  const { trades, ouverts, jusqua } = jouer(prix, DEBUT, FIN), J = path.join(SORTIE, 'journal-essai.csv'), depart = sceau('essai', JSON.stringify(REGLES));
  const lignes = trades.map(ligne), chaine = []; let s = depart; for (const l of lignes) chaine.push(l + ';' + (s = sceau(s, l)));
  const deja = fs.existsSync(J) ? fs.readFileSync(J, 'utf8').trim().split('\n').slice(1) : [];
  if (deja.length > chaine.length || deja.some((l, i) => l !== chaine[i])) echec('le journal ne correspond plus aux règles et aux prix : il a été modifié, ou une règle a changé. Rien n’a été écrit.');
  const nouveaux = trades.slice(deja.length), net = t => t.r - REGLES.frais, total = trades.reduce((a, t) => a + REGLES.mise * net(t) / 100, 0), g = trades.filter(t => t.r > 0).length;
  if (!rejeu && neuves) ecrire(RECENT, JSON.stringify(recent));
  ecrire(J, [TETE, ...chaine].join('\n') + '\n');
  const P = path.join(__dirname, 'essai-passe.json'), passe = fs.existsSync(P) ? JSON.parse(fs.readFileSync(P, 'utf8')) : null;
  if (!rejeu) ecrire(path.join(PAGE, 'essai.json'), JSON.stringify({ debut: DEBUT, jusqua, regles: { stop: REGLES.stop, objectif: REGLES.objectif, frais: REGLES.frais, mise: REGLES.mise, capital: REGLES.capital }, trades: trades.map(({ c, g, te, pe, ts, ps }) => ({ c, g, te, pe, ts, ps })), ouverts, passe }));
  const etat = [`Mis à jour jusqu'au ${UTC(jusqua)} UTC, départ le ${UTC(DEBUT)} UTC.`, `Trades fermés : ${trades.length} sur les 50 nécessaires au verdict. Gagnants : ${g}.`, `Résultat fictif : ${total >= 0 ? '+' : ''}${fr(total)} € sur un capital de ${fr(REGLES.capital, 0)} €, à ${REGLES.mise} € par trade, frais compris.`, `Positions ouvertes : ${ouverts.length} sur 12.${ouverts.map(o => ` ${o.g === 1 ? 'Achat' : 'Vente'} ${NOM(o.c)} (${o.latent >= 0 ? '+' : ''}${fr(o.latent)} %).`).join('')}`];
  if (!rejeu) { // les 17 à 18 derniers jours, depuis minuit UTC pour garder des bougies de 15 min alignées, pour « Robot en direct.html », qui prend la suite à la seconde
    const base = {}, garde = 5000; for (const c of CRYPTOS) { const b = prix[c], N = (jusqua - b.t0) / M5, i0 = Math.min(Math.floor((N - garde) / 288) * 288, Math.round((Date.UTC(2026, 11, 5) - b.t0) / M5)); let d = ''; for (let i = i0; i < N; i++) d += bougie(U(b.O[i]), U(b.H[i]), U(b.L[i]), U(b.C[i])); base[c] = { t: (b.t0 + i0 * M5) / 1000, p: U(b.O[i0]), d }; }
    ecrire(path.join(__dirname, 'direct-donnees.js'), 'window.DONNEES = ' + JSON.stringify({ jusqua, trades, ouverts, passe, base, recent, modele: JSON.parse(fs.readFileSync(path.join(PAGE, 'essai-passe.json'), 'utf8')).map(t => [t.c, t.g, t.te]) }) + ';\n');
  }
  ecrire(path.join(SORTIE, 'resume-essai.md'), ['# Robot d\'essai, en argent fictif', '', ...etat.map(l => '- ' + l), '', 'Prix Binance en USDT, comptés comme des euros. Avant 50 trades fermés, il est trop tôt pour conclure.', ''].join('\n'));
  console.log(['ROBOT D\'ESSAI (argent fictif)', ...etat, `Nouveaux trades : ${nouveaux.length}`, ...nouveaux.slice(-10).map(t => `  ${UTC(t.te)} ${t.g === 1 ? 'achat' : 'vente'} ${NOM(t.c)} : ${t.r > 0 ? 'objectif atteint' : 'stop touché'} (${t.r > 0 ? '+' : '−'}${Math.abs(t.r)} %)`), `Bougies ajoutées : ${neuves}`].join('\n'));
}
if (require.main === module) principal().catch(e => echec(e.message));
