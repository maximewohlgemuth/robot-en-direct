// Nom et mot de passe : la partie commune à l'écran d'arrivée (entree.html) et à l'espace compte (compte.js). Le mot de passe ne quitte jamais l'appareil : il sert à calculer une clé.
const Connexion = (() => {
  const O = Coffre, B = Courrier, PASSAGE = 'compte-entree';
  const ouvrirK = async o => { const K = await O.ouvrirCle(o); K.adr = await B.adresse(o); return K; }, deriver = async (nom, mdp) => ouvrirK(await O.deriver(nom, mdp));
  const faible = (nom, mdp) => { const m = mdp.toLowerCase(), n = nom.trim().toLowerCase(), r = 10 - mdp.length; return n.length < 2 ? 'Choisis un nom de 2 lettres au moins.' : r > 0 ? `Encore ${r} caractère${r > 1 ? 's' : ''} pour le mot de passe.` : new Set(m).size < 5 || m.replace(n, '').length < 6 || /^(0?123456789|azertyuiop|qwertyuiop|motdepasse|password)/.test(m) ? 'Ce mot de passe se devine trop vite. Essaie trois ou quatre mots au hasard.' : ''; };
  // La fiche se cherche sur les relais et sur le site. La plus récente gagne.
  async function chercherFiche(L) { const [a, b] = await Promise.allSettled([B.lire({ authors: [L.adr.pub] }), fetch(`${O.R.ou}c-${L.adr.pub}.json?t=${Date.now()}`, { cache: 'no-store' }).then(r => r.status === 404 ? null : r.ok ? r.json() : Promise.reject(Error('site')))]); const l = [...(a.value ?? []).map(e => e.content), ...(b.value ? [b.value.c] : [])]; let v = null; for (const s of l) try { const o = await O.desceller(L, 'compte', s); if (o.n > (v?.n ?? 0)) v = o; } catch { } if (!v && a.status !== 'fulfilled') throw Error('relais'); return v && !v.fin ? v : null; }
  // L'écran d'arrivée confie la suite au poste, qui a le portefeuille : { code } pour se connecter, { nom, lk } pour créer.
  const confier = o => localStorage.setItem(PASSAGE, JSON.stringify(o)), confie = () => { try { return JSON.parse(localStorage.getItem(PASSAGE)); } catch { return null; } }, rendre = () => localStorage.removeItem(PASSAGE);
  return { ouvrirK, deriver, faible, chercherFiche, confier, confie, rendre };
})();
