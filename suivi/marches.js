// Les marchés du poste. Les 12 premiers sont ceux du robot ; les autres servent au poste seulement.
const Marches = (() => {
  const L = { btc: 'Bitcoin', eth: 'Ethereum', xrp: 'XRP', sol: 'Solana', bnb: 'BNB', doge: 'Dogecoin', ada: 'Cardano', link: 'Chainlink', avax: 'Avalanche', ltc: 'Litecoin', sui: 'Sui', trx: 'Tron',
    uni: 'Uniswap', aave: 'Aave', near: 'Near', dot: 'Polkadot', bch: 'Bitcoin Cash', pepe: 'Pepe', shib: 'Shiba Inu', fil: 'Filecoin', tao: 'Bittensor', wld: 'Worldcoin', ena: 'Ethena', atom: 'Cosmos', fet: 'Fetch.ai', inj: 'Injective', hbar: 'Hedera', icp: 'Internet Computer', trump: 'Trump', chz: 'Chiliz', ondo: 'Ondo', algo: 'Algorand', arb: 'Arbitrum', xlm: 'Stellar', zro: 'LayerZero', apt: 'Aptos', strk: 'Starknet', render: 'Render', pol: 'Polygon', gala: 'Gala', tia: 'Celestia', op: 'Optimism', zec: 'Zcash', dash: 'Dash', hype: 'Hyperliquid', pump: 'Pump.fun', aster: 'Aster', ethfi: 'Ether.fi', qnt: 'Quant', wlfi: 'World Liberty' };
  const A = { nvdab: 'Nvidia', tslab: 'Tesla', aaplb: 'Apple', msftb: 'Microsoft', googlb: 'Google', amznb: 'Amazon', metab: 'Meta', mstrb: 'Strategy', coinb: 'Coinbase', crclb: 'Circle', qqqb: 'Nasdaq 100', spyb: 'S&P 500' }, X = { paxg: 'Or', eur: 'Euro' };
  const NOM = { ...L, ...A, ...X }, CRYPTOS = Object.keys(L), ACTIONS = Object.keys(A), AUTRES = Object.keys(X), TOUS = Object.keys(NOM), ROBOT = CRYPTOS.slice(0, 12), PLUS = TOUS.filter(c => !ROBOT.includes(c));
  // Volumes : deux caractères par bougie, sur une échelle logarithmique (précision 0,23 %), en dizaines de milliers pour les monnaies qui valent presque rien. 0 = aucun échange.
  let AL = ''; for (let c = 35; c < 127; c++) if (c !== 92) AL += String.fromCharCode(c); const PAS = .0045;
  const UNITE = { pepe: 1e4, shib: 1e4 }, coderVol = (q, c) => { const v = q / (UNITE[c] ?? 1), n = v > 0 ? Math.max(1, Math.min(8099, 1 + Math.round((Math.log(v) + 10) / PAS))) : 0; return AL[Math.floor(n / 90)] + AL[n % 90]; };
  const RANG = new Int16Array(128); [...AL].forEach((a, i) => { RANG[a.charCodeAt(0)] = i; }); const TABLE = new Float32Array(8100); for (let n = 1; n < 8100; n++) TABLE[n] = Math.exp((n - 1) * PAS - 10);
  const decoderVol = (s, c) => { const u = UNITE[c] ?? 1, N = s.length / 2, r = new Float32Array(N); for (let i = 0; i < N; i++) r[i] = u * TABLE[RANG[s.charCodeAt(2 * i)] * 90 + RANG[s.charCodeAt(2 * i + 1)]]; return r; };
  return { NOM, CRYPTOS, ACTIONS, AUTRES, TOUS, ROBOT, PLUS, coderVol, decoderVol };
})();
if (typeof module !== 'undefined') module.exports = Marches;
