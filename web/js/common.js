// LightWebVTT — funzioni condivise da Home e Tavolo.
'use strict';

const LVTT = (() => {
  // ---- Partite ricordate da questo browser ----
  const KEY = 'lvtt:games';
  function games() {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
  }
  function saveGames(all) {
    try { localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { /* storage non disponibile */ }
  }
  function remember(c) {
    const all = games();
    all[c.code] = { code: c.code, game: c.game, pid: c.pid, secret: c.secret, gm: c.gm, name: c.name, last: Date.now() };
    saveGames(all);
  }
  function forget(code) {
    const all = games();
    delete all[code];
    saveGames(all);
  }

  // ---- Chiamate al server ----
  async function api(path, body, creds, raw) {
    const opt = { method: body === undefined ? 'GET' : 'POST', headers: {} };
    if (creds) { opt.headers['X-Player'] = creds.pid; opt.headers['X-Secret'] = creds.secret; }
    if (raw) opt.body = body;
    else if (body !== undefined) { opt.body = JSON.stringify(body); opt.headers['Content-Type'] = 'application/json'; }
    let res;
    try { res = await fetch(path, opt); } catch (e) { throw new Error('network'); }
    let data = {};
    try { data = await res.json(); } catch (e) { /* risposta vuota */ }
    if (!res.ok) throw new Error(data.error || 'error');
    return data;
  }

  // ---- Testo sicuro: tutto ciò che arriva dagli utenti passa da qui ----
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  return { games, remember, forget, api, esc };
})();
