// LightWebVTT — pagina "Moduli del server": elenco, installazione da .zip, rimozione.
'use strict';

(() => {
  const $ = s => document.querySelector(s);
  const esc = LVTT.esc;
  const { t } = I18N;
  const KEY = 'lvtt:adminpw';
  let info = null;              // risposta di /api/admin/modules
  let pw = sessionStorage.getItem(KEY); // password per creare partite, solo per questa scheda del browser
  let busy = false;

  const unlocked = () => info && (!info.locked || pw !== null);
  const loc = v => !v ? '' : typeof v === 'string' ? v : v[I18N.lang] || v.en || Object.values(v)[0] || '';

  // Le richieste portano sempre l'intestazione con la password (anche vuota): il server la vuole.
  async function call(method, path, body) {
    let res;
    try { res = await fetch(path, { method, body, headers: { 'X-Create-Password': pw || '' } }); } catch (e) { throw Object.assign(new Error('network'), {}); }
    let data = {};
    try { data = await res.json(); } catch (e) { /* vuota */ }
    if (!res.ok) throw Object.assign(new Error(data.error || 'error'), { detail: data.detail });
    return data;
  }

  // icona: iniziali del nome su un colore che dipende dall'id
  function icon(m) {
    const words = loc(m.name).replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/);
    const ini = (words.length > 1 ? words.slice(0, 3).map(w => w[0]).join('') : (words[0] || m.id).slice(0, 3)).toUpperCase();
    let h = 0;
    for (const c of m.id) h = (h * 31 + c.charCodeAt(0)) % 360;
    return `<span class="ic" style="background:hsl(${h} 55% 62%)">${esc(ini)}</span>`;
  }

  function render() {
    $('#gate').hidden = !info.locked || pw !== null;
    $('#count').textContent = t('adm.installedN', { n: info.modules.length });
    $('#mods').innerHTML = info.modules.map(m => {
      const meta = [
        (m.authors || []).join(', '), m.license, (m.languages || []).join(' · '),
        t(m.games === 1 ? 'adm.game1' : 'adm.games', { n: m.games }),
        t(m.sheets === 1 ? 'adm.sheet1' : 'adm.sheets', { n: m.sheets }),
        m.entries ? t(m.entries === 1 ? 'adm.entry1' : 'adm.entries', { n: m.entries }) : '',
      ].filter(Boolean);
      return `<div class="mod" data-id="${esc(m.id)}">
        ${icon(m)}
        <div><b>${esc(loc(m.name))}</b> <small>v${esc(m.version)}${m.builtin ? ' · ' + t('adm.builtin') : ''}</small>
          <p>${esc(loc(m.description))}</p>
          <div class="meta">${meta.map(x => `<span>${esc(x)}</span>`).join('')}</div>
        </div>
        <div class="acts">${m.homepage ? `<a class="btn" href="${esc(m.homepage)}" target="_blank" rel="noopener">${t('adm.site')}</a>` : ''}${!m.builtin && unlocked() ? `<button type="button" class="danger" data-remove>${t('adm.remove')}</button>` : ''}</div>
      </div>`;
    }).join('');
    $('#drop').classList.toggle('off', !unlocked());
    $('#version').textContent = info.version;
  }

  async function load() {
    try { info = await call('GET', '/api/admin/modules'); } catch (e) { $('#gate-err').textContent = t('err.' + e.message) || t('err.error'); return; }
    render();
  }

  function showError(e) {
    const box = $('#mod-err');
    box.hidden = false;
    box.innerHTML = e.message === 'bad_module'
      ? `<b>${t('adm.badModule')}</b><code>${esc(e.detail)}</code>`
      : esc(e.message === 'forbidden' ? t('adm.wrongPw') : t('err.' + e.message) || t('err.error'));
    if (e.message === 'forbidden' && info.locked) { pw = null; sessionStorage.removeItem(KEY); render(); }
  }

  async function install(file) {
    if (!file || busy || !unlocked()) return;
    $('#mod-err').hidden = true;
    if (!/\.zip$/i.test(file.name)) return showError(Object.assign(new Error('bad_module'), { detail: t('adm.notZip') }));
    busy = true;
    $('#drop').classList.add('busy');
    try {
      const r = await call('POST', '/api/admin/modules', file);
      await load();
      const m = info.modules.find(x => x.id === r.id), name = m ? loc(m.name) : r.id;
      toast(r.previous ? t('adm.updated', { name, from: r.previous, to: r.version }) : t('adm.added', { name, v: r.version }));
    } catch (e) { showError(e); }
    busy = false;
    $('#drop').classList.remove('busy');
  }

  let toastEl;
  function toast(msg) {
    toastEl?.remove();
    toastEl = document.createElement('div');
    toastEl.className = 'toast';
    toastEl.textContent = msg;
    document.body.appendChild(toastEl);
    const el = toastEl;
    setTimeout(() => el.remove(), 3500);
  }

  // ---- password ----
  $('#gate').onsubmit = async e => {
    e.preventDefault();
    const tryPw = $('#gate-pw').value;
    pw = tryPw;
    try {
      await call('POST', '/api/admin/unlock');
      sessionStorage.setItem(KEY, tryPw);
      $('#gate-err').textContent = '';
      render();
    } catch (err) {
      pw = null;
      $('#gate-err').textContent = err.message === 'forbidden' ? t('adm.wrongPw') : t('err.' + err.message) || t('err.error');
    }
  };

  // ---- installazione ----
  $('#pick').onclick = () => unlocked() && $('#file').click();
  $('#file').onchange = e => { install(e.target.files[0]); e.target.value = ''; };
  const drop = $('#drop');
  ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); if (unlocked()) drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, () => drop.classList.remove('over')));
  drop.addEventListener('drop', e => { e.preventDefault(); install(e.dataTransfer.files[0]); });
  // un file lasciato fuori dal riquadro non deve far uscire dalla pagina
  addEventListener('dragover', e => e.preventDefault());
  addEventListener('drop', e => e.preventDefault());

  // ---- rimozione ----
  $('#mods').onclick = async e => {
    const b = e.target.closest('[data-remove]');
    if (!b) return;
    const m = info.modules.find(x => x.id === b.closest('[data-id]').dataset.id);
    const msg = t('adm.removeConfirm', { name: loc(m.name) }) + (m.games ? '\n\n' + t('adm.removeGames', { n: m.games }) : '');
    if (!confirm(msg)) return;
    try {
      await call('DELETE', '/api/admin/modules/' + encodeURIComponent(m.id));
      toast(t('adm.removed', { name: loc(m.name) }));
      load();
    } catch (err) { showError(err); }
  };

  $('#lang').value = I18N.lang;
  $('#lang').onchange = e => { I18N.set(e.target.value); if (info) render(); };
  I18N.apply();
  load();
})();
