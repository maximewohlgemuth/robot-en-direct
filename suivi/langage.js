// Langage d'automatisation : les bases du ProBuilder (IF, RSI[14](close), BUY, SET STOP...). Aucun ordre réel : tout est simulé sur des prix publics.
// analyser(texte) -> programme. simuler(programme, bougies5, options) -> trades. Décision à la clôture, exécution à l'ouverture suivante, stop avant objectif.
const Langage = (() => {
  const M5 = 3e5; class Erreur extends Error { constructor(m, ligne) { super(m); this.ligne = ligne; } }
  const PRIX = { open: 'O', high: 'H', low: 'L', close: 'C' }, CALC = { typicalprice: d => i => (d.H[i] + d.L[i] + d.C[i]) / 3, medianprice: d => i => (d.H[i] + d.L[i]) / 2, totalprice: d => i => (d.O[i] + d.H[i] + d.L[i] + d.C[i]) / 4, range: d => i => d.H[i] - d.L[i] };
  const ETAT = ['onmarket', 'longonmarket', 'shortonmarket', 'countofposition', 'tradeprice', 'positionprice', 'positionperf', 'strategyprofit'], HEURE = { barindex: 1, hour: 1, minute: 1, time: 1, dayofweek: 1, day: 1, month: 1, opentime: 1, openhour: 1, opendayofweek: 1 };
  const MATHS = { abs: Math.abs, sqrt: Math.sqrt, log: Math.log, exp: Math.exp, floor: Math.floor, ceil: Math.ceil, sgn: Math.sign, square: v => v * v, round: Math.round, max: Math.max, min: Math.min };
  // Fonctions à période : nombre de réglages, valeurs par défaut.
  const IND = { average: [20], exponentialaverage: [20], wilderaverage: [14], weightedaverage: [20], rsi: [14], macd: [12, 26, 9], macdline: [12, 26, 9], macdsignal: [12, 26, 9], diplus: [14], diminus: [14], di: [14], adx: [14], bollingerup: [20], bollingerdown: [20], std: [20], averagetruerange: [14], truerange: [], tr: [], highest: [20], lowest: [20], stochastic: [14, 3], stochasticd: [14, 3, 3], supertrend: [3, 10], momentum: [10], roc: [10], cci: [20], williams: [14], summation: [10] };
  const MOTS = new Set('if then elsif elseif else endif and or not xor crosses over under mod once defparam timeframe buy sell sellshort exitshort set stop target return for to do next while wend at market limit contract contracts share shares lot lots perpoint cash graph'.split(' '));

  function decouper(src) {
    const out = []; let i = 0, l = 1; const s = src.replace(/\r/g, '');
    while (i < s.length) {
      const c = s[i]; if (c === '\n') { l++; i++; continue; } if (/\s/.test(c)) { i++; continue; } if (s.startsWith('//', i)) { while (i < s.length && s[i] !== '\n') i++; continue; } if (s.startsWith('/*', i)) { const f = s.indexOf('*/', i); if (f < 0) throw new Erreur('Commentaire jamais refermé', l); l += s.slice(i, f).split('\n').length - 1; i = f + 2; continue; }
      let m; if ((m = /^\d*\.?\d+/.exec(s.slice(i, i + 30)))) { out.push({ t: 'n', v: +m[0], l }); i += m[0].length; continue; }
      if ((m = /^[\p{L}_][\p{L}\p{N}_]*/u.exec(s.slice(i, i + 80)))) { out.push({ t: 'i', v: m[0].toLowerCase(), b: m[0], l }); i += m[0].length; continue; }
      if ((m = /^(<=|>=|<>|[<>=+\-*\/()[\],%$])/.exec(s.slice(i, i + 2)))) { out.push({ t: 'o', v: m[0], l }); i += m[0].length; continue; }
      throw new Erreur(`Caractère inconnu : ${c}`, l);
    }
    out.push({ t: 'fin', v: 'la fin du code', l }); return out;
  }

  function analyser(src, valeurs = {}) {
    const J = decouper(src); let p = 0; const mot = k => J[p + (k || 0)].t === 'i' ? J[p + (k || 0)].v : null, op = v => J[p].t === 'o' && J[p].v === v, faute = (m, l) => { throw new Erreur(m, l ?? J[p].l); }, prend = v => (mot() === v || op(v)) && ++p, veut = v => prend(v) || faute(`Il manque « ${v.toUpperCase()} » avant « ${J[p].b ?? J[p].v} »`), constantes = {}, reglables = [];
    // Expressions
    const expr = () => ou(), ou = () => { let a = et(); for (;;) { const l = J[p].l; if (prend('or')) a = { k: 'b', o: 'or', a, b: et(), l }; else if (prend('xor')) a = { k: 'b', o: 'xor', a, b: et(), l }; else return a; } }, et = () => { let a = non(); while (mot() === 'and') { const l = J[p++].l; a = { k: 'b', o: 'and', a, b: non(), l }; } return a; }, non = () => mot() === 'not' ? { k: 'u', o: 'not', l: J[p++].l, a: non() } : comp();
    const comp = () => { let a = somme(); for (;;) { const l = J[p].l; if (prend('crosses')) { const s = prend('over') ? 'over' : prend('under') ? 'under' : faute('Après CROSSES, il faut OVER ou UNDER'); a = { k: 'x', s, a, b: somme(), l }; } else if (J[p].t === 'o' && ['<', '>', '<=', '>=', '=', '<>'].includes(J[p].v)) { const o = J[p++].v; a = { k: 'b', o, a, b: somme(), l }; } else return a; } };
    const somme = () => { let a = produit(); while (op('+') || op('-')) { const o = J[p++]; a = { k: 'b', o: o.v, a, b: produit(), l: o.l }; } return a; }, produit = () => { let a = signe(); while (op('*') || op('/') || mot() === 'mod') { const o = J[p++]; a = { k: 'b', o: o.v, a, b: signe(), l: o.l }; } return a; }, signe = () => op('-') ? { k: 'u', o: '-', l: J[p++].l, a: signe() } : op('+') ? (p++, signe()) : decale();
    const liste = f => { const r = []; if (op(f)) { p++; return r; } do r.push(expr()); while (prend(',')); veut(f); return r; };
    function decale() { let a = atome(); const nom = a.k === 'v' && a.b; while (op('[')) { const l = J[p++].l, d = liste(']'); if (d.length !== 1) faute('Un décalage prend un seul nombre, par exemple close[1]', l); a = { k: 'd', a, d: d[0], l }; } if (nom && op('(')) faute(`Je ne connais pas la fonction « ${nom} »`); return a; }
    function atome() {
      const j = J[p], l = j.l; if (j.t === 'n') { p++; return { k: 'n', v: j.v, l }; } if (prend('(')) { const e = expr(); veut(')'); return e; } if (j.t !== 'i') faute(`Je n’attendais pas « ${j.v} » ici`);
      const n = j.v; if (MOTS.has(n)) faute(`Je n’attendais pas « ${j.b} » ici`); p++;
      if (n === 'volume') faute('Le volume n’est pas disponible ici', l); if (PRIX[n] || CALC[n]) return { k: 'p', n, l }; if (ETAT.includes(n)) return { k: 'e', n, l }; if (HEURE[n]) return { k: 'h', n, l };
      if (MATHS[n]) { veut('('); const a = liste(')'); if (!a.length) faute(`${j.b} a besoin d’une valeur`, l); return { k: 'm', n, a, l }; }
      if (IND[n]) { let q = []; if (IND[n].length && prend('[')) q = liste(']'); let a = null; if (op('(')) { p++; const r = liste(')'); a = r[0] ?? null; } return { k: 'f', n, q, a, l }; }
      if (op('(')) faute(`Je ne connais pas la fonction « ${j.b} »`, l); return { k: 'v', n, b: j.b, l };
    }
    // Instructions
    const ordre = () => { const j = J[p++], o = { k: 'o', s: j.v, l: j.l, q: null, type: 'market', prix: null }; const unite = () => ['contract', 'contracts', 'share', 'shares', 'lot', 'lots', 'cash'].includes(mot()) || mot() === 'perpoint'; if (mot() !== 'at' && (J[p].t === 'n' || J[p].t === 'o' && J[p].v === '(' || (mot() && !MOTS.has(mot()) && !(J[p + 1].t === 'o' && J[p + 1].v === '=')))) { o.q = expr(); if (!unite()) faute('Après la quantité, écris CONTRACTS'); } if (unite()) { o.cash = mot() === 'cash'; p++; } if (prend('at') && !prend('market')) { o.prix = expr(); o.type = prend('limit') ? 'limit' : prend('stop') ? 'stop' : faute('Après le prix, écris LIMIT ou STOP'); } return o; };
    function bloc(...fins) { const r = []; while (!fins.includes(mot())) { if (J[p].t === 'fin') { if (fins.length) faute(`Il manque « ${fins[fins.length - 1].toUpperCase()} »`); return r; } const i = instruction(); if (i) r.push(i); } return r; }
    let ut = null;
    function instruction() {
      const j = J[p], l = j.l; if (j.t !== 'i') faute(`Je n’attendais pas « ${j.v} » ici`);
      switch (j.v) {
        case 'defparam': { p++; const n = J[p++]; veut('='); const v = J[p].t === 'o' && J[p].v === '-' ? (p++, -J[p++].v) : J[p++].v; if (n.v === 'cumulateorders' && v === 'true') faute('Une seule position à la fois : CumulateOrders doit rester à False', l); return null; }
        case 'timeframe': { p++; veut('('); if (prend('default')) ut = null; else { if (J[p].t !== 'n') faute('Écris par exemple TIMEFRAME(1 hour)'); const n = J[p++].v, u = mot(), f = { minute: 1, minutes: 1, hour: 60, hours: 60, day: 1440, days: 1440, daily: 1440 }[u]; if (!f) faute('Durée attendue : minutes, hours ou days'); p++; ut = n * f; } if (prend(',')) p++; veut(')'); return null; }
        case 'if': { p++; const br = []; let c = expr(); veut('then'); let b = bloc('elsif', 'elseif', 'else', 'endif'); br.push([c, b]); let sinon = null; for (;;) { if (prend('elsif') || prend('elseif')) { c = expr(); veut('then'); br.push([c, bloc('elsif', 'elseif', 'else', 'endif')]); } else if (prend('else')) { sinon = bloc('endif'); } else { veut('endif'); break; } } return { k: 'si', br, sinon, l, ut }; }
        case 'for': { p++; const v = J[p++]; veut('='); const a = expr(); veut('to'); const b = expr(); veut('do'); const c = bloc('next'); p++; return { k: 'pour', n: v.v, a, b, c, l, ut }; }
        case 'while': { p++; const c = expr(); veut('do'); const b = bloc('wend'); p++; return { k: 'tant', c, b, l, ut }; }
        case 'once': { p++; const v = J[p++]; veut('='); return { k: 'a', n: v.v, b: v.b, e: expr(), once: true, l, ut }; }
        case 'buy': case 'sell': case 'sellshort': case 'exitshort': return { ...ordre(), ut };
        case 'set': { p++; const quoi = prend('stop') ? 'stop' : prend('target') ? 'target' : faute('Après SET, il faut STOP ou TARGET'); let u = prend('%') ? '%' : prend('$') ? '$' : '', m = mot(); if (u === '$') faute('Utilise %LOSS et %PROFIT', l); if (m && /^p(loss|profit|trailing)$/.test(m)) { u = 'p'; m = m.slice(1); } if (!['loss', 'profit', 'trailing', 'price'].includes(m) || (quoi === 'stop') === (m === 'profit') && m !== 'price' && m !== 'loss' || quoi === 'target' && m !== 'profit' && m !== 'price') faute('Écris par exemple SET STOP %LOSS 2 ou SET TARGET %PROFIT 4', l); p++; return { k: 's', quoi, u: u || 'p', m, e: expr(), l, ut }; }
        case 'return': { p++; const e = [expr()]; while (prend(',')) e.push(expr()); return { k: 'r', e, l, ut }; }
        case 'graph': { p++; expr(); return null; }
      }
      if (MOTS.has(j.v)) faute(`« ${j.b} » n’est pas à sa place`); if (PRIX[j.v] || IND[j.v] || MATHS[j.v] || ETAT.includes(j.v)) faute(`« ${j.b} » est un mot réservé : choisis un autre nom de variable`); p++; if (!prend('=')) faute(`Je ne comprends pas « ${j.b} ». Pour une variable, écris ${j.b} = ...`, l); return { k: 'a', n: j.v, b: j.b, e: expr(), l, ut };
    }
    let prog = bloc(); if (!prog.length) throw new Erreur('Le code est vide', 1);

    // Repérer les variables fixes (réglages) et celles qu'on peut remplacer par leur formule.
    const nb = {}, compter = (l, haut) => { for (const s of l) { if (s.k === 'a' || s.k === 'pour') { (nb[s.n] ??= { n: 0, haut: true, ut: s.ut }).n++; if (!haut || s.once || s.k === 'pour') nb[s.n].haut = false; if (nb[s.n].ut !== s.ut) throw new Erreur(`« ${s.b ?? s.n} » est changée dans deux durées différentes`, s.l); } if (s.k === 'si') { for (const [, b] of s.br) compter(b, false); if (s.sinon) compter(s.sinon, false); } if (s.k === 'pour') compter(s.c, false); if (s.k === 'tant') compter(s.b, false); } }; compter(prog, true);
    const formule = {}, vues = new Set();
    const fixe = e => { switch (e.k) { case 'n': return e.v; case 'v': return constantes[e.n]; case 'u': { const a = fixe(e.a); return a === undefined ? a : e.o === '-' ? -a : a ? 0 : 1; } case 'b': { const a = fixe(e.a), b = fixe(e.b); if (a === undefined || b === undefined) return undefined; return calc[e.o](a, b); } case 'm': { const a = e.a.map(fixe); return a.includes(undefined) ? undefined : MATHS[e.n](...a); } } };
    const pur = e => { switch (e.k) { case 'n': case 'p': return true; case 'v': case 'e': return false; case 'h': return e.n !== 'x'; case 'u': return pur(e.a); case 'b': case 'x': return pur(e.a) && pur(e.b); case 'd': return pur(e.a) && pur(e.d); case 'm': return e.a.every(pur); case 'f': return !e.a || pur(e.a); case 't': return true; } };
    const plier = (e, ut) => { // remplace constantes et formules, vérifie les périodes
      const f = fixe(e); if (f !== undefined) return { k: 'n', v: f, l: e.l };
      switch (e.k) {
        case 'v': if (!nb[e.n]) throw new Erreur(`Je ne connais pas « ${e.b} »`, e.l); vues.add(e.n); if (formule[e.n]) return nb[e.n].ut === ut ? formule[e.n] : { k: 't', ut: nb[e.n].ut, a: formule[e.n], l: e.l }; return { ...e, ut: nb[e.n].ut };
        case 'u': return { ...e, a: plier(e.a, ut) }; case 'b': case 'x': return { ...e, a: plier(e.a, ut), b: plier(e.b, ut) }; case 'd': return { ...e, a: plier(e.a, ut), d: plier(e.d, ut) }; case 'm': return { ...e, a: e.a.map(a => plier(a, ut)) };
        case 'f': { const def = IND[e.n], q = def.map((v, i) => { if (!e.q[i]) return v; const r = fixe(e.q[i]); if (r === undefined) throw new Erreur(`La période de ${e.n} doit être un nombre fixe`, e.l); return r; }); if (e.n === 'average' && e.q[1]) q.push(fixe(e.q[1])); if (q.some(v => !(v > 0) && !(e.n === 'average' && v === 0) || v > 5000)) throw new Erreur(`Période impossible pour ${e.n}`, e.l); return { ...e, q: e.n === 'supertrend' ? q : q.map(v => Math.round(v)), a: e.a ? plier(e.a, ut) : null }; }
        default: return e;
      } };
    const passer = l => l.map(s => { switch (s.k) {
      case 'a': { const seul = nb[s.n].n === 1 && nb[s.n].haut; if (seul && s.n in valeurs) { constantes[s.n] = +valeurs[s.n]; reglables.push({ n: s.n, b: s.b, v: fixe(s.e), l: s.l }); return null; } const e = plier(s.e, s.ut); if (seul && e.k === 'n') { constantes[s.n] = e.v; reglables.push({ n: s.n, b: s.b, v: e.v, l: s.l }); return null; } if (seul && !vues.has(s.n) && pur(e)) { formule[s.n] = e; return null; } return { ...s, e }; }
      case 'si': return { ...s, br: s.br.map(([c, b]) => [plier(c, s.ut), passer(b)]), sinon: s.sinon && passer(s.sinon) }; case 'pour': vues.add(s.n); return { ...s, a: plier(s.a, s.ut), b: plier(s.b, s.ut), c: passer(s.c) }; case 'tant': return { ...s, c: plier(s.c, s.ut), b: passer(s.b) };
      case 'o': return { ...s, q: s.q && plier(s.q, s.ut), prix: s.prix && plier(s.prix, s.ut) }; case 's': return { ...s, e: plier(s.e, s.ut) }; case 'r': return { ...s, e: s.e.map(e => plier(e, s.ut)) }; } }).filter(Boolean);
    prog = passer(prog); const uts = new Set(), cherche = o => { if (!o || typeof o !== 'object') return; if (Array.isArray(o)) return o.forEach(cherche); if (typeof o.ut === 'number') uts.add(o.ut); for (const k in o) if (typeof o[k] === 'object') cherche(o[k]); }; cherche(prog); const ordres = JSON.stringify(prog).match(/"s":"(buy|sellshort)"/g);
    return { prog, vars: Object.keys(nb).filter(n => !(n in constantes) && !formule[n]).map(n => [n, nb[n].ut]), uts: [...uts], reglables, entre: !!ordres, retour: prog.find(s => s.k === 'r') || null };
  }
  const calc = { '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => a / b, mod: (a, b) => a % b, '<': (a, b) => a < b ? 1 : 0, '>': (a, b) => a > b ? 1 : 0, '<=': (a, b) => a <= b ? 1 : 0, '>=': (a, b) => a >= b ? 1 : 0, '=': (a, b) => a === b ? 1 : 0, '<>': (a, b) => a !== b ? 1 : 0, and: (a, b) => a && b ? 1 : 0, or: (a, b) => a || b ? 1 : 0, xor: (a, b) => !a !== !b ? 1 : 0 };

  // Bougies d'une durée donnée, closes seulement. Gardées en mémoire avec les prix.
  function regrouper(b, ut) {
    const g = b.groupes ??= new Map(); if (g.has(ut)) return g.get(ut); const n = ut / 5, N = Math.floor((b.clos ?? b.C.length) / n), O = new Float64Array(N), H = new Float64Array(N), L = new Float64Array(N), C = new Float64Array(N);
    for (let i = 0; i < N; i++) { let h = -Infinity, l = Infinity; for (let j = i * n, f = j + n; j < f; j++) { if (b.H[j] > h) h = b.H[j]; if (b.L[j] < l) l = b.L[j]; } O[i] = b.O[i * n]; C[i] = b.C[(i + 1) * n - 1]; H[i] = h; L[i] = l; }
    const r = { ut, N, O, H, L, C, t0: b.t0, noyaux: new Map() }; g.set(ut, r); return r;
  }
  // Un noyau calcule un indicateur bougie après bougie, chaque valeur à partir de la précédente.
  function noyau(d, nom, q, x, fige) {
    const N = d.N, z = () => new Float64Array(N), out = z().fill(NaN), n = q[0], v = j => { const a = j < 0 ? NaN : x(j); return a; }, chaud = m => Math.min(100, 5 * m); let pas, A, B, E, F, G; const ema = (T, k, j, val) => { T[j] = j ? T[j - 1] + (val - T[j - 1]) * k : val; return T[j]; }, nn = a => a === a ? a : 0;
    const tr = j => j ? Math.max(d.H[j], d.C[j - 1]) - Math.min(d.L[j], d.C[j - 1]) : d.H[j] - d.L[j], fen = (j, m, f, a) => { for (let k = j - m + 1; k <= j; k++) a = f(a, v(k)); return a; };
    const moy = m => { A = z(); B = z(); return j => { const a = v(j), o = j >= m ? v(j - m) : 0; A[j] = (j ? A[j - 1] : 0) + nn(a); if (j >= m) A[j] -= nn(o); B[j] = (j ? B[j - 1] : 0) + (a === a ? 0 : 1) - (o === o ? 0 : 1); return j >= m - 1 && !B[j] ? A[j] / m : NaN; }; };
    const ecart = (j, m, k) => { let s = 0; for (let i = j - m + 1; i <= j; i++) s += (v(i) - k) ** 2; return Math.sqrt(s / m); };
    const dmi = quoi => { A = z(); B = z(); E = z(); F = z(); return j => { if (!j) return NaN; const u = d.H[j] - d.H[j - 1], w = d.L[j - 1] - d.L[j]; A[j] = A[j - 1] + (tr(j) - A[j - 1]) / n; B[j] = B[j - 1] + ((u > w && u > 0 ? u : 0) - B[j - 1]) / n; E[j] = E[j - 1] + ((w > u && w > 0 ? w : 0) - E[j - 1]) / n; const s = B[j] + E[j]; F[j] = F[j - 1] + ((s ? 100 * Math.abs(B[j] - E[j]) / s : 0) - F[j - 1]) / n; if (j < chaud(n)) return NaN; const t = A[j] || 1; return quoi === 'adx' ? F[j] : quoi === '+' ? 100 * B[j] / t : quoi === '-' ? 100 * E[j] / t : 100 * (B[j] - E[j]) / t; }; };
    const macd = quoi => { A = z(); B = z(); E = z(); return j => { const a = nn(v(j)) || (j ? A[j - 1] : 0), l = ema(A, 2 / (q[0] + 1), j, a) - ema(B, 2 / (q[1] + 1), j, a), s = ema(E, 2 / (q[2] + 1), j, l); return j < q[1] ? NaN : quoi === 'l' ? l : quoi === 's' ? s : l - s; }; };
    const sto = () => { A = z(); return j => { const h = Math.max(...Array.from({ length: Math.min(n, j + 1) }, (_, k) => d.H[j - k])), l = Math.min(...Array.from({ length: Math.min(n, j + 1) }, (_, k) => d.L[j - k])); A[j] = h > l ? 100 * (d.C[j] - l) / (h - l) : 50; let s = 0; for (let k = 0; k < q[1]; k++) s += A[Math.max(0, j - k)]; return j >= n ? s / q[1] : NaN; }; };
    switch (nom) {
      case 'average': pas = q[1] === 1 ? noyauEma() : moy(n); break; case 'exponentialaverage': pas = noyauEma(); break; case 'wilderaverage': A = z(); pas = j => { const a = v(j); ema(A, 1 / n, j, a === a ? a : j ? A[j - 1] : 0); return j < n ? NaN : A[j]; }; break;
      case 'weightedaverage': pas = j => { if (j < n - 1) return NaN; let s = 0; for (let k = 0; k < n; k++) s += (n - k) * v(j - k); return s / (n * (n + 1) / 2); }; break;
      case 'rsi': A = z(); B = z(); pas = j => { if (!j) return NaN; const c = nn(v(j) - v(j - 1)); A[j] = A[j - 1] + (Math.max(c, 0) - A[j - 1]) / n; B[j] = B[j - 1] + (Math.max(-c, 0) - B[j - 1]) / n; return j < chaud(n) ? NaN : A[j] + B[j] ? 100 * A[j] / (A[j] + B[j]) : 50; }; break;
      case 'macdline': pas = macd('l'); break; case 'macdsignal': pas = macd('s'); break; case 'macd': pas = macd('h'); break; case 'diplus': pas = dmi('+'); break; case 'diminus': pas = dmi('-'); break; case 'di': pas = dmi(''); break; case 'adx': pas = dmi('adx'); break;
      case 'bollingerup': case 'bollingerdown': { const m = moy(n), s = nom === 'bollingerup' ? 2 : -2; pas = j => { const k = m(j); return k === k ? k + s * ecart(j, n, k) : NaN; }; break; } case 'std': { const m = moy(n); pas = j => { const k = m(j); return k === k ? ecart(j, n, k) : NaN; }; break; }
      case 'truerange': case 'tr': pas = tr; break; case 'averagetruerange': G = z(); pas = j => { G[j] = j ? G[j - 1] + (tr(j) - G[j - 1]) / n : tr(j); return j < n ? NaN : G[j]; }; break;
      case 'highest': pas = j => j < n - 1 ? NaN : fen(j, n, (a, b) => b > a || a !== a ? b : a, -Infinity); break; case 'lowest': pas = j => j < n - 1 ? NaN : fen(j, n, (a, b) => b < a || a !== a ? b : a, Infinity); break; case 'summation': pas = j => j < n - 1 ? NaN : fen(j, n, (a, b) => a + b, 0); break;
      case 'stochastic': pas = sto(); break; case 'stochasticd': { const s = sto(); E = z(); pas = j => { E[j] = s(j); let t = 0; for (let k = 0; k < q[2]; k++) t += j - k < 0 ? NaN : E[j - k]; return t / q[2]; }; break; }
      case 'supertrend': { const m = q[0], k = Math.round(q[1]); G = z(); A = z(); B = z(); E = z(); pas = j => { G[j] = j ? G[j - 1] + (tr(j) - G[j - 1]) / k : tr(j); const c = (d.H[j] + d.L[j]) / 2, h = c + m * G[j], b = c - m * G[j]; if (!j) { A[0] = h; B[0] = b; E[0] = 1; return NaN; } A[j] = h < A[j - 1] || d.C[j - 1] > A[j - 1] ? h : A[j - 1]; B[j] = b > B[j - 1] || d.C[j - 1] < B[j - 1] ? b : B[j - 1]; E[j] = d.C[j] > A[j - 1] ? 1 : d.C[j] < B[j - 1] ? -1 : E[j - 1]; return j < k ? NaN : E[j] > 0 ? B[j] : A[j]; }; break; }
      case 'momentum': pas = j => v(j) - v(j - n); break; case 'roc': pas = j => 100 * (v(j) / v(j - n) - 1); break; case 'cci': { const t = j => (d.H[j] + d.L[j] + d.C[j]) / 3; pas = j => { if (j < n - 1) return NaN; let s = 0, e = 0; for (let k = 0; k < n; k++) s += t(j - k); s /= n; for (let k = 0; k < n; k++) e += Math.abs(t(j - k) - s); return e ? (t(j) - s) / (.015 * e / n) : 0; }; break; }
      case 'williams': pas = j => { if (j < n - 1) return NaN; let h = -Infinity, l = Infinity; for (let k = 0; k < n; k++) { h = Math.max(h, d.H[j - k]); l = Math.min(l, d.L[j - k]); } return h > l ? -100 * (h - d.C[j]) / (h - l) : -50; }; break;
    }
    function noyauEma() { A = z(); return j => { const a = v(j); ema(A, 2 / (n + 1), j, a === a ? a : j ? A[j - 1] : 0); return j < n - 1 ? NaN : A[j]; }; }
    let der = -1; return i => { if (i < 0) return NaN; if (i < der || i === der && fige) return out[i]; if (i === der) return out[i] = pas(i); while (der < i) { der++; out[der] = pas(der); } return out[i]; };
  }

  // Relie le programme à des prix : chaque expression devient une fonction du numéro de bougie.
  function lier(P, b, utBase) {
    const E = { pos: null, profit: 0 }, D = new Map(), don = ut => { const u = ut ?? utBase; if (u % 5 || u < utBase || u % utBase) throw new Erreur(`La durée ${u} min ne va pas avec des bougies de ${utBase} min : il faut un multiple`, 1); if (!D.has(u)) D.set(u, regrouper(b, u)); return D.get(u); }, V = {}; for (const [n, ut] of P.vars) V[n] = new Float64Array(don(ut).N);
    const cle = e => JSON.stringify(e, (k, v) => k === 'l' || k === 'b' && typeof v === 'string' ? undefined : v), libre = e => !/"k":"(v|e)"/.test(cle(e));
    const saut = (de, vers) => { const r = (de ?? utBase) / (vers ?? utBase); return r === 1 ? null : i => Math.floor((i + 1) * r) - 1; };
    function fn(e, ut) {
      const d = don(ut); switch (e.k) {
        case 'n': return () => e.v; case 'p': { if (CALC[e.n]) return CALC[e.n](d); const A = d[PRIX[e.n]]; return i => A[i]; }
        case 'v': { const A = V[e.n], s = saut(ut, e.ut); return s ? i => { const j = s(i); return j < 0 ? NaN : A[j]; } : i => i < 0 ? NaN : A[i]; } case 't': { const f = fn(e.a, e.ut), s = saut(ut, e.ut); return s ? i => { const j = s(i); return j < 0 ? NaN : f(j); } : f; }
        case 'e': return { onmarket: () => E.pos ? 1 : 0, longonmarket: () => E.pos?.g > 0 ? 1 : 0, shortonmarket: () => E.pos?.g < 0 ? 1 : 0, countofposition: () => E.pos ? E.pos.g * E.pos.q : 0, tradeprice: () => E.pos ? E.pos.pe : NaN, positionprice: () => E.pos ? E.pos.pe : 0, positionperf: () => E.pos ? E.pos.g * (d.C[E.i] / E.pos.pe - 1) : 0, strategyprofit: () => E.profit }[e.n];
        case 'h': { if (e.n === 'barindex') return i => i; const o = e.n.startsWith('open') ? 0 : 1, p = d.ut * 6e4, q = i => new Date(d.t0 + (i + o) * p); return { hour: i => q(i).getHours(), openhour: i => q(i).getHours(), minute: i => q(i).getMinutes(), time: i => { const t = q(i); return t.getHours() * 1e4 + t.getMinutes() * 100; }, opentime: i => { const t = q(i); return t.getHours() * 1e4 + t.getMinutes() * 100; }, dayofweek: i => q(i).getDay(), opendayofweek: i => q(i).getDay(), day: i => q(i).getDate(), month: i => q(i).getMonth() + 1 }[e.n]; }
        case 'u': { const a = fn(e.a, ut); return e.o === '-' ? i => -a(i) : i => a(i) ? 0 : 1; }
        case 'b': { const a = fn(e.a, ut), c = fn(e.b, ut); switch (e.o) { case 'and': return i => a(i) && c(i) ? 1 : 0; case 'or': return i => a(i) || c(i) ? 1 : 0; case '>': return i => a(i) > c(i) ? 1 : 0; case '<': return i => a(i) < c(i) ? 1 : 0; case '+': return i => a(i) + c(i); case '-': return i => a(i) - c(i); case '*': return i => a(i) * c(i); } const f = calc[e.o]; return i => f(a(i), c(i)); }
        case 'x': { const a = fn(e.a, ut), c = fn(e.b, ut); return e.s === 'over' ? i => i > 0 && a(i) > c(i) && a(i - 1) <= c(i - 1) ? 1 : 0 : i => i > 0 && a(i) < c(i) && a(i - 1) >= c(i - 1) ? 1 : 0; }
        case 'd': { const a = fn(e.a, ut); if (e.d.k === 'n') { const k = Math.max(0, Math.round(e.d.v)); return i => i < k ? NaN : a(i - k); } const q = fn(e.d, ut); return i => { const k = Math.max(0, Math.round(q(i))); return i < k ? NaN : a(i - k); }; }
        case 'm': { const a = e.a.map(z => fn(z, ut)), f = MATHS[e.n]; return a.length === 1 ? i => f(a[0](i)) : i => f(...a.map(z => z(i))); }
        case 'f': { const pur = !e.a || libre(e.a), k = pur && cle(e), M = d.noyaux; if (pur && M.has(k)) return M.get(k); const C = d.C, f = noyau(d, e.n, e.q, e.a ? fn(e.a, ut) : i => C[i], pur); if (pur) { if (M.size > 40) M.clear(); M.set(k, f); } return f; }
      }
    }
    const O = { liste: [], stop: null, cible: null };
    const suite = l => { const q = l.map(ins); return i => { for (let k = 0; k < q.length; k++) q[k](i); }; };
    function ins(s) {
      const ut = s.ut; switch (s.k) {
        case 'a': { const A = V[s.n], e = fn(s.e, ut); if (s.once) { let fait = false; return i => { if (!fait) { fait = true; A[i] = e(i); } }; } return i => { A[i] = e(i); }; }
        case 'si': { const br = s.br.map(([c, x]) => [fn(c, ut), suite(x)]), z = s.sinon && suite(s.sinon); return i => { for (const [c, x] of br) if (c(i)) return x(i); if (z) z(i); }; }
        case 'pour': { const A = V[s.n], a = fn(s.a, ut), z = fn(s.b, ut), c = suite(s.c); return i => { const f = z(i); let n = 0; for (A[i] = a(i); A[i] <= f; A[i]++) { if (++n > 2000) throw new Erreur('Boucle trop longue', s.l); c(i); } }; }
        case 'tant': { const c = fn(s.c, ut), x = suite(s.b); return i => { let n = 0; while (c(i)) { if (++n > 2000) throw new Erreur('Boucle sans fin', s.l); x(i); } }; }
        case 'o': { const q = s.q && fn(s.q, ut), p = s.prix && fn(s.prix, ut); return i => { O.liste.push({ s: s.s, type: s.type, q: q ? q(i) : null, cash: s.cash, prix: p ? p(i) : null }); }; }
        case 's': { const e = fn(s.e, ut); return i => { const v = e(i); O[s.quoi === 'stop' ? 'stop' : 'cible'] = v > 0 ? { u: s.u, m: s.m, v } : null; }; }
        default: return () => {};
      } }
    // Les blocs TIMEFRAME s'exécutent à chaque clôture de leur propre bougie.
    const seg = []; for (const s of P.prog) { const u = s.ut ?? utBase; if (seg.length && seg[seg.length - 1].u === u) seg[seg.length - 1].l.push(s); else seg.push({ u, l: [s] }); } const G = seg.map(({ u, l }) => ({ r: utBase / u, noms: P.vars.filter(([, v]) => (v ?? utBase) === u).map(([n]) => V[n]), f: suite(l), der: -1 })), faits = new Map();
    const tour = i => { O.liste.length = 0; E.i = i; for (const s of G) { const j = s.r === 1 ? i : Math.floor((i + 1) * s.r) - 1; if (s.r !== 1 && j <= s.der) continue; s.der = j; if (j < 0) continue; if (faits.get(s.r) !== j) { faits.set(s.r, j); if (j) for (const A of s.noms) A[j] = A[j - 1]; } s.f(j); } return O; };
    return { E, tour, base: don(null), valeur: e => fn(e, null), retours: () => P.retour ? P.retour.e.map(e => fn(e, P.retour.ut)) : [] };
  }

  // Rejoue le programme sur les prix. o : { ut, debut, fin, mise, levier, frais }.
  function simuler(P, b, o) {
    const { ut, mise = 416, levier = 1, frais = .1 } = o, L = lier(P, b, ut), n = ut / 5, N5 = b.C.length, Nb = L.base.N, E = L.E, debut = o.debut ?? 0, fin = o.fin ?? Infinity, trades = [], { O, H, L: B, C } = b; let att = [], stop = null, cible = null;
    const ouvrir = (g, pe, x, q) => { const eur = q ? (q.cash ? q.q : q.q * pe) : mise * levier; if (!(eur > 0)) return; E.pos = { g, pe, te: b.t0 + x * M5, eur, q: eur / pe, haut: pe }; niveaux(); }, fermer = (ps, x, raison, r) => { const p = E.pos; r ??= 100 * p.g * (ps / p.pe - 1); const net = r - frais, t = { g: p.g, te: p.te, ts: b.t0 + x * M5, pe: p.pe, ps, r, net, eur: p.eur * net / 100, mise: p.eur / levier, raison, ds: p.sl ? 100 * Math.abs(p.sl / p.pe - 1) : null, dt: p.tp ? 100 * Math.abs(p.tp / p.pe - 1) : null, su: p.trail ? (p.trail.u === '%' ? p.trail.v : 100 * p.trail.v / p.pe) : null }; trades.push(t); E.profit += t.eur; E.pos = null; };
    const niveaux = () => { const p = E.pos; if (!p) return; const d = (s, sens) => !s ? null : s.m === 'price' ? s.v : s.u === '%' ? p.pe * (1 + sens * p.g * s.v / 100) : p.pe + sens * p.g * s.v; p.trail = stop?.m === 'trailing' ? stop : null; p.sl = p.trail ? null : d(stop, -1); p.tp = d(cible, 1); p.rs = !p.trail && stop?.u === '%' && stop.m === 'loss' ? -stop.v : null; p.rt = cible?.u === '%' && cible.m === 'profit' ? cible.v : null; p.liq = levier > 1 ? p.pe * (1 - p.g / levier) : null; };
    const suivre = x => { const p = E.pos, g = p.g; let sl = p.sl, r = p.rs, quoi = 'stop'; if (p.trail) { sl = p.trail.u === '%' ? p.haut * (1 - g * p.trail.v / 100) : p.haut - g * p.trail.v; quoi = 'suiveur'; } if (p.liq !== null && (sl === null || g * (p.liq - sl) > 0)) { sl = p.liq; r = -100 / levier; quoi = 'liquidation'; } if (sl !== null && (g > 0 ? B[x] <= sl : H[x] >= sl)) return fermer(sl, x, quoi, r); if (p.tp !== null && (g > 0 ? H[x] >= p.tp : B[x] <= p.tp)) return fermer(p.tp, x, 'objectif', p.rt); p.haut = g > 0 ? Math.max(p.haut, H[x]) : Math.min(p.haut, B[x]); };
    const executer = (a, prix, x) => { const g = a.s === 'buy' || a.s === 'exitshort' ? 1 : -1, entre = a.s === 'buy' || a.s === 'sellshort'; if (E.pos && E.pos.g !== g) { fermer(prix, x, 'signal'); if (!entre) return; } else if (!entre || E.pos) return; ouvrir(g, prix, x, a.q ? a : null); };
    const bougie = (x, premiere) => { if (premiere) for (const a of att) if (a.type === 'market') executer(a, O[x], x); for (const a of att) { if (a.type === 'market' || a.fait) continue; const g = a.s === 'buy' || a.s === 'exitshort' ? 1 : -1, bas = (a.type === 'limit') === (g > 0), touche = bas ? B[x] <= a.prix : H[x] >= a.prix; if (touche) { a.fait = true; const p = bas ? Math.min(O[x], a.prix) : Math.max(O[x], a.prix); executer(a, premiere || p === a.prix ? p : a.prix, x); } } if (E.pos) suivre(x); };
    const i0 = 0; for (let i = i0; i < Nb; i++) { const x0 = i * n; if (E.pos || att.length) for (let x = x0; x < x0 + n; x++) if (E.pos || att.length) bougie(x, x === x0); const t = b.t0 + (i + 1) * ut * 6e4, r = L.tour(i); stop = r.stop; cible = r.cible; niveaux(); att = t >= debut && t < fin ? r.liste.map(a => ({ ...a })) : t >= fin ? r.liste.filter(a => a.s === 'sell' || a.s === 'exitshort').map(a => ({ ...a })) : []; if (t >= fin && !E.pos) break; }
    if (Nb * n < N5 && b.t0 + Nb * ut * 6e4 < fin + ut * 6e4) for (let x = Nb * n; x < N5; x++) bougie(x, x === Nb * n);
    const p = E.pos; return { trades, ouvert: p ? { g: p.g, te: p.te, pe: p.pe, eur: p.eur, mise: p.eur / levier, sl: p.trail ? p.haut * (1 - p.g * p.trail.v / 100) : p.sl, tp: p.tp, latent: 100 * p.g * (C[N5 - 1] / p.pe - 1) - frais } : null, attente: att.filter(a => !a.fait) };
  }
  // Valeur d'une expression sur les bougies closes (screener, courbes personnalisées).
  function evaluer(texte, b, ut, recul = 0) { const P = analyser('return ' + texte), L = lier(P, b, ut), f = L.retours(); return f.map(z => z(L.base.N - 1 - recul)); }
  return { Erreur, noyau, analyser, simuler, regrouper, lier, evaluer, IND };
})();
if (typeof module !== 'undefined') module.exports = Langage;
