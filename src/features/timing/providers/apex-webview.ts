/**
 * Pont entre l'app et la page officielle d'Apex Timing ouverte dans une WebView.
 *
 * Règles :
 *  - le pilote se connecte lui-même sur la page d'Apex : rien n'est lu avant qu'il ait ouvert SON profil, et jamais un
 *    champ de formulaire (ni identifiant ni mot de passe) ;
 *  - la WebView ne peut aller que sur le portail d'Apex ;
 *  - la lecture (pages de résultats) ne démarre qu'après la confirmation du pilote ;
 *  - rien n'est conservé dans la WebView (mode privé) : fermer l'écran ferme la session Apex.
 */

export const APEX_HOST = 'www.apex-timing.com';
export const APEX_LOGIN_PATH = '/gokarts/login.php';
/** Garde-fou : 40 pages de 10 sessions. Au-delà, on s'arrête et le pilote est prévenu. */
export const APEX_MAX_PAGES = 40;

export const apexLoginUrl = (centerId: string) =>
  `https://${APEX_HOST}${APEX_LOGIN_PATH}?center=${encodeURIComponent(centerId)}&language=fr`;

/** Seul le portail membre d'Apex est autorisé dans la WebView (la page vierge du départ aussi). */
export function isAllowedApexUrl(url: string): boolean {
  if (url === 'about:blank') return true;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname === APEX_HOST && u.pathname.startsWith('/gokarts/');
  } catch {
    return false;
  }
}

/**
 * Lancé à chaque chargement de page. Ne fait rien, sauf sur la page de profil d'un membre connecté : il signale alors
 * l'identifiant du membre et son nom d'affichage (pour que le pilote vérifie que c'est bien lui).
 */
export const APEX_PROBE_SCRIPT = `(function () {
  try {
    if (!/\\/gokarts\\/member\\.php$/.test(location.pathname)) return;
    var cfg = window.member_config;
    var post = function (m) { window.ReactNativeWebView.postMessage(JSON.stringify(m)); };
    if (!cfg || cfg.own_profile !== true || !cfg.member_id) { post({ type: 'other_profile' }); return; }
    var nameEl = document.querySelector('.member_name');
    post({
      type: 'profile',
      memberId: String(cfg.member_id),
      centerId: String(window.center_id || ''),
      name: nameEl ? nameEl.textContent.trim().slice(0, 60) : ''
    });
  } catch (e) {}
})(); true;`;

/**
 * Une fois le pilote connecté, la page d'accueil de son espace propose « Statistiques pilote » : c'est ce lien qui ouvre
 * son profil. Ce script fait ce clic à sa place (le pilote vient de se connecter pour cela), une seule fois par page,
 * en attendant au plus 15 secondes que le menu s'affiche. Il ne lit aucun champ, ne touche ni à la page de connexion
 * ni à la page de profil, et ne clique que sur un élément dont le texte est exactement ce libellé : si Apex change le
 * libellé, rien ne se passe et le pilote clique lui-même (le texte d'aide le lui dit).
 */
export const APEX_OPEN_STATS_SCRIPT = `(function () {
  try {
    if (/\\/gokarts\\/(login|member)\\.php$/.test(location.pathname)) return;
    if (window.__krOpenStats) return;
    window.__krOpenStats = true;
    var norm = function (t) { return (t || '').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').replace(/\\s+/g, ' ').trim().toLowerCase(); };
    var label = /^statistiques? (du )?pilotes?$/;
    var started = Date.now();
    var timer = setInterval(function () {
      var nodes = document.querySelectorAll('a, button, li, div, span, p');
      var hit = null;
      for (var i = 0; i < nodes.length; i++) {
        if (label.test(norm(nodes[i].textContent))) hit = nodes[i];
      }
      if (hit) {
        clearInterval(timer);
        var target = hit.closest('a, button, [onclick], li') || hit;
        target.click();
      } else if (Date.now() - started > 15000) {
        clearInterval(timer);
      }
    }, 300);
  } catch (e) {}
})(); true;`;

/**
 * Lancé seulement après la confirmation du pilote. Lit le tableau « Mes résultats » page après page, comme le ferait
 * le pilote en cliquant sur « suivant », avec une pause entre deux pages.
 */
export const APEX_SCAN_SCRIPT = `(async function () {
  var post = function (m) { window.ReactNativeWebView.postMessage(JSON.stringify(m)); };
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var tableEl = function () { return document.querySelector('.my_results_table table.member_results'); };
  var waitFor = async function (cond, ms) {
    var start = Date.now();
    while (Date.now() - start < ms) { if (cond()) return true; await wait(200); }
    return false;
  };
  try {
    if (!(await waitFor(tableEl, 20000))) { post({ type: 'scan_error', reason: 'table_missing' }); return; }
    for (var i = 0; i < ${APEX_MAX_PAGES}; i++) {
      var table = tableEl();
      post({ type: 'page', html: document.querySelector('.my_results_table').outerHTML });
      var first = table.getAttribute('data-first_result');
      var last = Number(table.getAttribute('data-last_result'));
      var total = Number(table.getAttribute('data-result_number'));
      if (!(last < total)) break;
      var next = document.querySelector('.my_results_table .ranking_pagination button[data-page="next"]');
      if (!next) break;
      next.click();
      var changed = await waitFor(function () {
        var t = tableEl();
        return t && t.getAttribute('data-first_result') !== first;
      }, 20000);
      if (!changed) { post({ type: 'scan_error', reason: 'page_timeout' }); return; }
      await wait(500);
    }
    post({ type: 'done', lastRace: (window.member_config && window.member_config.last_race) || null });
  } catch (e) { post({ type: 'scan_error', reason: 'exception' }); }
})(); true;`;

export type ApexMessage =
  | { type: 'profile'; memberId: string; centerId: string; name: string }
  | { type: 'other_profile' }
  | { type: 'page'; html: string }
  | { type: 'done'; lastRace: unknown }
  | { type: 'scan_error'; reason: 'table_missing' | 'page_timeout' | 'exception' };

/** Valide un message venu de la page : tout ce qui n'a pas la forme attendue est ignoré. */
export function parseApexMessage(raw: string): ApexMessage | null {
  let m: Record<string, unknown>;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    m = parsed as Record<string, unknown>;
  } catch {
    return null;
  }
  switch (m.type) {
    case 'profile':
      if (typeof m.memberId !== 'string' || !/^\d{1,20}$/.test(m.memberId)) return null;
      if (typeof m.centerId !== 'string' || !/^\d{1,20}$/.test(m.centerId)) return null;
      return { type: 'profile', memberId: m.memberId, centerId: m.centerId, name: typeof m.name === 'string' ? m.name.slice(0, 60) : '' };
    case 'other_profile':
      return { type: 'other_profile' };
    case 'page':
      return typeof m.html === 'string' && m.html.length <= 300_000 ? { type: 'page', html: m.html } : null;
    case 'done':
      return { type: 'done', lastRace: m.lastRace ?? null };
    case 'scan_error':
      return m.reason === 'table_missing' || m.reason === 'page_timeout' ? { type: 'scan_error', reason: m.reason } : { type: 'scan_error', reason: 'exception' };
    default:
      return null;
  }
}
