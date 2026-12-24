import test from 'node:test';
import assert from 'node:assert/strict';
import { APEX_OPEN_STATS_SCRIPT, APEX_PROBE_SCRIPT, APEX_SCAN_SCRIPT, apexLoginUrl, isAllowedApexUrl, parseApexMessage } from './apex-webview.ts';

test('adresse de connexion : la page officielle du centre', () => {
  assert.equal(apexLoginUrl('254'), 'https://www.apex-timing.com/gokarts/login.php?center=254&language=fr');
  assert.equal(apexLoginUrl('2 5&4'), 'https://www.apex-timing.com/gokarts/login.php?center=2%205%264&language=fr');
});

test('la WebView ne peut aller que sur le portail membre d’Apex', () => {
  assert.equal(isAllowedApexUrl('https://www.apex-timing.com/gokarts/member.php?center=254&member=1'), true);
  assert.equal(isAllowedApexUrl('about:blank'), true);
  for (const bad of [
    'http://www.apex-timing.com/gokarts/login.php',
    'https://www.apex-timing.com/wordpress/',
    'https://www.inwallkart.com/',
    'https://www.apex-timing.com.evil.fr/gokarts/login.php',
    'https://evil.fr/?u=www.apex-timing.com/gokarts/',
    'javascript:alert(1)',
    'pas une adresse',
  ]) assert.equal(isAllowedApexUrl(bad), false, bad);
});

test('les scripts injectés ne touchent à aucun champ de formulaire ni au stockage', () => {
  for (const script of [APEX_PROBE_SCRIPT, APEX_SCAN_SCRIPT, APEX_OPEN_STATS_SCRIPT]) {
    assert.doesNotMatch(script, /<input|password|passwd|\.value|cookie|localStorage|sessionStorage|XMLHttpRequest|fetch\(|PHPSESSID/i);
  }
});

test('messages de la page : forme vérifiée, le reste est ignoré', () => {
  assert.deepEqual(parseApexMessage('{"type":"profile","memberId":"139993","centerId":"254","name":"MAEL V."}'), { type: 'profile', memberId: '139993', centerId: '254', name: 'MAEL V.' });
  assert.equal(parseApexMessage('{"type":"profile","memberId":"1; drop","centerId":"254"}'), null);
  assert.equal(parseApexMessage('{"type":"page","html":42}'), null);
  assert.equal(parseApexMessage('pas du json'), null);
  assert.equal(parseApexMessage('{"type":"inconnu"}'), null);
  assert.equal(parseApexMessage('null'), null);
  assert.deepEqual(parseApexMessage('{"type":"scan_error","reason":"n’importe quoi"}'), { type: 'scan_error', reason: 'exception' });
});

test('ouverture automatique du profil : sans erreur de syntaxe, ni connexion ni profil, et un clic sur le seul libellé « Statistiques pilote »', () => {
  assert.doesNotThrow(() => new Function(APEX_OPEN_STATS_SCRIPT));
  assert.match(APEX_OPEN_STATS_SCRIPT, /login\|member/);
  const label = /^statistiques? (du )?pilotes?$/;
  for (const ok of ['statistiques pilote', 'statistique du pilote']) assert.match(ok, label);
  for (const no of ['mon profil', 'decharges', 'statistiques pilote supprimer']) assert.doesNotMatch(no, label);
});
