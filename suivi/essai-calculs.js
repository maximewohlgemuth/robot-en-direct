// Moteur de test : décode les prix, calcule les indicateurs, joue la méthode et des joueurs au hasard.
// Utilisé par la page (dans un worker) et par les contrôles en ligne de commande.
// Lecture des historiques et calcul du bilan. Aucun appel réseau : tout se fait dans la page.
const Bilan = (() => {
  const PAS = 5, JOUR = 1440;

  // Prix : unités logarithmiques de 0,01 %, trois valeurs par bougie (clôture, mèche haute, mèche basse).
  function decoder(mois) {
    const rang = new Int16Array(128).fill(-1);
    for (let c = 35, k = 0; c < 127; c++) if (c !== 92) rang[c] = k++;
    const O = [], H = [], L = [], C = [];
    let p = mois[0].p;
    for (const { d } of mois) {
      let i = 0;
      const lire = () => {
        const v = rang[d.charCodeAt(i++)];
        if (v < 90) return v;
        const r = rang[d.charCodeAt(i)] * 8100 + rang[d.charCodeAt(i + 1)] * 90 + rang[d.charCodeAt(i + 2)];
        i += 3;
        return r;
      };
      while (i < d.length) {
        const z = lire(), haut = lire(), bas = lire();
        const c = p + (z & 1 ? -(z + 1) / 2 : z / 2);
        O.push(Math.exp(p * 1e-4));
        C.push(Math.exp(c * 1e-4));
        H.push(Math.exp((Math.max(p, c) + haut) * 1e-4));
        L.push(Math.exp((Math.min(p, c) - bas) * 1e-4));
        p = c;
      }
    }
    return { t0: mois[0].t * 1000, O: Float64Array.from(O), H: Float64Array.from(H), L: Float64Array.from(L), C: Float64Array.from(C), cache: {} };
  }

  const memo = (b, cle, f) => (b.cache[cle] ??= f());

  function bougies(b, min) {
    if (min === PAS) return b;
    return memo(b, 'b' + min, () => {
      const n = min / PAS, N = Math.floor(b.C.length / n);
      const r = { O: new Float64Array(N), H: new Float64Array(N), L: new Float64Array(N), C: new Float64Array(N) };
      for (let i = 0; i < N; i++) {
        let h = -Infinity, l = Infinity;
        for (let j = i * n; j < (i + 1) * n; j++) { if (b.H[j] > h) h = b.H[j]; if (b.L[j] < l) l = b.L[j]; }
        r.O[i] = b.O[i * n]; r.C[i] = b.C[(i + 1) * n - 1]; r.H[i] = h; r.L[i] = l;
      }
      return r;
    });
  }

  function rsi(b, min, n) {
    return memo(b, `rsi${min}/${n}`, () => {
      const { C } = bougies(b, min), r = new Float64Array(C.length).fill(NaN);
      let g = 0, p = 0;
      for (let i = 1; i < C.length; i++) {
        const c = C[i] - C[i - 1];
        g += (Math.max(c, 0) - g) / n; p += (Math.max(-c, 0) - p) / n;
        if (i >= 100) r[i] = g + p ? 100 * g / (g + p) : 50;
      }
      return r;
    });
  }

  function dmi(b, min, n) {
    return memo(b, `dmi${min}/${n}`, () => {
      const { H, L, C } = bougies(b, min), N = C.length;
      const sens = new Int8Array(N), monte = new Uint8Array(N);
      let tr = 0, p = 0, m = 0, adx = 0;
      for (let i = 1; i < N; i++) {
        const u = H[i] - H[i - 1], w = L[i - 1] - L[i];
        tr += (Math.max(H[i], C[i - 1]) - Math.min(L[i], C[i - 1]) - tr) / n;
        p += ((u > w && u > 0 ? u : 0) - p) / n;
        m += ((w > u && w > 0 ? w : 0) - m) / n;
        const avant = adx;
        adx += ((p + m ? 100 * Math.abs(p - m) / (p + m) : 0) - adx) / n;
        if (i >= 100) sens[i] = p > m ? 1 : p < m ? -1 : 0;
        if (i >= 101) monte[i] = adx > avant ? 1 : 0;
      }
      return { sens, monte };
    });
  }

  function moyenne(b, min, n) {
    return memo(b, `mm${min}/${n}`, () => {
      const { C } = bougies(b, min), r = new Float64Array(C.length).fill(NaN);
      let s = 0;
      for (let i = 0; i < C.length; i++) { s += C[i]; if (i >= n) s -= C[i - n]; if (i >= n - 1) r[i] = s / n; }
      return r;
    });
  }

  // Liste des conditions actives : chacune dit si l'achat ou la vente est permis à la clôture de la bougie i.
  function conditions(b, r) {
    const T = r.ut, B = bougies(b, T), out = [];
    const sup = (min, i) => Math.floor((i + 1) * T / min) - 1; // dernière bougie supérieure déjà close
    if (r.rsi) {
      const R = rsi(b, T, 14), bas = r.rsiSeuil, haut = 100 - bas;
      const vuBas = new Int32Array(R.length), vuHaut = new Int32Array(R.length);
      let x = -1e9, y = -1e9;
      for (let i = 0; i < R.length; i++) { if (R[i] < bas) x = i; if (R[i] > haut) y = i; vuBas[i] = x; vuHaut[i] = y; }
      out.push([`RSI passé sous ${bas} (achat) ou au-dessus de ${haut} (vente)`, i => i - vuBas[i] <= r.rsiMemoire, i => i - vuHaut[i] <= r.rsiMemoire]);
      if (r.rsiRepart) out.push(['RSI qui repart dans l’autre sens', i => R[i] > R[i - 1], i => R[i] < R[i - 1]]);
    }
    if (r.dmi || r.adx) {
      const D = dmi(b, T, r.dmiPeriode);
      if (r.dmi) out.push(['DMI du bon côté', i => D.sens[i] === 1, i => D.sens[i] === -1]);
      if (r.adx) out.push(['ADX qui monte', i => D.monte[i] === 1, i => D.monte[i] === 1]);
    }
    if (r.mm) {
      const M = moyenne(b, T, r.mmPeriode);
      out.push([`Prix du bon côté de la moyenne ${r.mmPeriode}`, i => B.C[i] > M[i], i => B.C[i] < M[i]]);
    }
    if (r.boll) {
      const M = moyenne(b, T, 20), N = B.C.length, vb = new Int32Array(N), vh = new Int32Array(N);
      let s = 0, s2 = 0, x = -1e9, y = -1e9;
      for (let i = 0; i < N; i++) {
        s += B.C[i]; s2 += B.C[i] * B.C[i];
        if (i >= 20) { s -= B.C[i - 20]; s2 -= B.C[i - 20] * B.C[i - 20]; }
        if (i >= 19) {
          const e = 2 * Math.sqrt(Math.max(0, s2 / 20 - (s / 20) * (s / 20)));
          if (B.L[i] <= M[i] - e) x = i;
          if (B.H[i] >= M[i] + e) y = i;
        }
        vb[i] = x; vh[i] = y;
      }
      out.push(['Bande de Bollinger touchée dans les 7 bougies', i => i - vb[i] <= 7, i => i - vh[i] <= 7]);
    }
    if (r.cassure) {
      const n = r.cassurePeriode, ext = (A, i, f) => { let v = A[i - n]; for (let j = i - n + 1; j < i; j++) v = f(v, A[j]); return v; };
      out.push([`Cassure des ${n} dernières bougies`, i => i >= n && B.C[i] > ext(B.H, i, Math.max), i => i >= n && B.C[i] < ext(B.L, i, Math.min)]);
    }
    for (const [cle, min, nom] of [['tend1h', 60, 'Tendance 1 heure dans le même sens'], ['tendJour', JOUR, 'Tendance du jour dans le même sens']])
      if (r[cle]) { const D = dmi(b, min, 14); out.push([nom, i => D.sens[sup(min, i)] === 1, i => D.sens[sup(min, i)] === -1]); }
    if (r.veto) {
      const R = rsi(b, 60, 14);
      out.push(['Pas de RSI 1 heure à l’extrême opposé', i => !(R[sup(60, i)] > 70), i => !(R[sup(60, i)] < 30)]);
    }
    return out;
  }

  function hasardeur(graine) {
    let a = graine >>> 0;
    return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // ---------- Lecture d'un historique ----------
  const CRYPTOS = { btc: ['Bitcoin', /XBT|BTC|BITCOIN/], eth: ['Ethereum', /ETHEREUM|ETH(?!W|FI)/], xrp: ['XRP', /XRP|RIPPLE/], sol: ['Solana', /SOLANA|SOL(?!V)/], bnb: ['BNB', /BNB/], doge: ['Dogecoin', /DOGE(?:COIN)?|XDG/], ada: ['Cardano', /CARDANO|ADA/], link: ['Chainlink', /CHAINLINK|LINK/], avax: ['Avalanche', /AVALANCHE|AVAX/], ltc: ['Litecoin', /LITECOIN|LTC/], sui: ['Sui', /SUI/], trx: ['Tron', /TRON|TRX/] };
  // Donne la crypto et la devise d'une paire ; null si la crypto n'est pas couverte ou si le prix est dans une autre crypto.
  function paire(t) {
    const s = String(t ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    let c = null, i = 1e9, l = 0;
    for (const k in CRYPTOS) { const m = CRYPTOS[k][1].exec(s); if (m && m.index < i) { c = k; i = m.index; l = m[0].length; } }
    if (!c || i > 1) return null;
    const q = s.slice(i + l);
    if (/BTC|XBT|ETH|BNB/.test(q)) return null;
    return { c, d: /EUR/.test(q) ? '€' : /USD/.test(q) ? '$' : '' };
  }
  function nombre(t) {
    let s = String(t ?? '').replace(/[\s\u00a0\u202f'’€$]/g, '').replace(/[−–]/g, '-').match(/^[-+]?[\d.,]+(?:e[-+]?\d+)?/i)?.[0] ?? '';
    const v = s.lastIndexOf(','), p = s.lastIndexOf('.');
    if (v >= 0 && p >= 0) s = v > p ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    else if (v >= 0) s = (s.match(/,/g).length > 1) ? s.replace(/,/g, '') : s.replace(',', '.');
    return s === '' ? NaN : Number(s);
  }
  function instant(t, utc, us) {
    const s = String(t ?? '').trim(); let m, a;
    if (/^\d{13}$/.test(s)) return +s;
    if (/^\d{10}(\.\d+)?$/.test(s)) return Math.round(+s * 1000);
    if (/^\d{4}-\d\d-\d\dT.*(Z|[+-]\d\d:?\d\d)$/.test(s)) return Date.parse(s);
    const h = '(?:[ T,àa]+(\\d{1,2})[:h](\\d{2})(?::(\\d{2}))?(?:\\.\\d+)?\\s*(AM|PM)?)?';
    if (m = s.match(new RegExp('^(\\d{4})[-/.](\\d{1,2})[-/.](\\d{1,2})' + h, 'i'))) a = [+m[1], +m[2], +m[3]];
    else if (m = s.match(new RegExp('^(\\d{1,2})[-/.](\\d{1,2})[-/.](\\d{2,4})' + h, 'i'))) a = [+m[3] < 100 ? 2000 + +m[3] : +m[3], us ? +m[1] : +m[2], us ? +m[2] : +m[1]];
    if (!a || a[1] < 1 || a[1] > 12 || a[2] < 1 || a[2] > 31) return NaN;
    let H = m[4] == null ? 12 : +m[4]; if (m[7]) H = H % 12 + (/pm/i.test(m[7]) ? 12 : 0);
    const z = [a[0], a[1] - 1, a[2], H, +(m[5] || 0), +(m[6] || 0)];
    return utc ? Date.UTC(...z) : new Date(...z).getTime();
  }
  const sansHeure = t => !/^\d{10}/.test(String(t ?? '').trim()) && !/\d[:h]\d\d/i.test(String(t ?? ''));
  const sensDe = t => /ach|buy|long|bid/i.test(t ?? '') || /^b$/i.test(String(t).trim()) ? 1 : /ven|sell|short|ask/i.test(t ?? '') || /^s$/i.test(String(t).trim()) ? -1 : 0;
  function couper(l, d) {
    const r = []; let v = '', q = false;
    for (let i = 0; i < l.length; i++) { const c = l[i]; if (c === '"') { if (q && l[i + 1] === '"') { v += '"'; i++; } else q = !q; } else if (c === d && !q) { r.push(v.trim()); v = ''; } else v += c; }
    r.push(v.trim()); return r;
  }
  const plat = t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const COL = {
    entree: /^(entree|date (d )?(entree|ouverture)|heure (d )?(entree|ouverture)|ouverture|open(ed|ing)? ?(time|date|at)?|entry (time|date)|(time|date) (open(ed)?|entry))( utc.*| local.*)?$/,
    sortie: /^(sortie|date (de )?(sortie|cloture|fermeture)|heure (de )?(sortie|cloture|fermeture)|cloture|fermeture|clos(ed|ing|e)? ?(time|date|at)?|exit (time|date)|(time|date) (closed?|exit))( utc.*| local.*)?$/,
    pe: /^(prix (d )?(entree|ouverture)|cours (d )?(entree|ouverture)|(avg |average )?(entry|open(ing)?) price|entry|price open)( .*)?$/,
    ps: /^(prix (de )?(sortie|cloture|fermeture)|cours (de )?(sortie|cloture)|(avg |average )?(exit|clos(e|ed|ing)) price|exit|price close)( .*)?$/,
    crypto: /^(crypto|paire?|symbole?|market|marche|instrument|coin|asset|actif|valeur|titre|contract|ticker|product)$/,
    sens: /^(sens|side|type|direction|operation|position( side)?|achat vente|buy sell)$/,
    gain: /^(gain|resultat|p l|pnl|profit|net profit|realized (pnl|profit)|(closed|net|realised) pnl|gain perte|profit loss)( .*)?$/,
    mise: /^(mise|montant investi)( .*)?$/,
    date: /^(date|time|heure|horodatage|timestamp|date time|created at|trade time|executed at|date heure|time utc|date utc|date utc 0|utc time)$/,
    prix: /^(price|prix|cours|avg price|average price|fill price|trade price|exec price|prix moyen)$/,
    qte: /^(executed|qty|quantity|quantite|vol|volume|size|filled|filled qty|taille|base amount|nombre|exec qty)$/,
    statut: /^(status|statut|etat)$/,
  };
  function regrouper(ordres, decouvert) {
    const pos = {}, trades = []; let ignores = 0;
    ordres.sort((a, b) => a.t - b.t || a.i - b.i);
    const ouvrir = (o, q) => ({ g: Math.sign(q), q: Math.abs(q), qe: Math.abs(q), ce: Math.abs(q) * o.p, qs: 0, cs: 0, te: o.t, d: o.d });
    for (const o of ordres) {
      let q = o.g * o.q, z = pos[o.c];
      if (!z) { if (q < 0 && !decouvert) { ignores++; continue; } pos[o.c] = ouvrir(o, q); continue; }
      if (Math.sign(q) === z.g) { z.q += o.q; z.qe += o.q; z.ce += o.q * o.p; continue; }
      const f = Math.min(o.q, z.q); z.q -= f; z.qs += f; z.cs += f * o.p;
      if (z.q > 0.01 * z.qe) continue;
      const pe = z.ce / z.qe, ps = z.cs / z.qs;
      trades.push({ c: o.c, g: z.g, te: z.te, ts: o.t, pe, ps, gain: z.g * z.qs * (ps - pe), mise: z.ce, d: z.d });
      delete pos[o.c];
      const reste = o.q - f; if (reste > 0.01 * o.q) { if (o.g < 0 && !decouvert) ignores++; else pos[o.c] = ouvrir(o, o.g * reste); }
    }
    return { trades, ouverts: Object.keys(pos).length, ignores };
  }
  // opts : { utc, decouvert }. Lit un fichier d'ordres, un fichier de positions, ou des lignes au format de la page.
  function lire(texte, opts = {}) {
    const lignes = String(texte).replace(/^\ufeff/, '').split(/\r?\n/), res = { trades: [], rates: [], autres: {}, ouverts: 0, ignores: 0, mode: 'lignes', utc: !!opts.utc };
    let d = ';', k = null, tete = -1;
    for (let i = 0; i < Math.min(lignes.length, 25) && !k; i++) {
      if (!lignes[i].trim()) continue;
      for (const x of [';', '\t', ',']) {
        const m = {}, h = couper(lignes[i], x).map(plat);
        h.forEach((n, j) => { for (const c in COL) if (!(c in m) && COL[c].test(n)) { m[c] = j; break; } });
        if (!('qte' in m)) { const j = h.findIndex(n => /^(amount|montant)$/.test(n)); if (j >= 0) m.qte = j; }
        const ok = 'crypto' in m && 'sens' in m && (['entree', 'sortie', 'pe', 'ps'].every(c => c in m) ? 'positions' : ['date', 'prix', 'qte'].every(c => c in m) ? 'ordres' : 0);
        if (ok) { k = m; d = x; tete = i; res.mode = ok; if (/utc/i.test(couper(lignes[i], x)[m.date ?? m.entree])) res.utc = true; break; }
      }
    }
    k ??= { entree: 0, crypto: 1, sens: 2, pe: 3, sortie: 4, ps: 5, gain: 6, mise: 7 };
    if (tete < 0) { const l = lignes.find(x => x.trim()) || ''; d = l.includes(';') ? ';' : l.includes('\t') ? '\t' : ';'; }
    const corps = []; lignes.forEach((l, i) => { if (i > tete && l.trim() && !(tete < 0 && /^\s*entr[ée]e/i.test(l))) corps.push([i + 1, couper(l, d)]); });
    const col = k.date ?? k.entree, us = corps.some(([, v]) => { const m = String(v[col]).match(/^(\d{1,2})[/.-](\d{1,2})[/.-]\d{2,4}/); return m && +m[2] > 12; });
    const ordres = [], quand = t => instant(t, res.utc, us);
    corps.forEach(([no, v], i) => {
      if (k.statut != null && /cancel|annul|reject|expire|^open$|^new$/i.test(v[k.statut] || '')) return;
      const nom = v[k.crypto], P = paire(nom), g = sensDe(v[k.sens]);
      if (!P) { if (nom && g) res.autres[nom] = (res.autres[nom] || 0) + 1; else res.rates.push(no); return; }
      if (res.mode === 'ordres') {
        const o = { i, c: P.c, d: P.d, g, t: quand(v[k.date]), p: nombre(v[k.prix]), q: Math.abs(nombre(v[k.qte])) };
        o.g && o.t && o.p > 0 && o.q > 0 ? ordres.push(o) : res.rates.push(no);
      } else {
        const t = { c: P.c, d: P.d, g, te: quand(v[k.entree]), ts: quand(v[k.sortie]), pe: nombre(v[k.pe]), ps: nombre(v[k.ps]), gain: k.gain == null ? NaN : nombre(v[k.gain]), mise: k.mise == null ? NaN : nombre(v[k.mise]) };
        if (sansHeure(v[k.entree]) || sansHeure(v[k.sortie])) t.jour = true;
        t.g && t.te <= t.ts && t.pe > 0 && t.ps > 0 ? res.trades.push(t) : res.rates.push(no);
      }
    });
    if (res.mode === 'ordres') { if (ordres.length > 1 && ordres[0].t > ordres[ordres.length - 1].t) ordres.forEach(o => o.i = -o.i); Object.assign(res, regrouper(ordres, opts.decouvert !== false)); }
    const vus = new Set(); res.doublons = 0;
    if (res.mode !== 'ordres') res.trades = res.trades.filter(t => { const c = [t.c, t.g, t.te, t.ts, t.pe, t.ps, t.gain, t.mise].join(); if (vus.has(c)) { res.doublons++; return false; } vus.add(c); return true; });
    res.trades.sort((a, b) => a.te - b.te);
    return res;
  }

  // ---------- Bilan ----------
  const MS = PAS * 60000, mediane = l => { const s = [...l].sort((a, b) => a - b), n = s.length; return n ? (s[(n - 1) >> 1] + s[n >> 1]) / 2 : NaN; };
  const moyL = l => l.length ? l.reduce((s, v) => s + v, 0) / l.length : 0, somme = l => l.reduce((s, v) => s + v, 0);
  // Écart entre les prix donnés et le marché, après retrait d'une différence de devise constante (euro contre dollar).
  function situer(prix, trades) {
    const bons = []; let hors = 0;
    for (const t of trades) {
      const b = prix[t.c], e = b ? Math.floor((t.te - b.t0) / MS) : -1, x = b ? Math.floor((t.ts - b.t0) / MS) : -1;
      if (!b || e < 0 || x < e || x >= b.C.length) { hors++; continue; }
      bons.push({ ...t, e, x, k: t.pe / ((b.H[e] + b.L[e]) / 2) });
    }
    // Le taux euro/dollar bouge : on le lit sur les 9 trades voisins, pas une fois pour toutes.
    bons.sort((a, b) => a.e - b.e || a.x - b.x);
    const k = mediane(bons.map(t => t.k)), local = i => mediane(bons.slice(Math.max(0, i - 4), i + 5).map(u => u.k)); let ecarts = 0;
    const autre = Math.abs(k - 1) > 0.02 && k > 0.7 && k < 1.3 && (bons.length >= 5 || bons.some(t => t.d === '€')) && mediane(bons.map((t, i) => Math.abs(t.k / local(i) - 1))) < 0.01;
    const possible = (t, i, p) => { const b = prix[t.c], m = autre ? 0.006 : 0.002, l = t.jour ? 288 : 1; let h = 0, f = Infinity; for (let j = Math.max(0, i - l); j <= Math.min(b.C.length - 1, i + l); j++) { if (b.H[j] > h) h = b.H[j]; if (b.L[j] < f) f = b.L[j]; } return p / t.dv >= f * (1 - m) && p / t.dv <= h * (1 + m); };
    bons.forEach((t, i) => { t.dv = autre ? local(i) : 1; t.okE = possible(t, t.e, t.pe); t.okS = possible(t, t.x, t.ps); t.faux = !t.okE || !t.okS; ecarts += t.faux; });
    const devise = autre ? k : 1, flou = moyL(bons.map(t => Math.min(0.05, Math.abs(t.k / t.dv - 1))));
    return { bons, hors, ecarts, devise, flou };
  }
  // Ce qui se passe après la bougie i si on garde le stop et l'objectif calculés depuis le prix d'entrée (prix du marché).
  function suite(b, i, g, p, S, T) {
    const s = p * (1 - g * S / 100), o = p * (1 + g * T / 100);
    for (let j = i; j < b.C.length; j++) { if (g === 1 ? b.L[j] <= s : b.H[j] >= s) return -S; if (g === 1 ? b.H[j] >= o : b.L[j] <= o) return T; }
    return null;
  }
  function analyser(prix, trades, o) {
    const { bons, hors, ecarts, devise } = situer(prix, trades), n = bons.length;
    if (!n) return { n, hors, ecarts, devise };
    const S = o.stop, T = o.objectif, frais = o.frais;
    bons.sort((a, b) => a.e - b.e || a.x - b.x);
    for (const t of bons) { t.brut = 100 * t.g * (t.ps / t.pe - 1); t.net = t.brut - frais; }

    // Montants : mise donnée, sinon déduite du gain, sinon tout reste en %.
    let argent = bons.every(t => t.mise > 0);
    if (!argent && bons.every(t => Number.isFinite(t.gain))) {
      const m = bons.filter(t => Math.abs(t.brut) > 0.3 && t.gain / t.brut > 0).map(t => 100 * t.gain / t.brut);
      if (m.length >= n / 2) { argent = true; const M = mediane(m); for (const t of bons) t.mise = Math.abs(t.brut) > 0.3 && t.gain / t.brut > 0 ? 100 * t.gain / t.brut : M; }
    }
    const val = (t, pct = t.net) => argent ? pct / 100 * t.mise : pct;

    // Les trades ouverts en même temps bougent ensemble : on déplace chaque groupe d'un bloc.
    const groupes = []; let fin = -1;
    for (const t of bons) { if (t.e > fin) groupes.push({ s: t.e, l: [] }); const z = groupes[groupes.length - 1]; z.l.push(t); fin = Math.max(fin, t.x); z.f = fin; }
    const moy = moyL(bons.map(t => t.net));
    const g = bons.filter(t => t.net > 0), p = bons.filter(t => t.net <= 0), et = Math.sqrt(somme(bons.map(t => (t.net - moy) ** 2)) / Math.max(1, n - 1));

    // Constats
    const constats = [], bien = [], h = t => (t.x - t.e) * PAS / 60;
    const deb = bons.filter(t => t.brut < -(S + 0.3));
    if (deb.length) {
      // Coût net : on compte aussi les trades passés sous le stop puis remontés, que le stop aurait coupés.
      const touches = bons.filter(t => { const b = prix[t.c], q = t.pe / (t.faux ? t.k : t.dv) * (1 - t.g * S / 100); for (let j = t.e + 1; j <= t.x; j++) if (t.g === 1 ? b.L[j] <= q : b.H[j] >= q) return true; return t.brut < -S; });
      constats.push({ id: 'stop', n: deb.length, sur: p.length, sauves: touches.filter(t => t.brut > -S).length, cout: -somme(touches.map(t => val(t, t.brut + S))), pire: Math.min(...deb.map(t => t.brut)), sur100: true });
    }
    else if (p.length >= 5) bien.push({ id: 'stop', n: p.length });
    const coupes = bons.filter(t => t.brut > 0 && t.brut < T - 0.2).map(t => { const b = prix[t.c], pm = b.C[t.x] / (t.ps / t.pe); return [t, suite(b, t.x + 1, t.g, pm, S, T)]; }).filter(q => q[1] !== null);
    if (coupes.length >= 5) { const m = somme(coupes.map(([t, f]) => val(t, f - t.brut))), r = { id: 'gain', n: coupes.length, touche: coupes.filter(q => q[1] > 0).length, cout: m }; (m > 0 ? constats : bien).push(r); }
    // Sous-groupes : tirage au sort des étiquettes, corrigé du nombre de sous-groupes regardés.
    const sg = [], local = t => new Date(t.te), dernier = t => { let d = null; for (const u of bons) if (u.x <= t.e && u !== t && (!d || u.x > d.x)) d = u; return d; };
    const ajoute = (id, nom, f) => { const l = bons.filter(f); if (l.length >= 8 && n - l.length >= 8) sg.push({ id, nom, n: l.length, moy: moyL(l.map(t => t.net)), autre: moyL(bons.filter(t => !f(t)).map(t => t.net)), cout: -somme(l.map(t => val(t))) }); };
    const apresPerte = new Set(bons.filter(t => { const d = dernier(t); return d && d.net < 0 && (t.e - d.x) * PAS <= 120; }));
    ajoute('revanche', '', t => apresPerte.has(t));
    ajoute('sens', 'achat', t => t.g === 1); ajoute('sens', 'vente', t => t.g === -1);
    for (const c of new Set(bons.map(t => t.c))) ajoute('crypto', c, t => t.c === c);
    for (const q of [0, 6, 12, 18]) ajoute('heure', q, t => Math.floor(local(t).getHours() / 6) * 6 === q);
    ajoute('weekend', '', t => [0, 6].includes(local(t).getDay()));
    const nets = bons.map(t => t.net), al2 = hasardeur(11);
    for (const z of sg) {
      z.p = 1; if (z.moy >= z.autre || z.moy >= 0) continue;
      let pires = 0; const a = nets.slice();
      for (let k = 0; k < 2000; k++) { let s = 0; for (let i = 0; i < z.n; i++) { const j = i + Math.floor(al2() * (n - i)); [a[i], a[j]] = [a[j], a[i]]; s += a[i]; } if (s / z.n <= z.moy) pires++; }
      z.p = (pires + 1) / 2001; z.solide = z.p * sg.length < 0.05;
      constats.push(z);
    }
    if (argent && g.length >= 5 && p.length >= 5) { const mg = moyL(g.map(t => t.mise)), mp = moyL(p.map(t => t.mise)), M = moyL(bons.map(t => t.mise)); if (mp > 1.25 * mg) constats.push({ id: 'mise', rap: mp / mg, cout: somme(bons.map(t => t.net / 100 * M)) - somme(bons.map(t => val(t))) }); }
    const hg = mediane(g.map(h)), hp = mediane(p.map(h));
    constats.sort((a, b) => ((b.sur100 || b.solide || b.id === 'gain') - (a.sur100 || a.solide || a.id === 'gain')) || b.cout - a.cout);

    // Même entrées, stop et objectif respectés à la lettre.
    const rej = bons.map(t => { const b = prix[t.c]; return [t, suite(b, t.e + 1, t.g, t.pe / (t.faux ? t.k : t.dv), S, T)]; }).filter(q => q[1] !== null);
    const rejoue = rej.length ? { n: rej.length, moy: moyL(rej.map(q => q[1])) - frais, vrai: moyL(rej.map(q => q[0].net)), gagnants: 100 * rej.filter(q => q[1] > 0).length / rej.length, seuil: 100 * (S + frais) / (S + T), total: somme(rej.map(([t, f]) => val(t, f - frais))), totalVrai: somme(rej.map(q => val(q[0]))) } : null;

    // Règles d'entrée cochées
    let regles = null;
    if (o.regles && Object.values(o.regles).some(v => v === true)) {
      const suivi = {}, oui = [], non = [], r = { sens: 'deux', ut: 15, rsiSeuil: 30, rsiMemoire: 7, dmiPeriode: 14, mmPeriode: 20, ...o.regles }, cs = {};
      for (const t of bons) {
        const i = Math.floor(t.e / (r.ut / PAS)) - 1; if (i < 200) continue;
        let tout = true;
        for (const [nom, a, v] of (cs[t.c] ??= conditions(prix[t.c], r))) { const ok = !!(t.g === 1 ? a : v)(i), z = (suivi[nom] ??= { nom, ok: 0, n: 0 }); z.n++; if (ok) z.ok++; else tout = false; }
        (tout ? oui : non).push(t.net);
      }
      regles = { suivi: Object.values(suivi), oui: oui.length, non: non.length, moyOui: moyL(oui), moyNon: moyL(non) };
    }
    const tri = bons.map(t => val(t)).sort((a, b) => b - a), total = somme(tri); let c = 0;
    const cumul = bons.map(t => c += val(t));
    const par = f => { const z = {}; for (const t of bons) (z[f(t)] ??= []).push(t); return Object.entries(z).map(([nom, l]) => ({ nom, n: l.length, g: 100 * l.filter(t => t.net > 0).length / l.length, moy: moyL(l.map(t => t.net)), total: somme(l.map(t => val(t))) })).sort((a, b) => b.n - a.n); };
    return { n, hors, ecarts, devise, argent, signe: bons.find(t => t.d)?.d || '€', moy, et, bons, groupesL: groupes, gagnants: 100 * g.length / n, gainMoyen: moyL(g.map(t => t.net)), perteMoyenne: moyL(p.map(t => t.net)), total, top3: somme(tri.slice(0, 3)), pire: tri[n - 1], hg, hp,
      cumul, dates: bons.map(t => t.te), constats, bien, rejoue, regles, parCrypto: par(t => t.c), parSens: par(t => t.g), groupes: groupes.length,
      liste: bons.map(t => ({ c: t.c, g: t.g, te: t.te, ts: t.ts, net: t.net, val: val(t), faux: t.faux })) };
  }
  // Historique inventé, posé sur de vrais prix : coupe ses gains, laisse filer des pertes, se refait après une perte.
  function exemple(prix) {
    const al = hasardeur(23), cs = ['btc', 'xrp'], l = []; let i = Math.round((Date.UTC(2026, 6, 1, 7) - prix.btc.t0) / MS), perte = false;
    while (l.length < 64) {
      const c = cs[Math.floor(al() * 2)], b = prix[c], g = al() < 0.65 ? 1 : -1, large = al() < 0.3, S = large ? 4.6 : 2, T = al() < 0.6 ? 1.6 : 4;
      const f = suite(b, i + 1, g, b.O[i], S, T); if (f === null) break;
      let x = i + 1; while (g === 1 ? !(b.L[x] <= b.O[i] * (1 - S / 100) || b.H[x] >= b.O[i] * (1 + T / 100)) : !(b.H[x] >= b.O[i] * (1 + S / 100) || b.L[x] <= b.O[i] * (1 - T / 100))) x++;
      const rond = v => +v.toPrecision(5), mise = perte ? 3000 : 2000, pe = rond(b.O[i]), ps = rond(b.O[i] * (1 + g * f / 100));
      l.push({ c, g, te: b.t0 + i * MS, ts: b.t0 + x * MS, pe, ps, gain: Math.round(g * (ps / pe - 1) * mise * 100) / 100, mise });
      perte = f < 0; i = x + (perte && al() < 0.7 ? 6 + Math.floor(al() * 14) : 60 + Math.floor(al() * 420));
      const H = new Date(b.t0 + i * MS).getUTCHours(); if (H < 6) i += (6 - H) * 12; if (i > b.C.length - 3000) break;
    }
    return l;
  }
  return { decoder, lire, situer, analyser, exemple, CRYPTOS, hasardeur, conditions, bougies, PAS };
})();
if (typeof module !== 'undefined') module.exports = Bilan;
