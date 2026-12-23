// Test de l'œil : de vrais moments du passé, sans nom ni date. Le hasard, ce sont les mêmes choix mélangés entre les mêmes moments.
const Oeil = (B => {
  const STOP = 2, OBJECTIF = 4, FRAIS = 0.1, AVANT = 60, MAX = 7 * 288;
  // Entrée à l'ouverture de la bougie de 5 minutes e. Stop compté avant l'objectif. null si rien n'est touché en 7 jours.
  function issue(b, e, g) {
    const pe = b.O[e], s = pe * (1 - g * STOP / 100), o = pe * (1 + g * OBJECTIF / 100), N = Math.min(b.C.length, e + MAX);
    for (let x = e; x < N; x++) { if (g === 1 ? b.L[x] <= s : b.H[x] >= s) return { r: -STOP, x }; if (g === 1 ? b.H[x] >= o : b.L[x] <= o) return { r: OBJECTIF, x }; }
    return null;
  }
  // Un moment au hasard, juste après un RSI extrême (7 bougies), à plus d'un jour de tous ceux déjà vus.
  function tirer(b, q, vus, al) {
    for (let k = 0; k < 5000; k++) {
      const i = 300 + Math.floor(al() * (q.n - 1000)), e = (i + 1) * 3, t = b.t0 + e * 3e5; let ok = false; for (let j = 0; j <= 7; j++) if (q.rsi[i - j] < 30 || q.rsi[i - j] > 70) { ok = true; break; }
      if (!ok || vus.some(v => Math.abs(v - t) < 864e5)) continue; const a = issue(b, e, 1), v = issue(b, e, -1); if (a && v) return { i, e, t, a, v };
    }
    return null;
  }
  const total = l => l.reduce((s, t) => s + (t.g > 0 ? t.a : t.v) - FRAIS, 0);
  // Part des joueurs au hasard strictement battus. null si presque tout a été joué dans le même sens.
  function battus(l, joueurs = 4000) {
    const n = l.length, na = l.filter(t => t.g > 0).length; if (n < 10 || Math.min(na, n - na) < Math.max(2, n * .1)) return null;
    const al = B.hasardeur(n * 7919 + na), moi = total(l), g = l.map(t => t.g); let k = 0;
    for (let j = 0; j < joueurs; j++) { let s = 0; for (let i = n - 1; i >= 0; i--) { const z = Math.floor(al() * (i + 1)), x = g[i]; g[i] = g[z]; g[z] = x; s += (g[i] > 0 ? l[i].a : l[i].v) - FRAIS; } if (s < moi - 1e-9) k++; }
    return 100 * k / joueurs;
  }
  return { STOP, OBJECTIF, FRAIS, AVANT, issue, tirer, total, battus };
})(typeof Bilan !== 'undefined' ? Bilan : require('./essai-calculs.js'));
if (typeof module !== 'undefined') module.exports = Oeil;
