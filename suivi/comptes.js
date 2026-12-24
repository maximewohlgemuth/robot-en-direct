// Fait tourner les portefeuilles en ligne, en argent fictif : robots, coupures, stops posés à la main, notifications et bilan du soir. Aucun ordre réel.
// Usage : node suivi/comptes.js _site/suivi   (après plus.js et championnat.js ; clé privée dans COMPTES_CLE)
// Le journal du serveur est public : on n'y écrit que des nombres, jamais un titre, un montant ni un identifiant.
const fs = require('fs'), path = require('path'), { Worker, isMainThread, workerData, parentPort } = require('worker_threads');
global.Bilan = require('./essai-calculs.js'); global.Marches = require('./marches.js'); global.Langage = require('./langage.js');
const Coffre = require('./coffre.js'), Moteur = require('./moteur.js'), Coupure = require('./coupure.js'), Courrier = require('./courrier.js'), { NOM, TOUS } = Marches, { M5 } = Moteur, JOUR = 864e5, H = 36e5, LUNDI = Date.UTC(2024, 0, 1), KLINES = process.env.KLINES || 'https://data-api.binance.vision/api/v3/klines';
const LOCAL = path.join(__dirname, '..', 'hebergement', 'talent'), C = process.env.COMPTES_DIR || path.join(fs.existsSync(LOCAL) ? LOCAL : path.join(__dirname, '..', 'talent'), 'comptes'), PLACES = 20, PAR_COMPTE = 45e3, EN_TOUT = 15e4;
const lire = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw Error('fichier abîmé'); } }, ecrire = (f, o) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(o)); fs.renameSync(f + '.tmp', f); };
const fr = (v, n = 2) => Math.abs(v).toLocaleString('fr-FR', { minimumFractionDigits: n, maximumFractionDigits: n }), sg = (v, n = 2) => (+v.toFixed(n) > 0 ? '+' : +v.toFixed(n) < 0 ? '−' : '') + fr(v, n), px = v => v.toLocaleString('fr-FR', { minimumSignificantDigits: 5, maximumSignificantDigits: v >= 1e4 ? 7 : 5 }), eu = v => sg(v) + ' €', net = s => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 40) || 'Robot', pl = n => n > 1 ? 's' : '';
const QUOI = { stop: 'Stop touché', suiveur: 'Stop suiveur touché', objectif: 'Objectif atteint', liquidation: 'Position liquidée', signal: 'Signal de sortie' };

