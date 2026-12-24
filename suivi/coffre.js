// Portefeuille en ligne : chiffrement. Même code dans la page et sur le serveur.
// Une clé de 32 octets, créée sur l'appareil, donne tout : l'identifiant public, l'adresse sur les relais (courrier.js) et le sujet des notifications.
// La clé part chiffrée pour le serveur seul (RSA). Tout le reste voyage et se range chiffré (AES-GCM).
const Coffre = (() => {
  const S = globalThis.crypto.subtle, T = new TextEncoder(), D = new TextDecoder(), OUVERT = 4e6;
  const R = { ou: 'suivi/comptes/', pub: 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAsOTM2P1wIdMN8F1wDjdWiyOp2sB_sriw5QMTTJbHM5VdZuOnzMiPh45L70QmNTrViJbl38qVF1xi4nM_4Vj6y_X-7Sc6wra42npUUf33te1Ly1nRwbFx1H_RO0hEU2C3LlvDxQZnCGg9CcCZFERWRnnjtkfHU70WdiDJYQIKd69Y3OzAw4FX28KNz-I2mXWockIPzFjZQF_m54qlzSdniFjrOQB2lLqELwT7vzUwqptOynOEV6jCDpva8jC-0eNzyjDKPrvM1f9PFCEX-I_jqmrnHt7MHuC-DUQdX7w19xVzPGfS5ISJ1Sgjvq1oQSX-PfLlmD4BCbm61CahyTJ_pQIDAQAB' };
  if (/^(localhost|127\.0\.0\.1)$/.test(globalThis.location?.hostname)) try { Object.assign(R, JSON.parse(localStorage.getItem('coffre-essai'))); } catch { } // essais sur l'ordinateur seulement
  const b64 = o => { let s = ''; for (let i = 0; i < o.length; i += 8192) s += String.fromCharCode(...o.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }, d64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const code = o => 'POSTE1.' + b64(o), decode = s => { const m = /POSTE1\.([\w-]{43})(?![\w-])/.exec(s); return m ? d64(m[1]) : null; };
  const empreinte = async (o, quoi) => { const q = T.encode(quoi), a = new Uint8Array(o.length + q.length); a.set(o); a.set(q, o.length); return b64(new Uint8Array(await S.digest('SHA-256', a))).replace(/[-_]/g, 'x'); };
  const ouvrirCle = async o => ({ o, code: code(o), id: (await empreinte(o, 'id')).slice(0, 20), notif: 'mes-robots-' + (await empreinte(o, 'notif')).slice(0, 14), k: await S.importKey('raw', o, 'AES-GCM', false, ['encrypt', 'decrypt']) });
  // Lecture bornée : un message trafiqué ne peut pas remplir la mémoire.
  const presser = async (o, f, max = Infinity) => { const l = [], r = new Blob([o]).stream().pipeThrough(f).getReader(); let n = 0; for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > max) { r.cancel().catch(() => {}); throw Error('trop gros'); } l.push(value); } const a = new Uint8Array(n); let i = 0; for (const x of l) { a.set(x, i); i += x.length; } return a; };
  const sceller = async (K, genre, v) => { const iv = globalThis.crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await S.encrypt({ name: 'AES-GCM', iv, additionalData: T.encode(K.id + genre) }, K.k, await presser(T.encode(JSON.stringify(v)), new CompressionStream('deflate-raw')))), a = new Uint8Array(12 + c.length); a.set(iv); a.set(c, 12); return b64(a); };
  const desceller = async (K, genre, s) => { const a = d64(s), c = new Uint8Array(await S.decrypt({ name: 'AES-GCM', iv: a.subarray(0, 12), additionalData: T.encode(K.id + genre) }, K.k, a.subarray(12))); return JSON.parse(D.decode(await presser(c, new DecompressionStream('deflate-raw'), OUVERT))); };
  // Clé du client, chiffrée pour le serveur seul.
  const RSA = { name: 'RSA-OAEP', hash: 'SHA-256' }, envelopper = async K => b64(new Uint8Array(await S.encrypt(RSA, await S.importKey('spki', d64(R.pub), RSA, false, ['encrypt']), K.o))), developper = async (s, prive) => { const o = new Uint8Array(await S.decrypt(RSA, prive, d64(s))); if (o.length !== 32) throw Error('clé'); return ouvrirCle(o); }, clePrivee = s => S.importKey('pkcs8', d64(s), RSA, false, ['decrypt']);
  // Un compte : le nom et le mot de passe donnent toujours la même clé, calculée sur l'appareil. Elle ouvre une fiche qui contient le code du portefeuille.
  // Le calcul est volontairement lent (un million de tours), pour décourager celui qui essaierait des mots de passe à la chaîne.
  const deriver = async (nom, mdp) => new Uint8Array(await S.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: T.encode('robot-en-direct/compte/' + nom.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ')), iterations: 1e6 }, await S.importKey('raw', T.encode(mdp.normalize('NFC')), 'PBKDF2', false, ['deriveBits']), 256));
  // Un message : la clé chiffrée pour le serveur, un point, le portefeuille chiffré.
  const plier = async (K, o) => `${K.env ??= await envelopper(K)}.${await sceller(K, 'etat', o)}`, lireMessage = s => { const m = /^([\w-]{342})\.([\w-]+)$/.exec(s); return m ? { k: m[1], s: m[2] } : null; };
  // Dernière version lisible et plus récente que `apres`. Les messages d'un inconnu ne passent pas le déchiffrement.
  const derniere = async (K, l, apres = 0) => { let v = null; for (const e of l) { const m = lireMessage(e.content); if (!m) continue; try { const o = await desceller(K, 'etat', m.s); if (Number.isSafeInteger(o.n) && o.n > (v?.o.n ?? apres)) v = { o, s: m.s }; } catch { } } return v; };
  return { R, b64, d64, deriver, code, decode, ouvrirCle, sceller, desceller, envelopper, developper, clePrivee, plier, lireMessage, derniere };
})();
if (typeof module !== 'undefined') module.exports = Coffre;
