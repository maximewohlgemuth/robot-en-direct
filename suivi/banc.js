// Banc de test : rejoue une automatisation sur plusieurs cryptos, puis la compare au hasard.
const Banc = (() => {
  const souffler = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });
  async function tester(P, prix, o, stop = () => false) { const l = [], leger = o.cryptos.length > 16; for (const c of o.cryptos) { const r = Langage.simuler(P, prix[c], o); if (leger) prix[c].groupes = null; for (const t of r.trades) if (t.ts < o.fin) l.push({ c, ...t }); await souffler(); if (stop()) return null; } return l.sort((a, b) => a.ts - b.ts || a.te - b.te); }
  function stats(l, capital = 5000) { let k = capital, haut = capital, dd = 0, g = 0, p = 0, ng = 0, s = 0; const pts = [[0, capital]]; for (const t of l) { k += t.eur; if (t.eur > 0) { g += t.eur; ng++; } else p -= t.eur; s += t.net; haut = Math.max(haut, k); dd = Math.max(dd, haut - k); pts.push([t.ts, k]); } const n = l.length; return { n, total: k - capital, gagnants: n ? 100 * ng / n : 0, moy: n ? s / n : 0, pf: p ? g / p : g ? Infinity : 0, dd, pts, duree: n ? l.reduce((a, t) => a + t.ts - t.te, 0) / n : 0 }; }
  // Le hasard : les mêmes trades (cryptos, sens, stops, objectifs, groupes), tous décalés ensemble à une autre date et rejoués bougie par bougie. Un marché coté en cours de route tourne sur sa propre période.
  async function hasard(prix, l, o, joueurs = 1000) {
    const n = l.length; if (n < 10) return null; const al = Bilan.hasardeur(n * 31 + 7), T = o.fin - o.debut, moi = l.reduce((a, t) => a + t.r, 0), M5 = 3e5, lev = o.levier || 1; let k = 0, fait = 0;
    const K = l.map(t => { const b = prix[t.c], s = Math.min(t.ds ?? Infinity, lev > 1 ? 100 / lev : Infinity); const de = Math.max(o.debut, b.t0); return { b, g: t.g, d: t.te - de, T: o.fin - de, i0: Math.round((de - b.t0) / M5), N: b.C.length, s, o: t.dt ?? Infinity, su: t.su ?? 0, max: t.raison === 'signal' ? Math.max(1, Math.round((t.ts - t.te) / M5)) : 8640 }; });
    for (let j = 0; j < joueurs; j++) {
      const dec = Math.floor(al() * T / M5) * M5; let m = 0;
      for (const { b, g, d, T, i0, N, s, o: ob, su, max } of K) { const { O, H, L, C } = b, i = i0 + Math.round(((d + dec) % T) / M5), pe = O[i], f = Math.min(N, i + max); let S = pe * (1 - g * s / 100), x = i, r = NaN, haut = pe; const B = pe * (1 + g * ob / 100);
        if (g > 0) for (; x < f; x++) { if (su) S = Math.max(S, haut * (1 - su / 100)); if (L[x] <= S) { r = 100 * (S / pe - 1); break; } if (H[x] >= B) { r = ob; break; } if (su && H[x] > haut) haut = H[x]; } else for (; x < f; x++) { if (su) S = Math.min(S, haut * (1 + su / 100)); if (H[x] >= S) { r = 100 * (1 - S / pe); break; } if (L[x] <= B) { r = ob; break; } if (su && L[x] < haut) haut = L[x]; }
        m += r === r ? r : 100 * g * (C[Math.min(N, f) - 1] / pe - 1); fait += x - i; }
      if (m < moi - 1e-9) k++; if (fait > 4e6) { fait = 0; await souffler(); if (o.stop?.()) return null; }
    }
    return 100 * k / joueurs;
  }
  return { tester, stats, hasard, souffler };
})();
if (typeof module !== 'undefined') module.exports = Banc;