// ---------- Calcul d'un portefeuille ----------
// Mêmes prix, même point de départ et mêmes fonctions que la page : le résultat est le même.
function unRobot(r, etat, de, prix) {
  const bib = r.bib ?? Object.fromEntries((etat.indics || []).map(i => [i.nom, i.code])), P = Langage.analyser(r.code, {}, bib), q = { trades: [], ouverts: [] }, cs = []; let fin = Infinity;
  for (const c of r.cryptos) { const b = TOUS.includes(c) ? prix(c, de) : null; if (!b) continue; cs.push(c); fin = Math.min(fin, b.t0 + b.C.length * M5); const z = Langage.simuler(P, b, Moteur.options(r)); q.trades.push(...z.trades.map(t => Moteur.echT(c, t, r))); if (z.ouvert) q.ouverts.push(r.paliers ? Moteur.echO(c, z.ouvert, r) : { c, ...z.ouvert }); }
  q.trades.sort((a, b) => a.ts - b.ts); if (!cs.length) return { ...q, gain: 0, coupe: null };
  const cours = c => prix(c, de);
  if (r.budget != null && fin > r.depuis) { const L = Coupure.morceaux(q, r.frais, r.levier), x = Coupure.chercher(L, cours, r.depuis, fin, t => Moteur.perteMax(r, t)); if (x) { const f = Coupure.arret(L, cours, x.t); return { trades: q.trades.filter(t => t.ts < x.t), ouverts: [], gain: Math.max(-r.budget, f.eur), coupe: x.t }; } }
  return { ...q, gain: q.trades.reduce((a, t) => a + t.eur, 0) + q.ouverts.reduce((a, o) => { const b = cours(o.c); return a + Moteur.latent(o, b.C[b.C.length - 1], r.frais); }, 0), coupe: null };
}
// Stops, objectifs et ordres posés à la main : minute par minute depuis la dernière vérification.
async function aLaMain(k, evs, t) {
  const der = {}, minute = Math.floor(t / 6e4) * 6e4;
  for (const c of new Set([...k.pos, ...k.ordres].map(p => p.c))) {
    if (!TOUS.includes(c)) continue; let de = Math.ceil(Math.min(...[...k.pos, ...k.ordres].filter(p => p.c === c).map(Moteur.des)) / 6e4) * 6e4; if (de >= minute) de = minute - 6e4;
    for (let n = 0; n < 60 && de < minute; n++) {
      const r = await fetch(`${KLINES}?symbol=${c.toUpperCase()}USDT&interval=1m&startTime=${de}&limit=1000`, { signal: AbortSignal.timeout(15000) }); if (!r.ok) break; const l = (await r.json()).filter(z => z[6] < t - 1500); if (!l.length) break;
      for (const z of l) { der[c] = +z[4]; Moteur.passer(k, c, +z[1], +z[2], +z[3], z[6], z[0], (o, pe, te) => { k.pos.push(Moteur.position(o, pe, te, 'o' + (o.t ?? '') + o.c)); evs.push({ cle: `e:${o.c}:${o.t}:${o.pe}`, t: te, titre: `Ordre exécuté : ${o.g > 0 ? 'achat' : 'vente'} ${NOM[o.c]}`, dit: `Entrée à ${px(pe)} $.` }); }, (p, ps, ts, raison) => { const eur = Moteur.solder(k, p, ps, ts, raison); if (eur !== null) evs.push({ cle: `s:${p.id}:${ts}`, t: ts, titre: `${NOM[p.c]} fermé, ${eu(eur)}`, dit: `${QUOI[raison]}. Ton trade à la main.`, eur }); }); }
      de = l[l.length - 1][6] + 1; for (const p of [...k.pos, ...k.ordres]) if (p.c === c) p.sur = Math.max(Moteur.des(p), de);
    }
  }
  return der;
}
async function calculer(etat, memo, prix, t) {
  const evs = [], L = etat.robots.filter(r => r.depuis), de = L.length ? LUNDI + Math.floor((Math.min(...L.map(r => r.depuis)) - 120 * JOUR - LUNDI) / (7 * JOUR)) * 7 * JOUR : 0, R = []; let dans = 0, enCours = 0;
  for (const r of L) {
    const nom = net(r.nom); let q; try { q = unRobot(r, etat, de, prix); } catch { R.push({ id: r.id, nom, faute: true }); if (r.budget != null) dans += r.budget; continue; }
    if (r.budget != null) dans += r.budget + q.gain; enCours += q.ouverts.length; R.push({ id: r.id, nom, gain: q.gain, n: q.trades.length, o: q.ouverts.length, coupe: q.coupe });
    const entree = (c, g, te, pe, eur) => evs.push({ cle: `o:${r.id}:${c}:${te}`, t: te, titre: `${nom} : ${g > 0 ? 'achat' : 'vente'} ${NOM[c]}`, dit: `Entrée à ${px(pe)} $, avec ${fr(eur, 0)} €.` });
    // Une position prise ou fermée en plusieurs fois ne fait qu'un message par moment.
    const F = new Map(); for (const z of q.trades) { const k = z.c + ':' + z.ts, v = F.get(k); if (v) { v.eur += z.eur; v.te = Math.min(v.te, z.te); } else F.set(k, { ...z }); } for (const z of F.values()) evs.push({ cle: `f:${r.id}:${z.c}:${z.ts}`, t: z.ts, titre: `${nom} : ${NOM[z.c]} fermé, ${eu(z.eur)}`, dit: `${QUOI[z.raison] ?? 'Sortie'}. De ${px(z.pe)} $ à ${px(z.ps)} $.`, eur: z.eur });
    for (const z of [...F.values()]) if (z.ts - z.te > 0) entree(z.c, z.g, z.te, z.pe, z.mise * r.levier); for (const o of q.ouverts) entree(o.c, o.g, o.te, o.jambes?.[0]?.pe ?? o.pe, o.eur);
    if (q.coupe) evs.push({ cle: `x:${r.id}:${r.depuis}`, t: q.coupe, titre: `Coupure automatique : ${nom}`, dit: `Il a trop perdu, il s’arrête à ${eu(q.gain)}. Il te reste ${fr(r.budget + q.gain)} €.`, urgent: true, eur: q.gain });
  }
  const k = memo?.man?.n === etat.n ? memo.man.k : { capital: etat.compte.capital + etat.compte.histo.reduce((a, z) => a + z.eur, 0), pos: structuredClone(etat.compte.pos), ordres: structuredClone(etat.compte.ordres), histo: [], der: {} }, der = await aLaMain(k, evs, t); Object.assign(k.der, der); k.capital += k.histo.reduce((a, z) => a + z.eur, 0); k.histo = [];
  const total = k.capital + dans + k.pos.reduce((a, p) => a + p.mise * p.lev * (100 * p.g * ((k.der[p.c] ?? p.pe) / p.pe - 1) - Moteur.FRAIS) / 100, 0); return { evs, R, total, gain: total - etat.argent.verse, enCours: enCours + k.pos.length, man: { n: etat.n, k } };
}

