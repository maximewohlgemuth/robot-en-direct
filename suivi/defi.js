// Moteur du défi : un joueur clique, le trade part au premier prix de la seconde suivante, puis suit le même stop, le même objectif et les mêmes frais que le robot.
// Un trade = { c: crypto, g: 1 achat / -1 vente, s: seconde du clic (UTC) }. Tout le reste se recalcule à partir des prix publics.
const Defi = (E => {
  const { REGLES, CRYPTOS, M5 } = E, STOP = REGLES.stop, OBJ = REGLES.objectif, ORIGINE = Date.UTC(2026, 11, 22) / 1000, MAX = 500;
  const coder = l => l.map(t => CRYPTOS.indexOf(t.c).toString(36) + (t.g > 0 ? 'a' : 'v') + (t.s - ORIGINE).toString(36)).join('.');
  function lire(texte, maintenant) {
    const l = []; for (const m of String(texte).slice(0, 9000).split('.').slice(0, MAX)) { const r = /^([0-9ab])([av])([0-9a-z]{1,8})$/.exec(m); if (!r) continue; const s = ORIGINE + parseInt(r[3], 36); if (s < ORIGINE || s * 1000 > maintenant) continue; l.push({ c: CRYPTOS[parseInt(r[1], 36)], g: r[2] === 'a' ? 1 : -1, s }); }
    return l.sort((a, b) => a.s - b.s);
  }
  const entree = t => (t.s + 1) * 1000, finBougie = t => Math.floor(entree(t) / M5) * M5 + M5; // la bougie de 5 min du départ se joue seconde par seconde
  const touche = (g, pe, h, l) => (g > 0 ? l <= pe * (1 - STOP / 100) : h >= pe * (1 + STOP / 100)) ? -STOP : (g > 0 ? h >= pe * (1 + OBJ / 100) : l <= pe * (1 - OBJ / 100)) ? OBJ : 0;
  // q : bougies d'une seconde de Binance à partir de l'entrée. Renvoie le prix d'entrée, et dit si le stop ou l'objectif a sauté avant la fin de la bougie.
  function amorcer(t, q) {
    const de = entree(t), fin = finBougie(t), l = q.filter(k => k[0] >= de && k[0] < fin); if (!l.length || l[0][0] !== de) return null;
    const pe = +l[0][1]; for (const k of l) { const r = touche(t.g, pe, +k[2], +k[3]); if (r) return { pe, r, ts: k[0], complet: true }; }
    return { pe, r: 0, ts: 0, complet: l[l.length - 1][0] >= fin - 1000 };
  }
  // Suite du trade sur les bougies de 5 minutes, stop compté avant l'objectif.
  function suivre(t, a, b) { if (a.r) return { r: a.r, ts: a.ts }; if (!a.complet) return null; for (let i = Math.round((finBougie(t) - b.t0) / M5); i < b.C.length; i++) { const r = i < 0 ? 0 : touche(t.g, a.pe, b.H[i], b.L[i]); if (r) return { r, ts: b.t0 + i * M5 }; } return null; }
  // Une seule position par crypto : un clic pendant qu'un trade de la même crypto est ouvert ne compte pas.
  function jouer(l, amorces, prix, cours) {
    const libre = {}, trades = [], ouverts = []; let attente = 0;
    for (const t of l) { if (entree(t) <= (libre[t.c] ?? 0)) continue; const a = amorces[cle(t)]; if (!a) { attente++; libre[t.c] = Infinity; ouverts.push({ ...t, te: entree(t), pe: null, latent: -REGLES.frais }); continue; }
      const f = suivre(t, a, prix[t.c]), o = { c: t.c, g: t.g, te: entree(t), pe: a.pe }; if (f) { trades.push({ ...o, ts: f.ts, r: f.r }); libre[t.c] = f.ts + (a.r ? 1000 : M5); } else { libre[t.c] = Infinity; ouverts.push({ ...o, latent: 100 * t.g * (cours(t.c) / a.pe - 1) - REGLES.frais }); } }
    trades.sort((a, b) => a.ts - b.ts); return { trades, ouverts, attente };
  }
  const cle = t => t.c + t.g + t.s;
  return { coder, lire, entree, finBougie, amorcer, suivre, jouer, cle, touche };
})(typeof Essai !== 'undefined' ? Essai : require('./essai-regles.js'));
if (typeof module !== 'undefined') module.exports = Defi;
