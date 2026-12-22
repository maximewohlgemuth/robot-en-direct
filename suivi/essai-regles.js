// Règles du robot d'essai, figées le 22/12/2026. Partagées par essai.js (le matin) et par « Robot en direct.html ». Ne pas modifier.
const Essai = (B => {
  const M5 = 3e5, CRYPTOS = ['btc', 'eth', 'xrp', 'sol', 'bnb', 'doge', 'ada', 'link', 'avax', 'ltc', 'sui', 'trx'];
  const REGLES = { debut: '2026-12-22T21:00:00Z', bougies: 15, stop: 2, objectif: 4, frais: 0.1, capital: 5000, mise: 416, levier: 1, positions: 'une par crypto, 12 au plus', ordre: CRYPTOS, entree: { rsi: true, rsiSeuil: 30, rsiMemoire: 7, dmi: true, adx: true, dmiPeriode: 14, mm: true, mmPeriode: 20, veto: true } };
  const pas = REGLES.bougies / 5, OPT = { ut: REGLES.bougies, ...REGLES.entree }, conditions = b => B.conditions(b, OPT);

  // Même encodage que les fichiers de prix de la page : pas de 0,01 %.
  const AL = []; for (let c = 35; c < 127; c++) if (c !== 92) AL.push(String.fromCharCode(c));
  const enc = v => v < 88 ? AL[v] : AL[90] + AL[Math.floor(v / 8100)] + AL[Math.floor(v / 90) % 90] + AL[v % 90], U = v => Math.round(Math.log(v) * 1e4);
  const bougie = (p, h, b, f) => { const e = f - p; return enc(e >= 0 ? 2 * e : -2 * e - 1) + enc(Math.max(0, h - Math.max(f, p))) + enc(Math.max(0, Math.min(f, p) - b)); };

  const sortie = (b, x, N, g, pe) => { const S = pe * (1 - g * REGLES.stop / 100), T = pe * (1 + g * REGLES.objectif / 100); for (; x < N; x++) { if (g === 1 ? b.L[x] <= S : b.H[x] >= S) return [x, -REGLES.stop]; if (g === 1 ? b.H[x] >= T : b.L[x] <= T) return [x, REGLES.objectif]; } return [N, 0]; };
  // Les 12 cryptos en même temps, une position au plus par crypto, chacune avec sa part fixe du capital.
  // Entrée à la bougie qui suit le signal, stop compté avant l'objectif. « tenus » : positions déjà ouvertes à la date « debut ».
  function jouer(prix, debut, fin = Infinity, tenus = [], chacune = false) {
    const t0 = prix.btc.t0, commun = Math.min(...CRYPTOS.map(c => prix[c].C.length), Number.isFinite(fin) ? Math.floor((fin - t0) / M5) : Infinity), trades = [], ouverts = [], i0 = Math.ceil((debut - t0) / M5);
    for (const c of CRYPTOS) {
      const b = prix[c], N = chacune ? b.C.length : commun; let libre = 0;
      const suivre = (g, pe, te, x0) => { const [x, r] = sortie(b, x0, N, g, pe); if (!r) { ouverts.push({ c, g, te, pe: +pe.toPrecision(8), cours: +b.C[N - 1].toPrecision(8), latent: 100 * g * (b.C[N - 1] / pe - 1) - REGLES.frais }); return false; } trades.push({ c, g, te, pe: +pe.toPrecision(8), ts: t0 + x * M5, ps: +(pe * (1 + g * r / 100)).toPrecision(8), r }); libre = x + 1; return true; };
      const z = tenus.find(q => q.c === c); if (z && !suivre(z.g, z.pe, z.te, i0)) continue;
      const cs = conditions(b);
      for (let i = Math.max(201, Math.ceil(i0 / pas) - 1); (i + 1) * pas < N; i++) {
        const e = (i + 1) * pas; if (e < libre) continue;
        const g = [1, -1].find(g => cs.every(([, a, v]) => (g === 1 ? a : v)(i)));
        if (g && !suivre(g, b.O[e], t0 + e * M5, e)) break;
      }
    }
    trades.sort((a, b) => a.ts - b.ts || CRYPTOS.indexOf(a.c) - CRYPTOS.indexOf(b.c)); // ordre de fermeture : le journal ne fait que s'allonger
    return { trades, ouverts, jusqua: t0 + commun * M5 };
  }
  return { REGLES, CRYPTOS, jouer, conditions, bougie, U, M5, pas };
})(typeof Bilan !== 'undefined' ? Bilan : require('./essai-calculs.js'));
if (typeof module !== 'undefined') module.exports = Essai;
