// Fait passer les robots du championnat, en argent fictif. Aucun ordre réel. Tourne après essai.js et plus.js, et ne touche pas au robot d'origine.
// Usage : node suivi/championnat.js _site/suivi            met à jour talent/championnat/ et écrit _site/suivi/championnat-etat.js
//         node suivi/championnat.js DOSSIER --essai 2026-11-01T00:00Z [2026-12-01T00:00Z] FICHIER   même calcul sur le passé, n'écrit que FICHIER (contrôle)
const fs = require('fs'), path = require('path'), crypto = require('crypto'); global.Bilan = require('./essai-calculs.js'); global.Marches = require('./marches.js'); global.Langage = require('./langage.js');
const Banc = require('./banc.js'), Labo = require('./labo.js'), { SAISON, ROBOTS } = require('./championnat-regles.js'), { bougie, U } = require('./essai-regles.js'), M5 = 3e5, JOUR = 864e5;
const LOCAL = path.join(__dirname, '..', 'hebergement', 'talent'), T = fs.existsSync(LOCAL) ? LOCAL : path.join(__dirname, '..', 'talent'), C = path.join(T, 'championnat');
const lire = f => fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null, ecrire = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', t); fs.renameSync(f + '.tmp', f); }, js = f => { const t = fs.readFileSync(f, 'utf8'); return JSON.parse(t.replace(/^(\(window\.\w+ \?\?= \{\}\)|window)\.\w+ = /, '').replace(/;\s*$/, '')); };
const sceau = (a, l) => crypto.createHash('sha256').update(a + '|' + l).digest('hex').slice(0, 16), rond = (v, n = 2) => Math.round(v * 10 ** n) / 10 ** n, UTC = t => new Date(t).toISOString().slice(0, 16).replace('T', ' ');

