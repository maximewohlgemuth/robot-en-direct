// Moteur du labo : rejoue n'importe quel réglage sur les 12 cryptos, puis le compare à des joueurs au hasard.
const Labo = (B => {
  const M5 = 3e5, ORDRE = ['btc', 'eth', 'xrp', 'sol', 'bnb', 'doge', 'ada', 'link', 'avax', 'ltc', 'sui', 'trx'];
  const BASE = { ut: 15, stop: 2, objectif: 4, frais: 0.1, levier: 1, sens: 0, rsi: true, rsiSeuil: 30, rsiMemoire: 7, dmi: true, adx: true, dmiPeriode: 14, mm: true, mmPeriode: 20, boll: false, veto: true };
  const souffler = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });

  // Mêmes règles d'exécution que le robot : une position par crypto, entrée à la bougie suivante, stop compté avant l'objectif.
  function uneCrypto(b, c, q, debut, fin) {
    const { t0, O, H, L } = b, pas = q.ut / 5, N = Math.min(b.C.length, Math.floor((fin - t0) / M5)), cs = B.conditions(b, q), A = cs.map(z => z[1]), V = cs.map(z => z[2]), m = cs.length, out = [], i0 = Math.max(201, Math.ceil((debut - t0) / M5 / pas) - 1), S = q.stop / 100, T = q.objectif / 100; let libre = 0;
    if (!m) return out;
    for (let i = i0; (i + 1) * pas < N; i++) {
      const e = (i + 1) * pas; if (e < libre) continue;
      let g = 0, k = 0; if (q.sens >= 0) { while (k < m && A[k](i)) k++; if (k === m) g = 1; } if (!g && q.sens <= 0) { k = 0; while (k < m && V[k](i)) k++; if (k === m) g = -1; } if (!g) continue;
      const pe = O[e], s = pe * (1 - g * S), o = pe * (1 + g * T); let x = e, r = 0;
      if (g === 1) for (; x < N; x++) { if (L[x] <= s) { r = -q.stop; break; } if (H[x] >= o) { r = q.objectif; break; } } else for (; x < N; x++) { if (H[x] >= s) { r = -q.stop; break; } if (L[x] <= o) { r = q.objectif; break; } }
      if (!r) break; out.push({ c, g, te: t0 + e * M5, ts: t0 + x * M5, r }); libre = x + 1;
    }
    return out;
  }
  async function jouer(prix, q, debut, fin, stop = () => false) {
    const l = []; for (const c of ORDRE) { l.push(...uneCrypto(prix[c], c, q, debut, fin)); await souffler(); if (stop()) return null; }
    return l.sort((a, b) => a.ts - b.ts || a.te - b.te);
  }
  // Capital partagé en 12 parts, multiplié par le levier, gains réinvestis.
  function capital(l, q, depart = 5000) {
    const ev = l.slice().sort((a, b) => a.te - b.te), M = new Map(); let k = depart, j = 0, haut = depart, dd = 0; const pts = [[0, depart]];
    for (const t of l) { for (; j < ev.length && ev[j].te <= t.ts; j++) M.set(ev[j], Math.max(0, k) / 12 * q.levier); k = Math.max(0, k + M.get(t) * (t.r - q.frais) / 100); pts.push([t.ts, k]); haut = Math.max(haut, k); dd = Math.max(dd, 100 * (1 - k / haut)); if (!k) break; }
    return { fin: k, dd, pts };
  }
  // Joueurs au hasard : exactement les mêmes trades (cryptos, sens, stop, objectif, rythme, paquets), mais tous décalés dans le temps, d'heure en heure.
  // Le décalage garde ensemble les trades simultanés : les cryptos bougent souvent ensemble, ce ne sont pas des preuves séparées.
  async function hasard(prix, l, q, debut, fin, stop = () => false) {
    const n = l.length; if (!n) return null; const t0 = prix.btc.t0, a = Math.ceil((debut - t0) / 36e5), z = Math.floor(Math.min(...ORDRE.map(c => prix[c].C.length * M5), fin - t0) / 36e5) - 1, K = z - a, P = {}, S = q.stop / 100, T = q.objectif / 100;
    for (const cle of new Set(l.map(t => t.c + (t.g > 0 ? '+' : '-')))) {
      const g = cle.endsWith('+') ? 1 : -1, b = prix[cle.slice(0, -1)], { O, H, L, C } = b, h = B.bougies(b, 60), r = P[cle] = new Float32Array(K);
      for (let k = 0; k < K; k++) { const i = a + k, pe = O[i * 12], s = pe * (1 - g * S), o = pe * (1 + g * T), f = Math.min(z, i + 720); let v = NaN;
        for (let j = i; j < f; j++) { if (g === 1 ? h.L[j] > s && h.H[j] < o : h.H[j] < s && h.L[j] > o) continue; for (let x = j * 12; x < j * 12 + 12; x++) { if (g === 1 ? L[x] <= s : H[x] >= s) { v = -q.stop; break; } if (g === 1 ? H[x] >= o : L[x] <= o) { v = q.objectif; break; } } if (v === v) break; }
        r[k] = v === v ? v : 100 * g * (C[f * 12 - 1] / pe - 1); }
      await souffler(); if (stop()) return null;
    }
    const moi = l.reduce((s, t) => s + t.r, 0) - 1e-3, tot = new Float64Array(K); let f = 0;
    for (const t of l) { const r = P[t.c + (t.g > 0 ? '+' : '-')], d = ((Math.round((t.te - t0) / 36e5) - a) % K + K) % K; for (let k = 0; k < K - d; k++) tot[k] += r[k + d]; for (let k = K - d; k < K; k++) tot[k] += r[k + d - K]; if (++f % 400 === 0) { await souffler(); if (stop()) return null; } }
    let mieux = 0, som = 0; for (const v of tot) { if (v >= moi) mieux++; som += v; }
    return { battus: 100 * (1 - (mieux + 1) / (K + 1)), joueurs: K, moyenne: som / K / n - q.frais };
  }
  const barre = essais => 100 * 0.95 ** (1 / Math.max(1, essais)); // plus on essaie de réglages, plus la barre monte
  return { BASE, ORDRE, M5, jouer, capital, hasard, barre, uneCrypto };
})(typeof Bilan !== 'undefined' ? Bilan : require('./essai-calculs.js'));
if (typeof module !== 'undefined') module.exports = Labo;