// ---------- Messages ----------
function messages(evs, q, memo, etat, t) {
  const l = [], vus = { ...(memo?.vus || {}) }, essai = etat.enligne?.essai ?? 0, on = { trades: true, soir: true, ...(etat.enligne || {}) }; for (const c in vus) if (t - vus[c] > 21 * JOUR) delete vus[c];
  // Premier passage, ou trade trop vieux pour intéresser quelqu'un : noté sans rien envoyer.
  const neufs = evs.filter(e => !(e.cle in vus)).sort((a, b) => a.t - b.t); for (const e of neufs) vus[e.cle] = t; const dire = neufs.filter(e => e.t >= (etat.cree ?? 0) && t - e.t < JOUR && (memo || t - e.t < 2 * H) && on.trades);
  const urg = dire.filter(e => e.urgent), autres = dire.filter(e => !e.urgent), click = process.env.SITE ? process.env.SITE + 'terminal.html#solde' : undefined, FIN = '\nArgent fictif.';
  for (const e of urg) l.push({ title: e.titre, message: e.dit + FIN, priority: 4, tags: ['warning'], click });
  if (autres.length === 1) { const [e] = autres; l.push({ title: e.titre, message: e.dit + FIN, tags: [e.eur === undefined ? 'robot' : e.eur > 0 ? 'white_check_mark' : 'x'], click }); }
  else if (autres.length) { const f = autres.filter(e => e.eur !== undefined); l.push({ title: `${autres.length} mouvements${f.length ? `, ${eu(f.reduce((a, e) => a + e.eur, 0))}` : ''}`, message: autres.slice(0, 10).map(e => e.titre).join('\n') + (autres.length > 10 ? `\net ${autres.length - 10} autre${pl(autres.length - 10)}` : '') + FIN, tags: ['robot'], click }); }
  if (!memo) l.push({ title: 'Tes robots sont en ligne', message: `${q.R.length} robot${pl(q.R.length)} suivi${pl(q.R.length)}, même page fermée. Tes notifs arriveront ici.` + FIN, tags: ['wave'], click });
  else if (essai > (memo.essai ?? 0)) l.push({ title: 'Ça marche', message: 'C’est l’essai que tu as demandé. Tes robots écriront ici.', tags: ['wave'], click });
  // Bilan du soir : à partir de 20 h, heure de Paris, une fois par jour. Un passage en retard compte encore jusqu'à 1 h du matin.
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(t)).map(z => [z.type, z.value])), h = +p.hour; let soir = memo?.soir;
  if (h >= 20 || h < 1) { const j = h >= 20 ? `${p.year}-${p.month}-${p.day}` : new Date(Date.UTC(p.year, p.month - 1, p.day) - JOUR).toISOString().slice(0, 10); if (soir?.j !== j) { const act = q.R.length || q.enCours; if (on.soir && act && memo) { const B = q.R.filter(r => !r.faute).sort((a, b) => b.gain - a.gain), d = soir ? q.gain - soir.gain : null; l.push({ title: `Ton bilan : ${fr(q.total)} €`, message: `${d === null ? '' : `Depuis le dernier bilan : ${eu(d)}.\n`}Depuis le début : ${eu(q.gain)}.${B.length > 1 ? `\nMeilleur robot : ${B[0].nom}, ${eu(B[0].gain)}.\nMoins bon : ${B.at(-1).nom}, ${eu(B.at(-1).gain)}.` : ''}\n${q.enCours} trade${pl(q.enCours)} en cours.` + FIN, tags: ['bar_chart'], click }); } if (memo) soir = { j, gain: q.gain }; } }
  return { l, vus, soir, essai };
}

