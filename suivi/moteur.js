// Le calcul du compte fictif, commun à la page et au serveur : ce qui se passe page fermée doit être exactement ce qui se passerait page ouverte.
const Moteur = (() => {
  const M5 = 3e5, FRAIS = .1;
  const niveaux = (o, pe) => ({ sl: o.slP ? pe * (1 - o.g * o.slP / 100) : null, tp: o.tpP ? pe * (1 + o.g * o.tpP / 100) : null, su: o.su && o.slP ? o.slP : 0, liq: o.lev > 1 ? pe * (1 - o.g / o.lev) : null });
  const position = (o, pe, t, id) => ({ id, c: o.c, g: o.g, mise: o.mise, lev: o.lev, pe, te: t, haut: pe, ...niveaux(o, pe) });
  // Ferme tout ou partie d'une position et range le résultat dans l'historique. null : la position n'existe plus.
  function solder(k, p, ps, t, raison, part = 1) { const i = k.pos.indexOf(p); if (i < 0) return null; const mise = p.mise * part; if (part >= 1) k.pos.splice(i, 1); else p.mise -= mise; const r = 100 * p.g * (ps / p.pe - 1), net = Math.max(r - FRAIS, -100 / p.lev), eur = mise * p.lev * net / 100; k.histo.push({ c: p.c, g: p.g, te: p.te, ts: t, pe: p.pe, ps, net, eur, mise, lev: p.lev, raison }); if (k.histo.length > 1000) { k.capital += k.histo[0].eur; k.histo.shift(); } return eur; }
  // Passe un intervalle de prix [bas, haut] sur les ordres et les positions. Stop d'abord.
  // d : début de l'intervalle. Une position ouverte ou modifiée après ce début n'est pas concernée.
  const des = p => p.sur ?? p.te ?? p.t;
  function passer(k, c, o, h, l, t, d, ouvrir, fermer) {
    for (const q of [...k.ordres]) if (q.c === c && des(q) <= d) { const bas = (q.type === 'limite') === (q.g > 0); if (bas ? l <= q.pe : h >= q.pe) { k.ordres.splice(k.ordres.indexOf(q), 1); ouvrir(q, bas ? Math.min(o, q.pe) : Math.max(o, q.pe), t); } }
    for (const p of [...k.pos]) if (p.c === c && des(p) <= d) { let s = p.sl, quoi = 'stop'; if (p.su) { const v = p.haut * (1 - p.g * p.su / 100); if (!s || p.g * (v - s) > 0) p.sl = s = v; quoi = 'suiveur'; } if (p.liq && (!s || p.g * (p.liq - s) > 0)) { s = p.liq; quoi = 'liquidation'; } if (s && (p.g > 0 ? l <= s : h >= s)) fermer(p, quoi === 'liquidation' ? s : p.g > 0 ? Math.min(o, s) : Math.max(o, s), t, quoi); else if (p.tp && (p.g > 0 ? h >= p.tp : l <= p.tp)) fermer(p, p.tp, t, 'objectif'); else { p.haut = p.g > 0 ? Math.max(p.haut, h) : Math.min(p.haut, l); } }
  }
  // Budget d'un robot au moment d'une entrée : ajouter ou retirer de l'argent ne change que les entrées suivantes.
  const facteur = (r, t) => { if (!r.paliers) return 1; let v = r.paliers[0][1]; for (const [q, b] of r.paliers) if (q <= t) v = b; return v / r.paliers[0][1]; };
  // Position prise en plusieurs fois : chaque entrée garde le budget de son moment.
  const echO = (c, o, r) => { const j = o.jambes.map(l => ({ ...l, eur: l.eur * facteur(r, l.te) })), eur = j.reduce((a, l) => a + l.eur, 0); return { c, ...o, jambes: j, eur, mise: eur / r.levier, pe: eur / j.reduce((a, l) => a + l.eur / l.pe, 0) }; }, echT = (c, t, r) => { const f = facteur(r, t.te); return f === 1 ? { c, ...t } : { c, ...t, eur: t.eur * f, mise: t.mise * f }; };
  const options = r => ({ ut: r.ut, debut: r.depuis, fin: r.arret ?? Infinity, mise: r.mise, levier: r.levier, frais: r.frais, fixe: !r.quantites });
  const perteMax = (r, t = Infinity) => { let v = r.paliers?.[0][1] ?? r.budget, h = v; for (const [q, b] of r.paliers || []) if (q <= t) { v = b; h = Math.max(h, b); } return r.coupe?.p && t >= r.coupe.t ? Math.min(v, h * r.coupe.p / 100) : v; };
  const latent = (o, p, frais) => o.eur * (100 * o.g * (p / o.pe - 1) - frais) / 100;
  return { M5, FRAIS, niveaux, position, solder, des, passer, facteur, echO, echT, options, perteMax, latent };
})();
if (typeof module !== 'undefined') module.exports = Moteur;
