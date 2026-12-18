// LightWebVTT — compendio del modulo: ricerca, lettura, dadi, mostri sulla mappa, voci nelle schede.
// Il contenuto sta sul server (/api/modules/{id}/search e /entries): qui si carica solo ciò che si apre.
'use strict';

const COMP = (() => {
  const $ = s => document.querySelector(s);
  const esc = LVTT.esc;
  const { t } = I18N;

  let ctx = null;        // collegamento con il tavolo: act, isGM, center, roll
  let mod = null;        // modulo (dal motore delle schede)
  let colls = [];        // raccolte: {id, label, sheet, list, count}
  let cat = '';          // raccolta scelta ('' = tutte)
  let cur = null;        // voce aperta: {c, id, e}
  let tag = null;        // filtro per etichetta, da un collegamento [[#raccolta/etichetta|Nome]]: {id, label}
  let asking = null;     // "aggiungi alla scheda" di una voce con apply: id della scheda che chiede conferma
  let seq = 0, timer = null, searched = false;
  const cache = new Map();
  // elenco o voce aperta: nel pannello stretto si vede una cosa alla volta
  function showDet(on) {
    $('#comp').classList.toggle('show', on);
    $('#comp-back').hidden = !on;
    $('#comp-head').nextElementSibling.hidden = on;
    $('#comp-cat').hidden = on;
  }

  // testo localizzato di una voce (stringa o {lingua: testo})
  const loc = v => v == null ? '' : typeof v === 'string' ? v
    : v[I18N.lang] ?? v[mod?.languages?.[0]] ?? Object.values(v)[0] ?? '';
  // lingua in cui loc mostra un testo per lingua ('' se il testo è uno solo)
  const locLang = v => v == null || typeof v === 'string' ? '' : I18N.lang in v ? I18N.lang
    : mod?.languages?.[0] in v ? mod.languages[0] : Object.keys(v)[0] || '';
  // un valore di data: uno solo o uno per lingua
  const locVal = v => v && typeof v === 'object' && !Array.isArray(v) ? loc(v) : v;
  const locData = d => Object.fromEntries(Object.entries(d || {}).map(([k, v]) => [k, locVal(v)]));
  // "in inglese" accanto a una voce che non c'è nella lingua dell'interfaccia
  const untr = v => { const l = locLang(v); return l && l !== I18N.lang ? `<span class="tag">${t('comp.inLang', { lang: t('lname.' + l) })}</span>` : ''; };
  const coll = id => colls.find(c => c.id === id);
  const base = () => '/api/modules/' + encodeURIComponent(mod.id);

  // ---------------- Testo della voce: Markdown ridotto ----------------
  // **grassetto**, *corsivo*, ### titoli, - elenchi, tabelle | a | b |,
  // [[1d20+4|+4]] tiri cliccabili, [[@raccolta/voce|Nome]] collegamenti,
  // [[#raccolta/etichetta|Nome]] l'elenco delle voci di una raccolta con quell'etichetta.
  const DICE = /^[0-9dkhlDKHL+\-]+$/;
  function inline(s, label) {
    let last = '';
    const run = str => str.replace(/\*\*(.+?)\*\*|\*(.+?)\*|\[\[(.+?)\]\]/g, (m, b, i, x) => {
      if (b != null) { last = b.replace(/<[^>]*>/g, '').replace(/[.:]\s*$/, ''); return `<b>${run(b)}</b>`; }
      if (i != null) return `<i>${run(i)}</i>`;
      const bar = x.indexOf('|');
      const expr = (bar < 0 ? x : x.slice(0, bar)).replace(/\s+/g, ''), shown = bar < 0 ? x : x.slice(bar + 1);
      const link = expr.match(/^@([a-z0-9-]+)\/([a-z0-9-]+)$/);
      if (link) return `<button type="button" class="roll-link" data-comp="${link[1]}/${link[2]}">${shown}</button>`;
      const find = expr.match(/^#([a-z0-9-]+)\/([a-z0-9-]+)$/);
      if (find) return `<button type="button" class="roll-link" data-find="${find[1]}/${find[2]}">${shown}</button>`;
      if (!DICE.test(expr)) return shown;
      const lbl = [label, last].filter(Boolean).join(' · ');
      return `<button type="button" class="roll-link" data-roll="${expr}" data-rl="${lbl}">${shown}</button>`;
    });
    return run(s);
  }
  // divide una riga di tabella senza spezzare [[…|…]]
  function cells(line) {
    const out = [];
    let c = '', depth = 0;
    line = line.trim().replace(/^\|/, '').replace(/\|$/, '');
    for (let i = 0; i < line.length; i++) {
      if (line.startsWith('[[', i)) { depth++; c += '[['; i++; continue; }
      if (line.startsWith(']]', i) && depth) { depth--; c += ']]'; i++; continue; }
      if (line[i] === '|' && !depth) { out.push(c.trim()); c = ''; continue; }
      c += line[i];
    }
    out.push(c.trim());
    return out;
  }
  // name arriva già sicuro (esc): finisce negli attributi dei tiri
  function render(text, name) {
    const lines = esc(text).split('\n');
    let html = '', para = [], i = 0;
    const flush = () => { if (para.length) html += `<p>${inline(para.join(' '), name)}</p>`; para = []; };
    while (i < lines.length) {
      const l = lines[i];
      if (!l.trim()) { flush(); i++; continue; }
      const h = l.match(/^(#{3,4})\s+(.*)/);
      if (h) { flush(); html += `<h${h[1].length + 1}>${inline(h[2], name)}</h${h[1].length + 1}>`; i++; continue; }
      if (/^- /.test(l)) {
        flush();
        html += '<ul>';
        while (i < lines.length && /^- /.test(lines[i])) html += `<li>${inline(lines[i++].slice(2), name)}</li>`;
        html += '</ul>';
        continue;
      }
      if (/^\|/.test(l)) {
        flush();
        const rows = [];
        while (i < lines.length && /^\|/.test(lines[i])) rows.push(lines[i++]);
        const head = cells(rows[0]), body = rows.slice(/^\|[\s|:-]+\|$/.test(rows[1] || '') ? 2 : 1).map(cells);
        const hd = head.map(x => x.replace(/\*/g, ''));
        html += `<div class="ctw"><table class="ct"><tr>${head.map(x => `<th>${inline(x, name)}</th>`).join('')}</tr>` +
          body.map(r => `<tr>${r.map((x, j) => {
            const lbl = [name, hd[j], j ? r[0].replace(/\*/g, '') : ''].filter(Boolean).join(' · ');
            return `<td>${inline(x, lbl)}</td>`;
          }).join('')}</tr>`).join('') + '</table></div>';
        continue;
      }
      para.push(l);
      i++;
    }
    flush();
    return html;
  }

  // ---------------- Finestra ----------------
  function renderChips() {
    const all = [{ id: '', label: t('comp.all') }, ...colls.map(c => ({ id: c.id, label: SHEETS.ml(c.label) }))];
    $('#comp-cat').innerHTML = all.map(c => `<button type="button" class="${c.id === cat ? 'on' : ''}" data-cat="${esc(c.id)}">${esc(c.label)}</button>`).join('');
  }
  function search() {
    if (!mod) return;
    searched = true;
    const n = ++seq, q = $('#comp-q').value.trim();
    const url = `${base()}/search?q=${encodeURIComponent(q)}&c=${encodeURIComponent(cat)}&lang=${encodeURIComponent(I18N.lang)}` + (tag ? '&tag=' + encodeURIComponent(tag.id) : '');
    LVTT.api(url).then(r => {
      if (n !== seq) return;
      const res = $('#comp-res');
      res.innerHTML = (tag ? `<p class="tagf">${esc(tag.label)}<button type="button" data-untag title="${t('comp.untag')}">×</button></p>` : '') + r.results.map(x => `<button type="button" data-entry="${esc(x.c)}/${esc(x.id)}" class="${cur && cur.c === x.c && cur.id === x.id ? 'on' : ''}">
        ${esc(loc(x.name))}${untr(x.name)}<small>${cat ? '' : esc(SHEETS.ml(coll(x.c)?.label)) + ' · '}${esc(loc(x.summary))}</small></button>`).join('') +
        (r.more ? `<p class="none">${t('comp.more')}</p>` : '') + (r.results.length ? '' : `<p class="none">${t('comp.none')}</p>`);
      res.scrollTop = 0;
    }, () => {});
  }
  async function openEntry(c, id) {
    if (!mod || !coll(c)) return;
    const key = c + '/' + id;
    let e = cache.get(key);
    if (!e) {
      try { e = await LVTT.api(`${base()}/entries/${encodeURIComponent(c)}/${encodeURIComponent(id)}`); } catch (err) { return UI.toast(t('comp.missing'), true); }
      cache.set(key, e);
    }
    cur = { c, id, e };
    asking = null;
    ctx.show();
    showDet(true);
    document.querySelectorAll('#comp-res [data-entry]').forEach(b => b.classList.toggle('on', b.dataset.entry === key));
    renderDetail();
  }
  function renderDetail() {
    const det = $('#comp-det');
    if (!cur) { det.innerHTML = `<p class="none">${t('comp.pick')}</p>`; return; }
    const { e } = cur, c = coll(cur.c), name = loc(e.name);
    const list = e.list || c.list;
    const place = ctx.isGM() && c.sheet && !list && !e.apply;
    const add = c.sheet && (list && e.data || e.apply);
    const name0 = mod.name?.[I18N.lang] || mod.name?.en || mod.id;
    // il nome originale accanto a quello tradotto: aiuta chi ha i manuali in un'altra lingua
    const en = e.name && typeof e.name === 'object' && e.name.en && I18N.lang !== 'en' && e.name.en !== name ? `<span class="orig">· ${esc(e.name.en)}</span>` : '';
    det.innerHTML = `<div><h3>${esc(name)} ${en}${untr(e.text)}</h3>${e.summary ? `<div class="sub">${esc(loc(e.summary))}</div>` : ''}
      <div class="acts">${place ? `<button type="button" class="primary" data-place>${t('comp.place')}</button>` : ''}${add ? `<button type="button" data-add>${t('comp.add')}</button>` : ''}<button type="button" data-chat>${t('comp.chat')}</button></div>
      ${asking ? askHTML() : ''}
      <div class="ctext">${render(loc(e.text), esc(name))}</div>
      <div class="src" title="${esc(mod.attribution || '')}">${t('comp.source', { name: esc(name0), license: esc(mod.license || '') })}</div></div>`;
    if (e.apply?.items?.length) markLevel(det);
    if (!asking) det.scrollTop = 0;
  }

  // ---------------- "Aggiungi alla scheda" con apply (classi e simili) ----------------
  const fieldLabel = (kind, f) => SHEETS.ml(SHEETS.module()?.sheets?.[kind]?.fields?.[f]?.label || f);
  const levelOf = (sh, a) => Number(SHEETS.value(sh, a.level || 'level')) || 0;
  // gli elementi fino al livello del personaggio che la scheda non ha ancora
  function newItems(sh, a) {
    const have = String(SHEETS.value(sh, a.append) || ''), lv = levelOf(sh, a);
    return (a.items || []).filter(it => it.level <= lv && !have.includes(' · ' + loc(it.name) + ':'));
  }
  function askHTML() {
    const { e } = cur, a = e.apply, kind = coll(cur.c).sheet, sh = asking, sname = esc(SHEETS.name(sh));
    const set = Object.entries(a.set || {}).map(([f, v]) => `${esc(fieldLabel(kind, f))}: ${esc(loc(v))}`).join(' · ');
    let items = '';
    if (a.items?.length) {
      const lv = levelOf(sh, a), todo = newItems(sh, a), field = esc(fieldLabel(kind, a.append));
      items = todo.length
        ? `<label><input type="checkbox" data-ai checked> ${t('comp.applyItems', { field, n: lv, names: esc(todo.map(it => loc(it.name)).join(', ')) })}</label>`
        : `<p class="none">${t('comp.applyNone', { field, n: lv })}</p>`;
    }
    return `<div class="ask"><b>${t('comp.applyAsk', { name: esc(loc(e.name)), sheet: sname })}</b>
      ${a.items?.length ? `<br>${t('comp.applyLevel', { sheet: sname, n: levelOf(sh, a) })}` : ''}
      ${set ? `<label><input type="checkbox" data-as checked> ${set}</label>` : ''}${items}
      <div class="row"><button type="button" class="primary" data-aok>${t('comp.applyOk')}</button><button type="button" data-ano>${t('ui.cancel')}</button></div></div>`;
  }
  function applyEntry() {
    const { e } = cur, a = e.apply, sh = asking, det = $('#comp-det'), values = {};
    if (det.querySelector('[data-as]')?.checked) for (const [f, v] of Object.entries(a.set || {})) values[f] = loc(v);
    if (det.querySelector('[data-ai]')?.checked) {
      const lines = newItems(sh, a).map(it => `${t('comp.lvl', { n: it.level })} · ${loc(it.name)}:` + (it.text ? ' ' + loc(it.text) : ''));
      const have = String(SHEETS.value(sh, a.append) || '').replace(/\s+$/, '');
      values[a.append] = (have ? have + '\n' : '') + lines.join('\n');
    }
    asking = null;
    if (Object.keys(values).length && SHEETS.setValues(sh, values)) UI.toast(t('comp.added', { name: loc(e.name), sheet: SHEETS.name(sh) }));
    renderDetail();
  }
  // nella tabella dei livelli, la riga del livello del personaggio
  function markLevel(det) {
    const sh = SHEETS.editable(coll(cur.c).sheet)[0];
    if (!sh) return;
    const lv = String(levelOf(sh.id, cur.e.apply));
    det.querySelectorAll('.ctext table.ct').forEach(tb => {
      const rows = [...tb.rows].slice(1);
      if (rows.length < 10 || !rows.every(r => /^\d+$/.test(r.cells[0]?.textContent.trim()))) return;
      rows.forEach(r => r.classList.toggle('me', r.cells[0].textContent.trim() === lv));
    });
  }

  function placeEntry() {
    const { c, id, e } = cur, p = ctx.center();
    ctx.act('comp.place', { c, entry: id, x: p.x, y: p.y, lang: I18N.lang }).then(() => UI.toast(t('comp.placed', { name: loc(e.name) })), () => {});
  }
  function addEntry(btn) {
    const { e } = cur, c = coll(cur.c), field = e.list || c.list;
    const targets = SHEETS.editable(c.sheet);
    const go = sh => {
      // una classe chiede prima conferma, con le caselle di quello che scrive
      if (e.apply) { asking = sh.id; return renderDetail(); }
      if (SHEETS.addRow(sh.id, field, locData(e.data))) UI.toast(t('comp.added', { name: loc(e.name), sheet: sh.name }));
    };
    if (!targets.length) return UI.toast(t('comp.noSheet'), true);
    if (targets.length === 1) return go(targets[0]);
    UI.openMenu(btn, targets.map(sh => ({ label: sh.name, act: () => go(sh) })));
  }
  function chatEntry() {
    const { c, id, e } = cur;
    const sum = loc(e.summary).slice(0, 300);
    ctx.act('chat', { text: `[[@${c}/${id}|${loc(e.name).replace(/[[\]|]/g, '')}]]${sum ? ' · ' + sum : ''}` }).catch(() => {});
  }

  function bind() {
    $('#comp-q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(search, 150); });
    $('#comp-q').addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); $('#comp-res [data-entry]')?.click(); }
    });
    $('#comp-cat').onclick = e => {
      const b = e.target.closest('[data-cat]');
      if (!b) return;
      cat = b.dataset.cat;
      tag = null;
      renderChips();
      search();
    };
    $('#comp-res').onclick = e => {
      if (e.target.closest('[data-untag]')) { tag = null; return search(); }
      const b = e.target.closest('[data-entry]');
      if (b) { const [c, id] = b.dataset.entry.split('/'); openEntry(c, id); }
    };
    $('#comp-det').onclick = e => {
      if (e.target.closest('[data-place]')) return placeEntry();
      if (e.target.closest('[data-add]')) return addEntry(e.target.closest('[data-add]'));
      if (e.target.closest('[data-aok]')) return applyEntry();
      if (e.target.closest('[data-ano]')) { asking = null; return renderDetail(); }
      if (e.target.closest('[data-chat]')) return chatEntry();
      const r = e.target.closest('[data-roll]');
      if (r) return ctx.roll(r.dataset.roll, r.dataset.rl);
    };
    // collegamenti alle voci: nel compendio, in chat, ovunque
    document.addEventListener('click', e => {
      const f = e.target.closest('[data-find]');
      if (f && mod) {
        const [c, id] = f.dataset.find.split('/');
        if (!coll(c)) return;
        cat = c; tag = { id, label: f.textContent };
        $('#comp-q').value = '';
        ctx.show();
        showDet(false);
        renderChips();
        return search();
      }
      const l = e.target.closest('[data-comp]');
      if (!l || !mod) return;
      const [c, id] = l.dataset.comp.split('/');
      openEntry(c, id);
    });
    $('#comp-head').insertAdjacentHTML('afterbegin', `<button type="button" class="back" id="comp-back" hidden><svg class="i" viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg><span>${t('comp.back')}</span></button>`);
    $('#comp-back').onclick = () => showDet(false);
  }

  // ---------------- Interfaccia pubblica ----------------
  function init(c) { ctx = c; bind(); }
  // il modulo è arrivato: il pulsante compare solo se ha un compendio
  function setModule(m) {
    mod = m;
    colls = m.compendium || [];
    ctx.available(colls.length > 0);
    if (!colls.length) return;
    $('#comp-title').textContent = t('comp.title', { name: m.name?.[I18N.lang] || m.name?.en || m.id });
    $('#comp-back span').textContent = t('comp.back');
    renderChips();
    renderDetail();
    if (searched) search();
  }
  const available = () => colls.length > 0;
  // la pagina del compendio è stata aperta: la prima volta si cerca (tutto)
  function shown() { if (!searched) search(); if (!$('#comp').classList.contains('show') && !UI.phone()) $('#comp-q').focus(); }
  function relabel() { if (mod) { setModule(mod); if (searched) search(); } }
  // in chat i collegamenti [[@raccolta/voce|Nome]] diventano pulsanti (il testo è già sicuro)
  const links = html => html.replace(/\[\[@([a-z0-9-]+)\/([a-z0-9-]+)\|([^\]]+)\]\]/g,
    (_, c, id, n) => `<button type="button" class="roll-link" data-comp="${c}/${id}">${n}</button>`);

  return { init, setModule, available, shown, relabel, links, render };
})();
