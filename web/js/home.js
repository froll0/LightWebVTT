// LightWebVTT — schermata Home: entra, crea, partite recenti.
'use strict';
{
  const $ = s => document.querySelector(s);
  const { t } = I18N;

  // link d'invito: /p/CODICE
  const fromLink = (location.pathname.match(/^\/p\/([^/]+)/) || [])[1];
  if (fromLink) {
    const code = decodeURIComponent(fromLink).toUpperCase();
    if (LVTT.games()[code]) location.replace('/t/' + code); // già entrato da questo browser
    $('#j-code').value = code;
    LVTT.api('/api/games/' + encodeURIComponent(code)).then(g => {
      $('#join-sub').textContent = t('join.invited', { game: g.name });
      $('#join-sub').removeAttribute('data-i18n');
      $('#j-name').focus();
    }).catch(() => { $('#j-err').textContent = t('err.not_found'); });
  }

  const showErr = (el, e) => { el.textContent = t('err.' + e.message) || t('err.error'); };

  // ---- Entra ----
  let asGM = false;
  $('#j-as-gm').onclick = () => {
    asGM = !asGM;
    $('#j-pw-box').hidden = !asGM;
    $('#j-name-box').hidden = asGM;
    $('#j-as-gm').textContent = t(asGM ? 'join.asPlayer' : 'join.asGm');
    $(asGM ? '#j-pw' : '#j-name').focus();
  };
  $('#join').onsubmit = async e => {
    e.preventDefault();
    const code = $('#j-code').value.trim().toUpperCase();
    const body = asGM ? { password: $('#j-pw').value } : { name: $('#j-name').value };
    if (!asGM && !body.name.trim()) return $('#j-err').textContent = t('err.name_required');
    try {
      const c = await LVTT.api('/api/games/' + encodeURIComponent(code) + '/join', body);
      LVTT.remember(c);
      try { localStorage.setItem('lvtt:system', $('#c-sys').value); } catch (er) { /* niente storage */ }
      location.href = '/t/' + c.code;
    } catch (er) { showErr($('#j-err'), er); }
  };

  // ---- Crea ----
  $('#create').onsubmit = async e => {
    e.preventDefault();
    try {
      const c = await LVTT.api('/api/games', {
        name: $('#c-name').value, password: $('#c-pw').value, createPassword: $('#c-lock').value,
        scene: t('scene.first'),
        system: $('#c-sys').value,
      });
      LVTT.remember(c);
      try { localStorage.setItem('lvtt:system', $('#c-sys').value); } catch (er) { /* niente storage */ }
      location.href = '/t/' + c.code;
    } catch (er) { showErr($('#c-err'), er); }
  };

  // ---- Importa: una partita esportata da un tavolo (.zip) ----
  // Usa la password del master e quella del server scritte qui sopra; il nome della partita resta quello del file.
  $('#c-import').onclick = () => {
    if ($('#c-pw').value.length < 4) { $('#c-err').textContent = t('imp.needPw'); return $('#c-pw').focus(); }
    $('#c-file').value = '';
    $('#c-file').click();
  };
  $('#c-file').onchange = async () => {
    const f = $('#c-file').files[0];
    if (!f) return;
    $('#c-err').textContent = t('imp.wait');
    let res, data = {};
    try {
      res = await fetch('/api/import', { method: 'POST', body: f, headers: { 'X-Password': $('#c-pw').value, 'X-Create-Password': $('#c-lock').value } });
      data = await res.json().catch(() => ({}));
    } catch (er) { return showErr($('#c-err'), new Error('network')); }
    if (!res.ok) {
      $('#c-err').textContent = data.error === 'module_missing' ? t('imp.module', { system: data.system }) : data.error === 'bad_input' ? t('imp.bad') : t('err.' + data.error) || t('err.error');
      return;
    }
    LVTT.remember(data);
    location.href = '/t/' + data.code;
  };

  // sistemi di gioco installati sul server
  LVTT.api('/api/modules').then(list => {
    const name = m => m.name[I18N.lang] || m.name.en || Object.values(m.name)[0] || m.id;
    const sel = $('#c-sys');
    // prima i moduli inclusi, poi gli altri in ordine di nome
    list.sort((a, b) => b.builtin - a.builtin || name(a).localeCompare(name(b)));
    sel.innerHTML = list.map(m => `<option value="${LVTT.esc(m.id)}">${LVTT.esc(name(m))}</option>`).join('') +
      `<option value="">${LVTT.esc(t('create.noSystem'))}</option>`;
    // proposto: il sistema scelto l'ultima volta da questo browser, se c'è ancora
    let last = null;
    try { last = localStorage.getItem('lvtt:system'); } catch (er) { /* niente storage */ }
    if (last !== null && [...sel.options].some(o => o.value === last)) sel.value = last;
    $('#c-sys-box').hidden = false;
  }).catch(() => {});

  LVTT.api('/api/info').then(i => {
    $('#version').textContent = i.version;
    $('#c-lock-box').hidden = !i.createLocked;
    $('#c-lock').required = i.createLocked;
  }).catch(() => {});

  // ---- Partite recenti ----
  function recent() {
    const list = Object.values(LVTT.games()).sort((a, b) => b.last - a.last);
    $('#recent').innerHTML = list.length ? list.map(g => `
      <li>
        <span class="t">${LVTT.esc(g.game)} <small>· ${LVTT.esc(g.code)} · ${LVTT.esc(g.name)} · ${I18N.ago(g.last)}</small></span>
        <span class="role ${g.gm ? 'gm' : ''}">${t(g.gm ? 'role.gm' : 'role.player')}</span>
        <button type="button" data-go="${LVTT.esc(g.code)}">${t('recent.resume')}</button>
        <button type="button" class="ghost forget" data-forget="${LVTT.esc(g.code)}" title="${t('recent.forget')}">×</button>
      </li>`).join('') : `<li class="empty">${t('recent.none')}</li>`;
  }
  $('#recent').onclick = e => {
    const go = e.target.dataset.go, fg = e.target.dataset.forget;
    if (go) location.href = '/t/' + go;
    if (fg && confirm(t('recent.forgetConfirm'))) { LVTT.forget(fg); recent(); }
  };

  // ---- Lingua ----
  $('#lang').value = I18N.lang;
  $('#lang').onchange = e => { I18N.set(e.target.value); recent(); if (asGM) $('#j-as-gm').textContent = t('join.asPlayer'); };
  I18N.apply();
  recent();
}
