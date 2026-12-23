// Valeurs des indicateurs, pour l'affichage. Mêmes formules que le robot (essai-calculs.js), qui reste seul à décider.
const Methode = (() => {
  const N = 14, MM = 20;
  // b : bougies de 5 minutes. min : durée voulue. La dernière bougie peut être en cours.
  function calculer(b, min) {
    const n = min / 5, T = Math.ceil(b.C.length / n), z = () => new Float64Array(T).fill(NaN), r = { t0: b.t0, pas: min * 6e4, n: T, O: z(), H: z(), L: z(), C: z(), rsi: z(), plus: z(), moins: z(), adx: z(), mm: z() };
    let g = 0, p = 0, tr = 0, dp = 0, dm = 0, adx = 0, s = 0;
    for (let i = 0; i < T; i++) {
      let h = -Infinity, l = Infinity; const f = Math.min(b.C.length, (i + 1) * n); for (let j = i * n; j < f; j++) { h = Math.max(h, b.H[j]); l = Math.min(l, b.L[j]); }
      r.O[i] = b.O[i * n]; r.H[i] = h; r.L[i] = l; const c = r.C[i] = b.C[f - 1];
      s += c; if (i >= MM) s -= r.C[i - MM]; if (i >= MM - 1) r.mm[i] = s / MM; if (!i) continue;
      const d = c - r.C[i - 1]; g += (Math.max(d, 0) - g) / N; p += (Math.max(-d, 0) - p) / N;
      const u = h - r.H[i - 1], w = r.L[i - 1] - l; tr += (Math.max(h, r.C[i - 1]) - Math.min(l, r.C[i - 1]) - tr) / N; dp += ((u > w && u > 0 ? u : 0) - dp) / N; dm += ((w > u && w > 0 ? w : 0) - dm) / N;
      adx += ((dp + dm ? 100 * Math.abs(dp - dm) / (dp + dm) : 0) - adx) / N;
      if (i >= 100) { r.rsi[i] = g + p ? 100 * g / (g + p) : 50; r.plus[i] = tr ? 100 * dp / tr : 0; r.moins[i] = tr ? 100 * dm / tr : 0; r.adx[i] = adx; }
    }
    return r;
  }
  // q : calculer(b, 15), h : calculer(b, 60). État des 5 conditions à la bougie de 15 minutes i.
  function lire(q, h, i) {
    const vu = f => { for (let k = 0; k <= 400 && i - k >= 0; k++) if (f(q.rsi[i - k])) return k; return Infinity; }, bas = vu(v => v < 30), haut = vu(v => v > 70), j = Math.floor((i + 1) / 4) - 1, r1 = j >= 0 ? h.rsi[j] : NaN;
    return { rsi: q.rsi[i], bas, haut, plus: q.plus[i], moins: q.moins[i], adx: q.adx[i], adxAvant: q.adx[i - 1], prix: q.C[i], mm: q.mm[i], rsi1h: r1,
      achat: [bas <= 7, q.plus[i] > q.moins[i], q.adx[i] > q.adx[i - 1], q.C[i] > q.mm[i], !(r1 > 70)], vente: [haut <= 7, q.plus[i] < q.moins[i], q.adx[i] > q.adx[i - 1], q.C[i] < q.mm[i], !(r1 < 30)] };
  }
  return { calculer, lire };
})();
if (typeof module !== 'undefined') module.exports = Methode;
