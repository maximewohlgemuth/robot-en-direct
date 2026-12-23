// Prix et volumes des 64 marchés du poste. Tourne après le robot et ne touche à aucun de ses fichiers.
// Usage : node suivi/plus.js DOSSIER   complète talent/semaines (une semaine finie = un fichier), puis écrit DOSSIER/histoire, DOSSIER/volumes et DOSSIER/plus-base.js
const fs = require('fs'), path = require('path'), M = require('./marches.js'), B = require('./essai-calculs.js'), { bougie, U } = require('./essai-regles.js'), M5 = 3e5, SEM = 2016 * M5, LUNDI = Date.UTC(2024, 0, 1);
const LOCAL = path.join(__dirname, '..', 'hebergement', 'talent'), T = fs.existsSync(LOCAL) ? LOCAL : path.join(__dirname, '..', 'talent'), OU = process.argv[2]; if (!OU) { console.log('usage : node suivi/plus.js DOSSIER'); process.exit(1); }
const lire = f => JSON.parse(fs.readFileSync(path.join(T, f), 'utf8')), jour = t => new Date(t).toISOString().slice(0, 10), dodo = ms => new Promise(r => setTimeout(r, ms));
async function klines(c, t, max) { const l = []; while (t <= max) { let k; for (let e = 0; ; e++) try { const r = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${c.toUpperCase()}USDT&interval=5m&startTime=${t}&limit=1000`, { signal: AbortSignal.timeout(15000) }); if (!r.ok) throw Error('réponse ' + r.status); k = await r.json(); break; } catch (x) { if (e === 2) throw x; await dodo(1500); } k = k.filter(q => q[0] <= max); if (!k.length) break; l.push(...k); t = k[k.length - 1][0] + M5; } return l; }
const ecrire = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', t); fs.renameSync(f + '.tmp', f); };
(async () => {
  fs.mkdirSync(path.join(T, 'semaines'), { recursive: true }); const S = {}; for (const f of fs.readdirSync(path.join(T, 'semaines')).filter(f => f.endsWith('.json')).sort()) S[f.slice(0, 10)] = lire('semaines/' + f);
  const max = Math.floor((Date.now() - 20000) / M5) * M5 - M5, base = {}, touche = new Set(), file = [...M.TOUS], rate = [], garde = Math.floor((max - 10 * 864e5) / 864e5) * 864e5;
  const un = async () => { for (let c; c = file.shift();) {
    const V = lire(`volumes/${c}.json`), plus = M.PLUS.includes(c), P = plus ? lire(`plus/${c}.json`) : null; let v = V.v; const t0 = V.t * 1000; let fin = t0 + v.length / 2 * M5;
    for (let q; q = S[jour(fin)]?.[c]; fin += SEM) { v += q.v; P?.push({ t: q.t, p: q.p, d: q.d }); }
    // p : dernier prix connu, en unités. Les 12 du robot ne gardent ici que leurs volumes.
    const b = plus ? B.decoder(P) : null; let l = []; try { l = await klines(c, fin, max); } catch (e) { rate.push(c + ' ' + e.message); }
    const m = new Map(l.map(q => [q[0], q])), dernier = l.length ? l[l.length - 1][0] : fin - M5; let p = plus ? U(b.C[b.C.length - 1]) : 0, d = '', dv = '', deb = fin, p0 = p; const bouts = [];
    for (let t = fin; t <= dernier; t += M5) { const q = m.get(t), f = q ? U(+q[4]) : p; if (plus) d += bougie(p, q ? U(+q[2]) : p, q ? U(+q[3]) : p, f); dv += M.coderVol(q ? +q[5] : 0, c); p = f; if (t + M5 - deb === SEM) { const w = { t: deb / 1000, v: dv, ...(plus ? { p: p0, d } : {}) }; (S[jour(deb)] ??= {})[c] = w; touche.add(jour(deb)); v += dv; P?.push(w); deb = t + M5; p0 = p; d = dv = ''; } }
    if (P) ecrire(path.join(OU, 'histoire', c + '.js'), `(window.HIST ??= {}).${c} = ${JSON.stringify(P.map(({ t, p, d }) => ({ t, p, d })))};\n`); ecrire(path.join(OU, 'volumes', c + '.js'), `(window.VOL ??= {}).${c} = ${JSON.stringify({ t: V.t, v })};\n`);
    if (dernier + M5 < garde + 864e5) continue; // plus coté : le poste ne le montre pas
    const de = Math.max(garde, t0), i = Math.round((de - t0) / M5), o = { t: de / 1000, v: (v + dv).slice(2 * i) }; if (plus) { const z = d ? B.decoder([...P, { t: deb / 1000, p: p0, d }]) : B.decoder(P); o.p = U(z.O[i]); o.d = ''; for (let j = i; j < z.C.length; j++) o.d += bougie(U(z.O[j]), U(z.H[j]), U(z.L[j]), U(z.C[j])); } base[c] = o;
  } };
  await Promise.all([un(), un(), un(), un(), un(), un()]); for (const s of touche) ecrire(path.join(T, 'semaines', s + '.json'), JSON.stringify(S[s]));
  ecrire(path.join(OU, 'plus-base.js'), 'window.PLUS = ' + JSON.stringify(base) + ';\n'); console.log(`${Object.keys(base).length} marchés jusqu'au ${new Date(max).toISOString().slice(0, 16)} UTC, ${touche.size} semaine ajoutée${rate.length ? '. Sans réponse : ' + rate.join(', ') : ''}`);
})().catch(e => { console.log('ECHEC', e.message); process.exit(1); });