// ---------- Un compte dans son propre fil : un code trop long s'arrête sans bloquer les autres ----------
if (!isMainThread) (async () => {
  const { serie } = require('./championnat.js'), { OU, etat, memo, t } = workerData, base = JSON.parse(fs.readFileSync(path.join(OU, 'plus-base.js'), 'utf8').replace(/^window\.\w+ = /, '').replace(/;\s*$/, '')), P = {}, prix = (c, de) => P[c] === undefined ? P[c] = (() => { try { return serie(c, de, OU, base); } catch { return null; } })() : P[c];
  parentPort.postMessage(await calculer(etat, memo, prix, t));
})();
const enFil = (d, max) => new Promise((ok, non) => { const w = new Worker(__filename, { workerData: d, env: { TZ: process.env.TZ, KLINES }, stdout: true, stderr: true }), m = setTimeout(() => { w.terminate(); non(Error('trop long')); }, max); w.once('message', v => { clearTimeout(m); w.terminate(); ok(v); }); w.once('error', () => { clearTimeout(m); non(Error('calcul')); }); });

async function principal() {
  const OU = process.argv[2]; if (!OU) throw Error('dossier'); if (!process.env.COMPTES_CLE) return console.log('COMPTES : pas de clé, rien à faire'); const prive = await Coffre.clePrivee(process.env.COMPTES_CLE.trim()), debut = Date.now(), F = path.join(C, 'liste.json'), liste = lire(F) ?? { comptes: [], finis: [] }; let nouveaux = 0, envoyes = 0, rates = 0, passes = 0, enleves = 0;
  // Un inconnu peut écrire sur les relais : il faut une clé lisible par ce serveur, et qu'elle corresponde à l'adresse qui a signé.
  try { for (const e of await Courrier.lire({ '#t': [Courrier.R.etiquette], limit: 300 })) { const m = Coffre.lireMessage(e.content); if (!m || liste.comptes.length >= PLACES || liste.comptes.some(c => c.a === e.pubkey) || liste.finis.includes(e.pubkey)) continue; try { const K = await Coffre.developper(m.k, prive); if ((await Courrier.adresse(K.o)).pub !== e.pubkey || (await Coffre.desceller(K, 'etat', m.s)).fin) continue; liste.comptes.push({ id: K.id, a: e.pubkey, k: m.k }); nouveaux++; } catch { } } } catch { console.log('COMPTES : inscriptions illisibles, au prochain passage'); }
  let lettres = null; if (liste.comptes.length) try { lettres = await Courrier.lire({ authors: liste.comptes.map(c => c.a) }); } catch { console.log('COMPTES : relais muets, on continue avec la dernière version'); }
  const { envoyer } = require('./alertes.js'), L = []; for (const c of liste.comptes) { const K = await Coffre.developper(c.k, prive), f = path.join(C, c.id + '.json'), a = lire(f); let memo = null; if (a?.memo) try { memo = await Coffre.desceller(K, 'memo', a.memo); } catch { } L.push({ K, f, a, memo, adr: c.a }); }
  const vieux = z => z.memo?.t ?? 0; for (const { K, f, a, memo, adr } of L.sort((x, y) => vieux(x) - vieux(y))) {
    const reste = EN_TOUT - (Date.now() - debut); if (reste < 5e3) { rates++; continue; }
    try {
      let s = a?.etat ?? null, n = a?.n ?? 0, etat = null; const v = await Coffre.derniere(K, (lettres ?? []).filter(e => e.pubkey === adr), n); if (v) { s = v.s; n = v.o.n; etat = v.o; } else if (s) etat = await Coffre.desceller(K, 'etat', s); if (!etat) continue;
      if (etat.fin) { fs.rmSync(f, { force: true }); liste.comptes = liste.comptes.filter(c => c.id !== K.id); liste.finis.push(adr); enleves++; continue; }
      const t = Date.now(), pub = path.join(OU, 'comptes', K.id + '.json'), fiche = etat.acces?.e; // la fiche de connexion, déjà chiffrée, a aussi une copie sur le site : les relais peuvent l'oublier
      if (typeof fiche?.content === 'string' && fiche.content.length < 4000 && await Courrier.verifier(fiche)) ecrire(path.join(OU, 'comptes', 'c-' + fiche.pubkey + '.json'), { c: fiche.content }); let q; try { q = await enFil({ OU: path.resolve(OU), etat, memo, t }, Math.min(PAR_COMPTE, reste)); } catch { rates++; ecrire(pub, { n, etat: s, memo: a?.memo ?? null }); if (n !== a?.n) ecrire(f, { n, etat: s, memo: a?.memo ?? null }); continue; }
      const m = messages(q.evs, q, memo, etat, t); let recu = true; try { await envoyer(K.notif, m.l, true); envoyes += m.l.length; } catch { recu = false; rates++; } // non envoyé : on le retentera
      const suite = { t, n, total: q.total, gain: q.gain, enCours: q.enCours, R: q.R, man: q.man, vus: recu ? m.vus : memo?.vus ?? {}, soir: recu ? m.soir : memo?.soir, essai: recu ? m.essai : memo?.essai ?? 0 }, o = { n, etat: s, memo: await Coffre.sceller(K, 'memo', suite) }; ecrire(pub, o); passes++;
      if (n !== a?.n || !memo || JSON.stringify(Object.keys(suite.vus).sort()) !== JSON.stringify(Object.keys(memo.vus ?? {}).sort()) || suite.soir?.j !== memo.soir?.j || suite.essai !== memo.essai) ecrire(f, o);
    } catch { rates++; }
  }
  if (nouveaux || enleves) ecrire(F, liste); console.log(`COMPTES : ${passes} à jour, ${nouveaux} nouveau${nouveaux > 1 ? 'x' : ''}, ${enleves} fermé${pl(enleves)}, ${envoyes} notification${pl(envoyes)}, ${rates} raté${pl(rates)}, ${Math.round((Date.now() - debut) / 1000)} s`);
}
module.exports = { calculer, messages, unRobot };
if (isMainThread && require.main === module) principal().catch(e => { console.log('COMPTES : arrêt (' + String(e.message).slice(0, 40).replace(/[^\p{L}\d ':]/gu, '') + ')'); });
