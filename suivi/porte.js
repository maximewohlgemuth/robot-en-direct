// Entrée du site : sans le mot de passe, chaque page renvoie vers entree.html. Seule l'empreinte est ici, jamais le mot de passe.
// Il tient les curieux à l'écart. Ce n'est pas un coffre-fort : rien de privé ne doit être mis sur ce site.
window.PORTE = { sel: 'e7e116653cb646704f9bff893c0cd782', tours: 600000, empreinte: 'e0c65225609e27ae5111065b6994292f3a06d477adb65d710b8facb094cc882b' };
(() => {
  const CLE = 'porte-v1', P = window.PORTE, page = location.pathname.split('/').pop();
  P.ouverte = () => { for (const b of ['localStorage', 'sessionStorage']) try { if (window[b].getItem(CLE) === P.empreinte) return true; } catch { } return false; };
  P.garder = () => { for (const b of ['localStorage', 'sessionStorage']) try { window[b].setItem(CLE, P.empreinte); return true; } catch { } return false; };
  // Même réglage que recherche/mot-de-passe.js. Majuscules et espaces autour ne comptent pas : un clavier de téléphone en ajoute.
  P.calculer = async mot => { const t = new TextEncoder(), k = await crypto.subtle.importKey('raw', t.encode(mot.normalize('NFC').trim().toLowerCase()), 'PBKDF2', false, ['deriveBits']); return [...new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: t.encode(P.sel), iterations: P.tours }, k, 256))].map(o => o.toString(16).padStart(2, '0')).join(''); };
  // On ne revient que vers une page du site, jamais vers une adresse glissée dans le lien.
  P.suite = () => { const m = /^#(terminal\.html)?(#.*)?$/.exec(location.hash); return m ? (m[1] || './') + (m[2] || '') : './'; };
  if (page === 'entree.html' || P.ouverte()) return;
  document.documentElement.style.display = 'none';
  location.replace('entree.html#' + (page === 'terminal.html' ? page : '') + location.hash);
})();
