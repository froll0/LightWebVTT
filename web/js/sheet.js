// LightWebVTT — schede dei moduli: formule, disegno, modifiche, tiri di dado.
// La scheda è descritta dal modulo (file JSON): qui c'è solo il motore che la disegna.
'use strict';

const SHEETS = (() => {
  const esc = LVTT.esc;
  const { t } = I18N;

  // ---------------- Formule ----------------
  // numeri, + - * /, parentesi, @campo, floor ceil round abs min max pick(i, a, b, …)
  const FN = {
    floor: Math.floor, ceil: Math.ceil, round: Math.round, abs: Math.abs,
    min: (...a) => Math.min(...a), max: (...a) => Math.max(...a),
    pick: (i, ...a) => a[Math.trunc(i)] ?? 0,
  };
  const compiled = new Map();
  function compile(src) {
    src = String(src);
    if (compiled.has(src)) return compiled.get(src);
    const toks = src.match(/\d+(?:\.\d+)?|@[A-Za-z][A-Za-z0-9_]*|[a-z]+|[-+*/(),]/g) || [];
    let i = 0;
    const peek = () => toks[i], next = () => toks[i++];
    function expr() {
      let f = term();
      while (peek() === '+' || peek() === '-') {
        const op = next(), a = f, b = term();
        f = op === '+' ? g => a(g) + b(g) : g => a(g) - b(g);
      }
      return f;
    }
    function term() {
      let f = unary();
      while (peek() === '*' || peek() === '/') {
        const op = next(), a = f, b = unary();
        f = op === '*' ? g => a(g) * b(g) : g => { const d = b(g); return d ? a(g) / d : 0; };
      }
      return f;
    }
    function unary() {
      if (peek() === '-') { next(); const a = unary(); return g => -a(g); }
      if (peek() === '+') { next(); return unary(); }
      return primary();
    }
    function primary() {
      const tk = next();
      if (tk === undefined) return () => 0;
      if (tk === '(') { const f = expr(); next(); return f; }
      if (tk[0] === '@') { const n = tk.slice(1); return g => g(n); }
      if (/^[a-z]/.test(tk)) {
        const fn = FN[tk] || (() => 0), args = [];
        if (peek() === '(') {
          next();
          if (peek() !== ')') { args.push(expr()); while (peek() === ',') { next(); args.push(expr()); } }
          next();
        }
        return g => fn(...args.map(a => a(g)));
      }
      const n = parseFloat(tk);
      return () => n;
    }
    let f;
    try { f = expr(); } catch (e) { f = () => 0; }
    const safe = g => { const v = f(g); return Number.isFinite(v) ? v : 0; };
    compiled.set(src, safe);
    return safe;
  }

  // ---------------- Stato ----------------
  let ctx = null;          // collegamento con il tavolo: act, me, isGM, players, roll, index
  let mod = null;          // definizione del modulo
  let loading = null;
  const sheets = new Map(); // id → scheda completa (con i valori)
  const wins = new Map();   // id → { el, sh }

  // testo del modulo nella lingua dell'interfaccia (se manca, la chiave stessa)
  function ml(key) {
    if (key == null) return '';
    const L = mod?.lang || {};
    return L[I18N.lang]?.[key] ?? L[mod?.languages?.[0]]?.[key] ?? String(key);
  }
  const defOf = sh => mod?.sheets?.[sh.kind];

  // valore memorizzato di un campo, o il predefinito
  function raw(sh, def, name) {
    const f = def.fields[name];
    if (!f) return undefined;
    if (sh.values && name in sh.values) return sh.values[name];
    if (f.default !== undefined) return typeof f.default === 'string' ? ml(f.default) : f.default;
    return { number: 0, text: '', textarea: '', check: false, prof: 0, track: 0, list: [] }[f.type] ?? f.options?.[0]?.value;
  }
  // ambiente per le formule: valori numerici, calcolati una volta sola
  function env(sh, def) {
    const cache = {}, busy = {};
    const get = name => {
      if (name in cache) return cache[name];
      const f = def.fields[name];
      let v = 0;
      if (f?.calc) {
        if (busy[name]) return 0;
        busy[name] = true;
        v = compile(f.calc)(get);
        busy[name] = false;
      } else if (f) {
        v = raw(sh, def, name);
        v = v === true ? 1 : v === false ? 0 : Number(v);
        if (!Number.isFinite(v)) v = 0;
      }
      return (cache[name] = v);
    };
    return get;
  }
  function fmt(v, signed) {
    const n = Math.round(v * 100) / 100;
    const s = Math.abs(n).toLocaleString(I18N.lang);
    return n < 0 ? '−' + s : (signed ? '+' : '') + s;
  }
  const isMine = sh => sh.owner && sh.owner === ctx.me();
  const canEdit = sh => ctx.isGM() || isMine(sh) || sh.access === 'edit';

  // Costruisce il tiro: {campo} → testo del campo, {} → cella, @campo → numero.
  function rollExpr(tpl, sh, def, get, cell) {
    let s = String(tpl).replace(/\{([A-Za-z0-9_]*)\}/g, (_, n) => n ? String(raw(sh, def, n) ?? '') : String(cell ?? ''));
    s = s.replace(/@([A-Za-z][A-Za-z0-9_]*)/g, (_, n) => String(Math.trunc(get(n))));
    s = s.replace(/\s+/g, '');
    let prev;
    do { prev = s; s = s.replace(/\+\+|--/g, '+').replace(/\+-|-\+/g, '-'); } while (s !== prev);
    return s.replace(/^\+/, '').replace(/[+-]+$/, '');
  }

  // ---------------- Disegno ----------------
  const DIE = '<svg class="ic" viewBox="0 0 24 24"><path d="M12 2l9 5v10l-9 5-9-5V7z"/><path d="M12 2v20M3 7l18 10M21 7L3 17"/></svg>';

  function widget(def, id, extra = '') {
    const f = def.fields[id];
    if (!f) return '';
    const title = esc(ml(f.label));
    if (f.calc) return `<b data-calc="@${esc(id)}" ${f.signed ? 'data-signed' : ''}></b>`;
    switch (f.type) {
      case 'number': return `<input class="wn" data-f="${esc(id)}" inputmode="decimal" title="${title}" ${extra}>`;
      case 'text': return `<input data-f="${esc(id)}" maxlength="${f.maxLen || 200}" title="${title}" ${extra}>`;
      case 'textarea': return `<textarea data-f="${esc(id)}" maxlength="${f.maxLen || 5000}" title="${title}"></textarea>`;
      case 'check': case 'prof': return `<button type="button" class="pip" data-f="${esc(id)}" data-k="${f.type}" title="${title}"></button>`;
      case 'track': return `<span class="trk" data-f="${esc(id)}" data-k="track" title="${title}"></span>`;
      case 'choice': return `<select data-f="${esc(id)}" title="${title}">${f.options.map(o => `<option value="${esc(JSON.stringify(o.value))}">${esc(ml(o.label))}</option>`).join('')}</select>`;
    }
    return '';
  }

  function block(def, b) {
    const h5 = b.title ? `<h5>${esc(ml(b.title))}</h5>` : '';
    switch (b.type) {
      case 'fields':
        return `<div class="sb">${h5}<div class="sfs">${b.items.map(it => {
          const o = typeof it === 'string' ? { field: it } : it, f = def.fields[o.field];
          if (!f) return '';
          const wide = f.type === 'textarea' || f.type === 'list';
          return `<div class="sfl ${wide ? 'wide' : ''} ${f.type === 'check' ? 'chk' : ''}" style="flex:${o.w || 1}"><small>${esc(ml(f.label))}</small>${widget(def, o.field)}</div>`;
        }).join('')}</div></div>`;
      case 'stats':
        return `<div class="sb">${h5}<div class="sts">${b.items.map(it => {
          const roll = it.roll ? ` data-roll="${esc(it.roll)}" data-rl="${esc(it.label)}"` : '';
          let body;
          if (it.value) body = it.roll ? `<button type="button" class="stv"${roll}><b data-calc="${esc(it.value)}" ${it.signed ? 'data-signed' : ''}></b></button>`
            : `<b data-calc="${esc(it.value)}" ${it.signed ? 'data-signed' : ''}></b>`;
          else body = `<span class="stf ${it.stack ? 'stack' : ''}">${(it.fields || []).map((x, i) => {
            const o = typeof x === 'string' ? { field: x } : x, f = def.fields[o.field];
            const pre = o.prefix !== undefined ? esc(o.prefix) : i || it.stack ? `<small>${esc(ml(f?.label))}</small>` : '';
            return `<span class="stp">${pre}${widget(def, o.field)}</span>`;
          }).join('')}${it.roll ? `<button type="button" class="die"${roll}>${DIE}</button>` : ''}</span>`;
          return `<div class="st" style="flex:${it.w || 1} 1 auto"><small>${esc(ml(it.label))}</small>${body}</div>`;
        }).join('')}</div></div>`;
      case 'abilities':
        return `<div class="sb">${h5}<div class="abg ${b.compact ? 'compact' : ''}">${b.items.map(a => `
          <div class="abx">
            <div class="abh"><button type="button" class="abn" data-roll="${esc(a.roll || '')}" data-rl="${esc(a.rollLabel || a.label)}">
              <span>${esc(ml(a.label))}</span><b data-calc="@${esc(a.mod)}" data-signed></b></button>${widget(def, a.score, 'class="wn abs"')}</div>
            ${(a.rows || []).map(r => row(def, r)).join('')}
          </div>`).join('')}</div></div>`;
      case 'rows':
        return `<div class="sb">${h5}${b.rows.map(r => row(def, r)).join('')}</div>`;
      case 'list': {
        const f = def.fields[b.field];
        return f ? `<div class="sb"><h5>${esc(ml(b.title || f.label))}</h5><div class="slw"><table class="sl" data-list="${esc(b.field)}"></table></div>
          <button type="button" class="sladd" data-ladd="${esc(b.field)}">+ ${t('sheet.addRow')}</button></div>` : '';
      }
      case 'grid':
        return `<div class="sgr" style="--min:${b.min || 220}px">${b.blocks.map(x => `<div>${block(def, x)}</div>`).join('')}</div>`;
      case 'column':
        return `<div>${b.blocks.map(x => block(def, x)).join('')}</div>`;
      case 'note':
        return `<p class="snote">${esc(ml(b.text))}</p>`;
    }
    return '';
  }
  function row(def, r) {
    return `<div class="srw">${r.prof ? widget(def, r.prof) : ''}<button type="button" class="srb" ${r.roll ? `data-roll="${esc(r.roll)}" data-rl="${esc(r.rollLabel || r.label)}"` : ''}>
      <span>${esc(ml(r.label))}</span><b data-calc="${esc(r.value || '0')}" data-signed></b></button></div>`;
  }

  function listRows(def, sh, field, table) {
    const f = def.fields[field], rows = raw(sh, def, field) || [];
    const cols = f.columns;
    table.innerHTML = `<colgroup>${cols.map(c => `<col style="width:${(c.width || 1) * 10}%">`).join('')}<col style="width:28px"></colgroup>
      <tr>${cols.map(c => `<th>${esc(ml(c.label))}</th>`).join('')}<th></th></tr>` +
      rows.map((r, i) => `<tr data-i="${i}">${cols.map(c => {
        const v = r[c.key];
        const cell = c.type === 'check' ? `<button type="button" class="pip ${v ? 'on' : ''}" data-lc="${esc(c.key)}"></button>`
          : `<input data-lc="${esc(c.key)}" ${c.type === 'number' ? 'inputmode="decimal" class="wn"' : ''} value="${esc(v ?? '')}">`;
        return `<td><span class="lc">${cell}${c.roll ? `<button type="button" class="die" data-lroll="${esc(c.key)}" title="${t('sheet.roll')}">${DIE}</button>` : ''}</span></td>`;
      }).join('')}<td><button type="button" class="ldel" data-ldel title="${t('sheet.delRow')}">×</button></td></tr>`).join('');
    table.dataset.n = rows.length;
  }

  // La scheda sta nel pannello (docked) oppure in una finestra staccata (float win).
  function create(sh) {
    const def = defOf(sh);
    const el = document.createElement('section');
    el.className = 'sheet docked';
    el.id = 'sheet-' + sh.id;
    el.innerHTML = `
      <header class="win-head sheet-head">
        <button type="button" class="back" data-back title="${t('sheet.back')}"><svg class="i" viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg><span>${t('sheet.list')}</span></button>
        <b></b><span class="badge" data-ro hidden>${t('sheet.readonly')}</span>
        <button type="button" class="hb" data-detach title="${t('sheet.detach')}"><svg class="i" viewBox="0 0 24 24"><rect x="3" y="7" width="14" height="13" rx="2"/><path d="M9 3h12v12"/></svg></button>
        <button type="button" class="hb" data-dock title="${t('sheet.dock')}"><svg class="i" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/></svg></button>
        <button type="button" class="hb" data-close title="${t('win.close')}">×</button></header>
      <div class="sheet-scroll">
        <div class="paper">
        ${(def.header || []).map(b => block(def, b)).join('')}
        <div class="subtabs">${(def.tabs || []).map((tb, i) => `<button type="button" class="${i ? '' : 'on'}" data-tab="${i}">${esc(ml(tb.label))}</button>`).join('')}</div>
        ${(def.tabs || []).map((tb, i) => `<div class="pane" data-pane="${i}" ${i ? 'hidden' : ''}>${tb.blocks.map(b => block(def, b)).join('')}</div>`).join('')}
        <div class="sheet-bar"></div>
        ${mod.attribution ? `<p class="snote src" title="${esc(mod.attribution)}">${esc(ml(mod.name?.[I18N.lang] || mod.name?.en || mod.id))} · ${esc(mod.license)}</p>` : ''}
        </div>
      </div>`;
    const w = { el, sh };
    wins.set(sh.id, w);
    bind(w);
    UI.addFloat(el);
    return w;
  }
  // stacca la scheda in una finestra, o la rimette nel pannello
  function detach(w, on) {
    const { el } = w;
    if (on) {
      el.className = 'sheet float win';
      const n = [...wins.values()].filter(x => x.el.classList.contains('win')).length % 6;
      Object.assign(el.style, { left: 70 + n * 28 + 'px', top: 70 + n * 24 + 'px', width: Math.min(560, innerWidth - 90) + 'px', height: Math.min(720, innerHeight - 90) + 'px' });
      document.body.appendChild(el);
      UI.raise(el);
      ctx.onDock?.(w.sh.id, false);
    } else {
      el.className = 'sheet docked';
      el.removeAttribute('style');
      ctx.onDock?.(w.sh.id, true);
    }
  }

  // Aggiorna i valori mostrati senza ridisegnare (chi sta scrivendo in un campo non viene disturbato).
  function update(w) {
    const { el, sh } = w, def = defOf(sh);
    const get = env(sh, def), ro = !canEdit(sh), active = document.activeElement;
    el.classList.toggle('ro', ro);
    el.querySelector('.win-head b').textContent = sh.name;
    el.querySelector('[data-ro]').hidden = !ro;
    el.querySelectorAll('[data-f]').forEach(x => {
      const id = x.dataset.f, f = def.fields[id], v = raw(sh, def, id);
      if (!f) return;
      if (x.dataset.k === 'track') {
        const max = Math.max(0, Math.min(30, Math.trunc(typeof f.max === 'string' ? compile(f.max)(get) : Number(f.max) || 0)));
        if (x.childElementCount !== max) x.innerHTML = Array.from({ length: max }, (_, i) => `<button type="button" class="pip" data-pi="${i}"></button>`).join('') || '<small>—</small>';
        x.querySelectorAll('.pip').forEach((p, i) => { p.classList.toggle('on', i < v); p.disabled = ro; });
      } else if (x.dataset.k) {
        x.classList.toggle('on', !!v);
        x.classList.toggle('ex', v === 2);
        x.disabled = ro;
      } else if (x.tagName === 'SELECT') {
        x.value = JSON.stringify(v);
        x.disabled = ro;
      } else {
        if (x !== active) x.value = v ?? '';
        x.disabled = ro;
      }
    });
    el.querySelectorAll('[data-calc]').forEach(x => { x.textContent = fmt(compile(x.dataset.calc)(get), x.hasAttribute('data-signed')); });
    el.querySelectorAll('[data-list]').forEach(tb => {
      const rows = raw(sh, def, tb.dataset.list) || [];
      if (tb.dataset.n === undefined || +tb.dataset.n !== rows.length) listRows(def, sh, tb.dataset.list, tb);
      else {
        // stesse righe: si aggiornano le celle, così chi scrive non perde il cursore
        tb.querySelectorAll('tr[data-i]').forEach(tr => {
          const r = rows[+tr.dataset.i] || {};
          tr.querySelectorAll('[data-lc]').forEach(c => {
            const v = r[c.dataset.lc];
            if (c.tagName === 'INPUT') { if (c !== active) c.value = v ?? ''; } else c.classList.toggle('on', !!v);
          });
        });
      }
      tb.querySelectorAll('input, button').forEach(x => { x.disabled = ro && !x.dataset.lroll; });
    });
    el.querySelectorAll('[data-ladd]').forEach(b => { b.hidden = ro; });
    renderBar(w);
  }

  // Barra in alto: proprietario e permessi (master), eliminazione (master o proprietario).
  function renderBar(w) {
    const { el, sh } = w, bar = el.querySelector('.sheet-bar');
    const gm = ctx.isGM(), owner = isMine(sh);
    bar.hidden = !gm && !owner;
    if (bar.hidden) return;
    const key = [gm, sh.owner, sh.access, ctx.players().map(p => p.id + p.name).join()].join('|');
    if (bar.dataset.key === key) return;
    bar.dataset.key = key;
    const opt = (v, l, s) => `<option value="${esc(v)}" ${s ? 'selected' : ''}>${esc(l)}</option>`;
    bar.innerHTML = (gm ? `
      <label>${t('sheet.owner')}<select data-owner>${opt('', t('sheet.noOwner'), !sh.owner)}${ctx.players().filter(p => !p.gm).map(p => opt(p.id, p.name, p.id === sh.owner)).join('')}</select></label>
      <label>${t('sheet.access')}<select data-access>${['private', 'read', 'edit'].map(a => opt(a, t('access.' + a), a === sh.access)).join('')}</select></label>` : '') +
      `<button type="button" class="danger" data-delsheet>${t('sheet.delete')}</button>`;
  }

  function setValue(w, id, v) {
    const { sh } = w;
    sh.values = Object.assign({}, sh.values, { [id]: v });
    update(w);
    ctx.act('sheet.update', { id: sh.id, values: { [id]: v } }).catch(() => {});
  }

  function bind(w) {
    const { el } = w;
    const def = () => defOf(w.sh);
    el.addEventListener('change', e => {
      const x = e.target, sh = w.sh, d = def();
      if (x.dataset.owner !== undefined) return ctx.act('sheet.set', { id: sh.id, owner: x.value }).catch(() => {});
      if (x.dataset.access !== undefined) return ctx.act('sheet.set', { id: sh.id, access: x.value }).catch(() => {});
      if (x.dataset.f) {
        const f = d.fields[x.dataset.f];
        let v = x.value;
        if (x.tagName === 'SELECT') v = JSON.parse(v);
        else if (f.type === 'number') {
          v = parseFloat(String(v).replace(',', '.'));
          if (!Number.isFinite(v)) { update(w); return; }
        }
        setValue(w, x.dataset.f, v);
      }
      if (x.dataset.lc) {
        const tb = x.closest('[data-list]'), i = +x.closest('tr').dataset.i;
        const col = d.fields[tb.dataset.list].columns.find(c => c.key === x.dataset.lc);
        const rows = (raw(sh, d, tb.dataset.list) || []).map(r => Object.assign({}, r));
        let v = x.value;
        if (col.type === 'number') { v = parseFloat(String(v).replace(',', '.')); if (!Number.isFinite(v)) v = 0; }
        rows[i][col.key] = v;
        setValue(w, tb.dataset.list, rows);
      }
    });
    el.addEventListener('keydown', e => {
      if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.target.blur();
    });
    el.addEventListener('click', e => {
      const sh = w.sh, d = def(), ro = !canEdit(sh);
      if (e.target.closest('[data-back]')) return ctx.onBack?.();
      if (e.target.closest('[data-detach]')) return detach(w, true);
      if (e.target.closest('[data-dock]')) { detach(w, false); return ctx.onOpen?.(sh.id); }
      if (e.target.closest('[data-close]')) { el.remove(); wins.delete(sh.id); return; }
      const tab = e.target.closest('[data-tab]');
      if (tab) {
        el.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b === tab));
        el.querySelectorAll('[data-pane]').forEach(p => { p.hidden = p.dataset.pane !== tab.dataset.tab; });
        return;
      }
      if (e.target.closest('[data-delsheet]')) {
        if (confirm(t('sheet.deleteConfirm', { name: sh.name }))) ctx.act('sheet.delete', { id: sh.id }).catch(() => {});
        return;
      }
      const pi = e.target.closest('[data-pi]');
      if (pi && !ro) {
        const id = pi.parentElement.dataset.f, cur = raw(sh, d, id) || 0, i = +pi.dataset.pi;
        setValue(w, id, cur === i + 1 ? i : i + 1);
        return;
      }
      const pip = e.target.closest('.pip[data-f]');
      if (pip && !ro) {
        const id = pip.dataset.f, cur = raw(sh, d, id);
        setValue(w, id, pip.dataset.k === 'prof' ? (cur + 1) % 3 : !cur);
        return;
      }
      const lp = e.target.closest('.pip[data-lc]');
      if (lp && !ro) {
        const tb = lp.closest('[data-list]'), i = +lp.closest('tr').dataset.i;
        const rows = (raw(sh, d, tb.dataset.list) || []).map(r => Object.assign({}, r));
        rows[i][lp.dataset.lc] = !rows[i][lp.dataset.lc];
        setValue(w, tb.dataset.list, rows);
        return;
      }
      if (e.target.closest('[data-ladd]') && !ro) {
        const id = e.target.closest('[data-ladd]').dataset.ladd;
        setValue(w, id, (raw(sh, d, id) || []).concat([{}]));
        return;
      }
      if (e.target.closest('[data-ldel]') && !ro) {
        const tb = e.target.closest('[data-list]'), i = +e.target.closest('tr').dataset.i;
        const rows = (raw(sh, d, tb.dataset.list) || []).filter((_, j) => j !== i);
        setValue(w, tb.dataset.list, rows);
        return;
      }
      const lr = e.target.closest('[data-lroll]');
      if (lr) {
        const tb = lr.closest('[data-list]'), i = +lr.closest('tr').dataset.i, f = d.fields[tb.dataset.list];
        const r = (raw(sh, d, tb.dataset.list) || [])[i] || {}, col = f.columns.find(c => c.key === lr.dataset.lroll);
        const cell = String(r[col.key] ?? '').trim();
        if (!cell) return;
        const name = r[f.columns[0].key] || ml(f.label);
        doRoll(sh, rollExpr(col.roll, sh, d, env(sh, d), cell), name + (f.columns.length > 1 ? ' · ' + ml(col.label) : ''));
        return;
      }
      const rb = e.target.closest('[data-roll]');
      if (rb && rb.dataset.roll) doRoll(sh, rollExpr(rb.dataset.roll, sh, d, env(sh, d)), ml(rb.dataset.rl));
    });
  }

  function doRoll(sh, expr, label) {
    if (!expr) return;
    ctx.roll(expr, label + (isMine(sh) ? '' : ' · ' + sh.name));
  }

  // ---------------- Interfaccia pubblica ----------------
  function init(c) { ctx = c; }

  // Il tavolo chiama state() a ogni stato: carica il modulo la prima volta.
  function state(v) {
    if (!v.system) return;
    if (!mod && !loading) {
      loading = LVTT.api('/api/modules/' + encodeURIComponent(v.system)).then(m => {
        mod = m;
        ctx.onModule?.(m);
      }, () => { loading = null; });
    }
    // nome, proprietario e permessi arrivano anche con lo stato
    (v.sheets || []).forEach(r => {
      const sh = sheets.get(r.id);
      if (sh && (sh.name !== r.name || sh.owner !== r.owner || sh.access !== r.access)) Object.assign(sh, r);
    });
    wins.forEach(w => update(w));
  }
  const ready = () => !!mod;

  function setAll(list) {
    sheets.clear();
    list.forEach(sh => sheets.set(sh.id, sh));
    [...wins.keys()].forEach(id => { if (!sheets.has(id)) remove(id); });
    wins.forEach(w => { w.sh = sheets.get(w.sh.id); update(w); });
    ctx.onChange?.();
  }
  function set(sh) {
    sheets.set(sh.id, sh);
    const w = wins.get(sh.id);
    if (w) { w.sh = sh; update(w); }
    ctx.onChange?.();
  }
  function remove(id) {
    sheets.delete(id);
    const w = wins.get(id);
    if (w) { w.el.remove(); wins.delete(id); ctx.onGone?.(id); }
  }
  // apre la scheda: se è staccata la porta in primo piano, altrimenti la mette nel pannello (host)
  function open(id, host) {
    const sh = sheets.get(id);
    if (!sh || !mod || !defOf(sh)) return false;
    const w = wins.get(id) || create(sh);
    update(w);
    if (w.el.classList.contains('win')) { UI.raise(w.el); return 'float'; }
    if (host && w.el.parentNode !== host) { host.replaceChildren(w.el); }
    return true;
  }
  const isFloating = id => !!wins.get(id)?.el.classList.contains('win');
  // dopo un cambio di lingua le finestre si ridisegnano
  function relabel() {
    // copia: open() rimette le finestre nella mappa mentre la si scorre
    [...wins].forEach(([id, w]) => {
      const host = w.el.parentNode, float = w.el.classList.contains('win'), style = w.el.getAttribute('style');
      w.el.remove();
      wins.delete(id);
      if (!host) return;
      const nw = create(sheets.get(id));
      update(nw);
      if (float) { detach(nw, true); nw.el.setAttribute('style', style || ''); } else host.appendChild(nw.el);
    });
  }

  // Aggiunge una riga a un elenco della scheda (dal compendio).
  function addRow(id, field, row) {
    const sh = sheets.get(id), def = sh && defOf(sh);
    if (!def || !canEdit(sh) || def.fields[field]?.type !== 'list') return false;
    const rows = (raw(sh, def, field) || []).concat([row]);
    const w = wins.get(id);
    if (w) setValue(w, field, rows);
    else {
      sh.values = Object.assign({}, sh.values, { [field]: rows });
      ctx.act('sheet.update', { id, values: { [field]: rows } }).catch(() => {});
    }
    return true;
  }
  // Scrive più campi insieme (dal compendio: "aggiungi alla scheda" di una classe).
  function setValues(id, values) {
    const sh = sheets.get(id), def = sh && defOf(sh);
    if (!def || !canEdit(sh)) return false;
    if (Object.keys(values).some(k => !def.fields[k] || def.fields[k].calc)) return false;
    sh.values = Object.assign({}, sh.values, values);
    const w = wins.get(id);
    if (w) update(w);
    ctx.act('sheet.update', { id, values }).catch(() => {});
    return true;
  }
  // valore attuale di un campo (anche il predefinito)
  function value(id, field) {
    const sh = sheets.get(id), def = sh && defOf(sh);
    return def ? raw(sh, def, field) : undefined;
  }
  // schede di un tipo che l'utente può modificare (le sue per prime)
  const editable = kind => [...sheets.values()].filter(sh => sh.kind === kind && canEdit(sh))
    .sort((a, b) => isMine(b) - isMine(a) || a.name.localeCompare(b.name));

  // ---------------- Barra delle azioni e iniziativa ----------------
  // Le azioni dichiarate dal modulo per la scheda: righe di una lista (attacchi) o tiri fissi.
  function actions(id) {
    const sh = sheets.get(id), def = sh && defOf(sh);
    if (!def || !def.actions) return [];
    const get = env(sh, def);
    return def.actions.map(g => {
      let items = [];
      if (g.list) {
        const f = def.fields[g.list], col = k => f.columns.find(c => c.key === k);
        items = (raw(sh, def, g.list) || []).map(r => {
          const cell = k => String(r[k] ?? '').trim();
          const atk = g.atk && cell(g.atk) ? rollExpr(col(g.atk).roll || '{}', sh, def, get, cell(g.atk)) : '';
          const dmg = g.dmg && cell(g.dmg) ? rollExpr(col(g.dmg).roll || '{}', sh, def, get, cell(g.dmg)) : '';
          return { name: cell(g.name) || '?', atk, dmg, atkShow: atk ? bonus(atk) : '', dmgShow: dmg, type: g.type ? cell(g.type) : '', note: g.note ? cell(g.note) : '' };
        }).filter(it => it.atk || it.dmg);
      } else {
        items = g.rolls.map(r => {
          const expr = rollExpr(r.roll, sh, def, get);
          return { name: ml(r.label), roll: expr, show: bonus(expr) };
        });
      }
      return { label: ml(g.label), items };
    }).filter(g => g.items.length);
  }
  // «1d20+3+2» → «+5»; un'altra espressione resta com'è
  function bonus(expr) {
    const m = expr.match(/^1d20((?:[+-]\d+)*)$/);
    if (!m) return expr;
    const n = (m[1].match(/[+-]\d+/g) || []).reduce((a, b) => a + +b, 0);
    return fmt(n, true);
  }
  // bonus d'iniziativa della scheda (0 se il modulo non lo dice)
  function initBonus(id) {
    const sh = sheets.get(id), def = sh && defOf(sh);
    if (!def || !def.token?.init) return 0;
    return Math.trunc(env(sh, def)(def.token.init));
  }

  const kinds = () => mod ? Object.entries(mod.sheets).map(([k, d]) => ({ kind: k, label: ml(d.label), players: !!d.players })) : [];
  const has = id => sheets.has(id);
  const name = id => sheets.get(id)?.name;

  const list = () => [...sheets.values()];
  return { init, state, ready, setAll, set, remove, open, isFloating, relabel, kinds, has, name, list, compile, rollExpr, addRow, setValues, value, editable, ml, actions, initBonus, module: () => mod };
})();