// Prix et volumes d'un marché depuis « de » : l'historique, puis les derniers jours.
function serie(c, de, OU, base) {
  const q = base[c]; if (!q) return null; let b;
  if (Marches.ROBOT.includes(c)) { const rec = JSON.parse(lire(path.join(T, 'recent.json')) || '{}'); b = Bilan.decoder([...JSON.parse(lire(path.join(T, c + '.json'))), ...(rec[c] || [])]); }
  else { const h = Bilan.decoder(js(path.join(OU, 'histoire', c + '.js'))), r = Bilan.decoder([q]), n = Math.round((r.t0 - h.t0) / M5), N = n + r.C.length; b = { t0: h.t0 }; if (n > h.C.length) throw Error('trou dans ' + c); for (const k of 'OHLC') { b[k] = new Float64Array(N); b[k].set(h[k].subarray ? h[k].subarray(0, Math.min(n, h[k].length)) : h[k].slice(0, n)); b[k].set(r[k], n); } }
  const v = js(path.join(OU, 'volumes', c + '.js')), V = new Float64Array(b.C.length).fill(NaN), pose = (t, s) => { const x = Marches.decoderVol(s, c), d = Math.round((t * 1000 - b.t0) / M5); for (let i = Math.max(0, -d); i < x.length && i + d < V.length; i++) V[i + d] = x[i]; }; pose(v.t, v.v); pose(q.t, q.v);
  const i0 = Math.max(0, Math.round((de - b.t0) / M5)), z = { t0: b.t0 + i0 * M5, V: V.slice(i0) }; for (const k of 'OHLC') z[k] = b[k].slice(i0); let n = z.V.length; while (n && z.V[n - 1] !== z.V[n - 1]) n--; if (n < z.V.length) for (const k of 'OHLCV') z[k] = z[k].slice(0, n); return z;
}
const jouer = (r, prix, debut, fin) => { const P = Langage.analyser(r.code, {}, r.bib), trades = [], ouverts = []; for (const c of r.marches) { const b = prix[c]; if (!b) continue; const q = Langage.simuler(P, b, { ut: r.ut, debut, fin, mise: r.mise, levier: r.levier ?? 1, frais: r.frais ?? SAISON.frais, fixe: true }); for (const t of q.trades) trades.push({ c, ...t }); if (q.ouvert) ouverts.push({ c, ...q.ouvert }); } trades.sort((a, b) => a.ts - b.ts || a.te - b.te || (a.c < b.c ? -1 : 1)); return { trades, ouverts }; };
// Prix connus à l'instant t : une coupe ne voit rien de la suite.
const couper = (prix, t) => { const out = {}; for (const c in prix) { const b = prix[c]; if (!b) continue; const n = Math.max(0, Math.min(b.C.length, Math.round((t - b.t0) / M5))), z = { t0: b.t0 }; if (n < 300) continue; for (const k of 'OHLCV') z[k] = b[k].slice(0, n); out[c] = z; } return out; };
const vaut = z => z.trades.reduce((a, t) => a + t.eur, 0) + z.ouverts.reduce((a, o) => a + o.eur * o.latent / 100, 0);
// Tout est soldé au prix de l'instant t : élimination ou fin de saison.
const solder = (z, prix, t) => { const l = z.ouverts.map(o => ({ c: o.c, g: o.g, te: o.te, ts: t, pe: o.pe, ps: prix[o.c].C[prix[o.c].C.length - 1], r: o.latent + SAISON.frais, net: o.latent, eur: o.eur * o.latent / 100, mise: o.mise, raison: 'coupe' })).sort((a, b) => a.te - b.te || (a.c < b.c ? -1 : 1)); return { trades: [...z.trades, ...l], ouverts: [] }; };
// Toute la saison, d'un coup. Ce qui précède une coupe ne dépend jamais de la suite, donc le résultat est toujours le même.
function saison(robots, prix, S, jusqua) {
  const de = r => Math.max(S.debut, r.depuis ?? 0), L = robots.map(r => ({ r, sorti: null, trades: [], ouverts: [] }));
  for (const t of S.coupes) { if (t > jusqua) break; const P = couper(prix, t), enJeu = L.filter(z => !z.sorti).map(z => ({ z, ...jouer(z.r, P, de(z.r), t) })), l = enJeu.filter(q => q.z.r.id !== 'hasard' && q.trades.length >= S.epargne).sort((a, b) => vaut(a) - vaut(b)); for (const q of l.slice(0, S.sortants)) Object.assign(q.z, solder(q, P, t), { sorti: t }); }
  const fini = jusqua >= S.fin, P = fini ? couper(prix, S.fin) : prix; for (const z of L) if (!z.sorti) { const q = jouer(z.r, P, de(z.r), S.fin); Object.assign(z, fini ? solder(q, P, S.fin) : q); } return L;
}
// Part des joueurs au hasard battus : les mêmes trades, tous décalés ensemble à d'autres moments de la saison. Trop tôt avant 30 trades et 14 jours.
// Les 190 derniers jours de chaque marché, depuis un lundi : de quoi faire tourner un robot en direct sans charger tout l'historique.
function proches(OU, prix, jusqua) { const LUNDI = Date.UTC(2024, 0, 1), de = LUNDI + Math.floor((jusqua - 190 * JOUR - LUNDI) / (7 * JOUR)) * 7 * JOUR; for (const c in prix) { const b = prix[c]; if (!b) continue; const i0 = Math.max(0, Math.round((de - b.t0) / M5)), n = b.C.length; let d = '', v = ''; for (let i = i0; i < n; i++) { d += bougie(U(b.O[i]), U(b.H[i]), U(b.L[i]), U(b.C[i])); v += Marches.coderVol(b.V[i] || 0, c); } ecrire(path.join(OU, 'proche', c + '.js'), `(window.PROCHE ??= {}).${c} = ${JSON.stringify({ t: (b.t0 + i0 * M5) / 1000, p: U(b.O[i0]), d, v, ...(i0 ? {} : { tout: 1 }) })};\n`); } }
async function battus(prix, trades, de, fin, r) {
  if (trades.length < SAISON.preuve || fin - de < 14 * JOUR) return null; fin = Math.min(fin, ...new Set(trades.map(t => t.c)).values().map(c => prix[c].t0 + prix[c].C.length * M5)); // un marché peut avoir une bougie de retard sur les autres
  const l = trades.map(t => t.raison === 'coupe' ? { ...t, raison: 'signal' } : t), o = { debut: de, fin, levier: r.levier ?? 1 };
  const h = await Banc.hasard(prix, l, o, 400); return h >= 97 ? Banc.hasard(prix, l, o, 4000) : h;
}
async function principal() {
  const OU = process.argv[2], essai = process.argv[3] === '--essai'; if (!OU) throw Error('usage : node suivi/championnat.js DOSSIER');
  const S = { ...SAISON, debut: Date.parse(SAISON.debut), fin: Date.parse(SAISON.fin), coupes: SAISON.coupes.map(Date.parse) }; let sortie = null; if (essai) { S.debut = Date.parse(process.argv[4]); const c = process.argv[5]; S.coupes = c && !Number.isNaN(Date.parse(c)) ? [Date.parse(c)] : []; sortie = process.argv.at(-1); }
  const base = js(path.join(OU, 'plus-base.js')), invites = essai ? [] : JSON.parse(lire(path.join(C, 'invites.json')) || '[]'), robots = [...ROBOTS, ...invites], prix = {}, faute = []; for (const c of new Set(robots.flatMap(r => r.marches))) try { prix[c] = serie(c, Date.parse(SAISON.prix), OU, base) ?? undefined; if (!prix[c]) faute.push(c); } catch (e) { faute.push(c + ' (' + e.message + ')'); }
  const jusqua = Math.max(...Object.values(prix).filter(Boolean).map(b => b.t0 + b.C.length * M5)), L = saison(robots, prix, S, jusqua), candidats = robots.filter(r => r.id !== 'hasard').length, etat = [];
  for (const { r, trades, ouverts, sorti } of L) {
    const de = Math.max(S.debut, r.depuis ?? 0), s = Banc.stats(trades), fin = sorti ?? Math.min(jusqua, S.fin), h = await battus(prix, trades, de, fin, r), pas = Math.max(1, Math.ceil(trades.length / 200)); let k = 0; const pts = []; trades.forEach((t, i) => { k += t.eur; if (i % pas === pas - 1 || i === trades.length - 1) pts.push([Math.round(t.ts / 1000), rond(k)]); });
    etat.push({ id: r.id, n: s.n, g: trades.filter(t => t.eur > 0).length, eur: rond(s.total, 4), dd: rond(s.dd), pf: s.pf === Infinity ? null : rond(s.pf), hasard: h === null ? null : rond(h, 2), sorti, pts, ...(r.depuis ? { depuis: r.depuis } : {}), trades: trades.slice(-40).map(t => [t.c, t.g, t.te / 1000, t.pe, t.ts / 1000, t.ps, rond(t.eur), t.raison]), ouverts: ouverts.map(o => ({ c: o.c, g: o.g, te: o.te, pe: o.pe, sl: o.sl, tp: o.tp, eur: rond(o.eur, 4), lat: rond(o.eur * o.latent / 100, 4) })) });
  }
  const cours = {}; for (const c in prix) if (prix[c]) cours[c] = prix[c].C[prix[c].C.length - 1];
  if (!essai) proches(OU, prix, jusqua);
  const E = { jusqua, debut: S.debut, fin: S.fin, coupes: S.coupes, barre: rond(Labo.barre(candidats)), candidats, faute, cours, invites: invites.map(({ id, nom, dit, par, ut, marches, code, mise, depuis }) => ({ id, nom, dit, par, ut, marches, code, mise, depuis })), robots: etat };
  if (essai) { ecrire(sortie, JSON.stringify({ ...E, tous: L.map(z => ({ id: z.r.id, sorti: z.sorti, trades: z.trades })) })); console.log('essai écrit'); return; }
  // Journal : chaque trade fermé est ajouté une fois, scellé par le précédent. Un trade déjà écrit n'est jamais corrigé.
  const J = path.join(C, 'journal.csv'), depart = sceau('championnat', JSON.stringify([SAISON, ROBOTS])), vieux = (lire(J) || '').trim().split('\n').slice(1).filter(Boolean); let s = depart; for (const l of vieux) { const i = l.lastIndexOf(';'); if (sceau(s, l.slice(0, i)) !== l.slice(i + 1)) throw Error('le journal du championnat a été modifié, ou une règle a changé. Rien n’a été écrit.'); s = l.slice(i + 1); }
  const deja = new Set(vieux.map(l => l.slice(0, l.lastIndexOf(';')))), ligne = (r, t) => [r.id, t.c.toUpperCase(), t.g > 0 ? 'achat' : 'vente', UTC(t.te), +t.pe.toPrecision(9), UTC(t.ts), +t.ps.toPrecision(9), t.raison, t.eur.toFixed(2)].join(';'), toutes = L.flatMap(z => z.trades.map(t => [t.ts, ligne(z.r, t)])).sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : 1)), set = new Set(toutes.map(q => q[1])), neuves = toutes.filter(q => !deja.has(q[1])).map(q => q[1]);
  E.ecarts = [...deja].filter(l => !set.has(l)).length; if (E.ecarts && !faute.length) console.log('ATTENTION : ' + E.ecarts + ' trades du journal ne ressortent plus du calcul');
  ecrire(J, ['Robot;Marché;Sens;Entrée UTC;Prix entrée;Sortie UTC;Prix sortie;Pourquoi;Résultat;Sceau', ...vieux, ...neuves.map(l => l + ';' + (s = sceau(s, l)))].join('\n') + '\n'); fs.copyFileSync(J, path.join(OU, 'journal-championnat.csv'));
  ecrire(path.join(OU, 'championnat-etat.js'), 'window.CHAMPIONNAT = ' + JSON.stringify(E) + ';\n');
  console.log(`CHAMPIONNAT jusqu'au ${UTC(jusqua)} UTC : ${robots.length} robots, ${deja.size + neuves.length} trades fermés dont ${neuves.length} nouveaux, ${etat.reduce((a, r) => a + r.ouverts.length, 0)} ouverts${faute.length ? '. Sans prix : ' + faute.join(', ') : ''}`);
}
module.exports = { serie, jouer, saison, couper, vaut }; if (require.main === module) principal().catch(e => { console.log('ECHEC CHAMPIONNAT : ' + e.message); process.exit(1); });
