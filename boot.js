/*
 * Startet vor allem anderen und sorgt dafür, dass Fehler nie unbemerkt bleiben:
 * - Alle Programmdateien müssen zur selben Version gehören. Direkt nach einer Veröffentlichung kann
 *   der Server alte und neue mischen; dann wird automatisch neu geladen.
 * - Unerwartete Fehler zeigen einen Hinweis mit „Neu laden“, statt dass Knöpfe stumm bleiben.
 * Die Version steht in index.html, sw.js und oben in jeder Programmdatei (geprüft in tests/buttons.test.js).
 */
(function () {
  'use strict';
  const want = +(document.querySelector('meta[name=app-version]') || {}).content, TRY = 'pv-neu';
  let healing = false;
  const store = v => { try { if (v === undefined) return +sessionStorage.getItem(TRY) || 0; if (v) sessionStorage.setItem(TRY, v); else sessionStorage.removeItem(TRY); } catch (e) { /* ohne Speicher */ } return 9; };
  function show(text, button) {
    let el = document.getElementById('bootMsg');
    if (!el) {
      el = document.createElement('div'); el.id = 'bootMsg'; el.setAttribute('role', 'alert');
      el.style.cssText = 'position:fixed;left:12px;right:12px;top:12px;z-index:99;margin:auto;max-width:560px;padding:14px 18px;border-radius:14px;background:#111;color:#fff;font:15px/1.45 sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.4)';
      document.body.appendChild(el);
    }
    el.textContent = text + ' ';
    if (button) { const b = document.createElement('button'); b.textContent = 'Neu laden'; b.style.cssText = 'margin-left:8px;background:#fff;color:#111'; b.onclick = () => { store(0); reload(); }; el.appendChild(b); }
  }
  async function reload() {
    try { for (const k of await caches.keys()) await caches.delete(k); } catch (e) { /* ohne Cache */ }
    location.replace(location.pathname + '?neu=' + Date.now());
  }
  function heal() {
    if (healing) return;
    healing = true;
    const n = store();
    if (n >= 3) { show('Die App konnte nicht vollständig geladen werden. Ihre Daten sind gespeichert.', true); return; }
    store(n + 1); show('Neue Version wird geladen …'); setTimeout(reload, n * 1500);
  }
  window.PVBoot = { file(v) { if (v !== want) heal(); } };
  window.addEventListener('error', e => {
    if (healing || !e.message || !String(e.filename).startsWith(location.origin)) return;
    show('Das hat nicht geklappt. Bitte neu laden; Ihre Daten sind gespeichert.', true);
  });
  // Fehlt ein Programmteil ganz (abgebrochener Download)?
  window.addEventListener('DOMContentLoaded', () => {
    if (healing) return;
    if (!window.PV || !window.PVWeek || !window.PVMulti || !window.PVApp) { heal(); return; }
    store(0);
    if (/[?&]neu=/.test(location.search)) history.replaceState(null, '', location.pathname + location.hash);
  });
})();
