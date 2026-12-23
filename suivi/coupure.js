// Coupure automatique : un robot s'arrête quand il a perdu trop d'argent. La valeur est vérifiée à la fin de chaque bougie de 5 minutes, donc le résultat est le même page ouverte ou fermée.
(function (g) {
  const M5 = 3e5;
  // Trades fermés et positions ouvertes, ramenés à la même forme. ts = null : encore ouvert.
  const morceaux = (q, frais, levier) => [...q.trades.map(t => ({ c: t.c, g: t.g, te: t.te, ts: t.ts, pe: t.pe, n: t.mise * levier, eur: t.eur })), ...q.ouverts.flatMap(o => (o.jambes ?? [o]).map(j => ({ c: o.c, g: o.g, te: j.te, ts: null, pe: j.pe, n: j.eur })))].map(m => ({ ...m, frais }));
  const latent = (m, p) => m.n * (100 * m.g * (p / m.pe - 1) - m.frais) / 100;
  // Gain à la fin de chaque bougie, de `de` à `a`. prix(c) rend { t0, C }.
  function chemin(L, prix, de, a) { const N = Math.max(0, Math.round((a - de) / M5)), v = new Float64Array(N); for (const m of L) { const b = prix(m.c), i0 = Math.max(0, Math.round((m.te - de) / M5)), i1 = m.ts === null ? N : Math.min(N, Math.max(0, Math.round((m.ts - de) / M5))), d = Math.round((de - b.t0) / M5), k = m.n * m.g / m.pe, z = -m.n * (m.g + m.frais / 100); for (let i = i0; i < i1; i++) v[i] += k * b.C[i + d] + z; if (m.ts !== null) for (let i = i1; i < N; i++) v[i] += m.eur; } return v; }
  // Première fin de bougie où la perte atteint le seuil, ou null. seuil(t) en euros.
  function chercher(L, prix, de, a, seuil) { const v = chemin(L, prix, de, a); for (let i = 0; i < v.length; i++) { const t = de + (i + 1) * M5; if (v[i] <= -seuil(t)) return { t, gain: v[i] }; } return null; }
  // Ce qui reste du robot si on ferme tout à l'instant t : trades finis avant, puis positions soldées. Une position fermée plus tard en deux fois n'en est encore qu'une.
  function arret(L, prix, t) { const x = [], vus = new Map(); for (const m of L) { if (m.te >= t) continue; if (m.ts !== null && m.ts < t) { x.push(m.eur); continue; } const e = latent(m, prix(m.c).C[Math.round((t - prix(m.c).t0) / M5) - 1]), k = m.c + m.te + '/' + m.pe; if (vus.has(k)) x[vus.get(k)] += e; else { vus.set(k, x.length); x.push(e); } } return { n: x.length, g: x.filter(e => e > 0).length, eur: x.reduce((a, e) => a + e, 0) }; }
  g.Coupure = { morceaux, chemin, chercher, arret };
  if (typeof module !== 'undefined') module.exports = g.Coupure;
})(typeof window !== 'undefined' ? window : globalThis);
