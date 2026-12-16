// LightWebVTT — il tavolo di gioco.
'use strict';
{
  const $ = s => document.querySelector(s);
  const { t } = I18N;
  const esc = LVTT.esc;
  const code = decodeURIComponent(location.pathname.split('/')[2] || '').toUpperCase();
  const creds = LVTT.games()[code];
  if (!creds) location.replace('/p/' + encodeURIComponent(code));
  else start();

  function start() {
    // ---------------- Stato ----------------
    let V = null;            // vista ricevuta dal server
    let S = null;            // scena attiva (V.scene)
    let chat = [];
    let previewMap = null;   // impostazioni della griglia in anteprima (dialogo Griglia)
    let tool = 'move';
    let selected = null;     // id del token con la scheda rapida aperta
    let fittedScene = null;
    let drag = null;
    let pendingRender = false;
    let spaceDown = false;
    const view = { x: 0, y: 0, z: 1 };

    const stage = $('#stage'), svg = $('#map'), pop = $('#pop');
    const isGM = () => V && V.gm;
    const geom = () => previewMap || S.map;
    const players = () => V ? V.players : [];
    const player = id => players().find(p => p.id === id);

    // ---------------- Comunicazione con il server ----------------
    const base = '/api/games/' + encodeURIComponent(code);
    function act(type, data) {
      return LVTT.api(base + '/act', Object.assign({ type }, data), creds)
        .catch(e => { UI.toast(t('err.' + e.message) || t('err.error'), true); throw e; });
    }
    let es = null;
    function connect() {
      es = new EventSource(`${base}/events?pid=${encodeURIComponent(creds.pid)}&secret=${encodeURIComponent(creds.secret)}`);
      es.onopen = () => { $('#offline').hidden = true; };
      es.onerror = () => {
        if (V) $('#offline').hidden = false;
        if (es.readyState === EventSource.CLOSED) {
          // il server ha rifiutato la connessione: credenziali non più valide o partita inesistente?
          LVTT.api(base + '/me', undefined, creds).then(() => setTimeout(connect, 2000), e => {
            if (e.message === 'forbidden' || e.message === 'not_found') leave(t('err.' + e.message));
            else setTimeout(connect, 3000);
          });
        }
      };
      es.addEventListener('state', e => onState(JSON.parse(e.data)));
      es.addEventListener('chat-history', e => { chat = JSON.parse(e.data); renderChat(); });
      es.addEventListener('chat', e => addMessage(JSON.parse(e.data)));
      es.addEventListener('ping', e => showPing(JSON.parse(e.data)));
      es.addEventListener('kicked', () => leave(t('table.kicked')));
      es.addEventListener('sheets', e => SHEETS.setAll(JSON.parse(e.data)));
      es.addEventListener('sheet', e => SHEETS.set(JSON.parse(e.data)));
      es.addEventListener('sheet-gone', e => SHEETS.remove(JSON.parse(e.data)));
      // il modulo della partita è stato installato, aggiornato o rimosso: si riparte da capo
      es.addEventListener('module', () => { UI.toast(t('module.changed')); setTimeout(() => location.reload(), 1500); });
    }
    function leave(msg) {
      es?.close();
      LVTT.forget(code);
      alert(msg);
      location.href = '/';
    }

    function onState(v) {
      const first = !V;
      V = v;
      S = v.scene;
      document.body.classList.toggle('player', !v.gm);
      document.body.classList.toggle('gm', v.gm);
      if (first) {
        $('#loading').remove();
        UI.initFloats('lvtt:layout:' + (v.gm ? 'gm' : 'pl'));
        updateUnread();
      }
      const me = player(v.me);
      LVTT.remember(Object.assign({}, creds, { game: v.name, gm: v.gm, name: me?.name || creds.name }));
      document.title = v.name + ' · LightWebVTT';
      $('#game-name').textContent = v.name;
      $('#scene-name').textContent = S.name;
      $('#people').innerHTML = players().map(p =>
        `<i style="background:${esc(p.color)};color:${ink(p.color)}" class="${p.online ? '' : 'off'}" title="${esc(p.name)}${p.gm ? ' (' + t('role.gm') + ')' : ''}${p.online ? '' : ' · offline'}">${esc(initials(p.name))}</i>`).join('');
      if (v.gm) renderScenePanel();
      $('#btn-sheets').hidden = !v.system;
      SHEETS.state(v);
      if (fittedScene !== S.id) { fittedScene = S.id; fit(); }
      if (drag && drag.mode === 'token') pendingRender = true;
      else render();
    }

    // ---------------- Disegno della mappa ----------------
    const NS = 'http://www.w3.org/2000/svg';
    function initials(name) {
      const w = String(name).trim().split(/\s+/);
      return (w.length > 1 ? w[0][0] + w[1][0] : String(name).slice(0, 2)).toUpperCase();
    }
    // colore del testo leggibile su uno sfondo
    function ink(hex) {
      const n = parseInt(String(hex).slice(1), 16);
      const l = (0.299 * (n >> 16) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255;
      return l > 0.55 ? '#111' : '#fff';
    }

    function render() {
      if (!S) return;
      const m = geom(), c = m.cell, W = m.cols * c, H = m.rows * c;
      svg.setAttribute('width', W);
      svg.setAttribute('height', H);
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      $('#l-map').innerHTML = `<rect width="${W}" height="${H}" fill="#2a2d33"/>` + (m.image
        ? `<image href="/img/${esc(m.image)}" x="${-m.offX}" y="${-m.offY}" width="${m.imgW}" height="${m.imgH}" preserveAspectRatio="none"/>` : '');
      const gp = $('#grid');
      gp.setAttribute('width', c);
      gp.setAttribute('height', c);
      $('#grid-path').setAttribute('d', `M${c} 0H0V${c}`);
      $('#grid-path').setAttribute('stroke-width', Math.max(1, c / 70));
      const lg = $('#l-grid');
      lg.setAttribute('width', W);
      lg.setAttribute('height', H);
      renderDrawings();
      renderTokens();
      renderFog();
      if (selected && !S.tokens.some(tk => tk.id === selected)) closePop();
    }

    function renderDrawings() {
      const c = geom().cell;
      $('#l-draw').innerHTML = S.drawings.map(d =>
        `<path class="drawing" data-id="${esc(d.id)}" d="${pathD(d.points, c)}" fill="none" stroke="${esc(d.color)}" stroke-width="${d.width * c}" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
    }
    const pathD = (pts, c) => 'M' + pts.map(p => (p[0] * c).toFixed(1) + ' ' + (p[1] * c).toFixed(1)).join('L');

    function renderTokens() {
      const c = geom().cell;
      $('#l-tokens').innerHTML = S.tokens.map(tk => {
        const s = tk.size * c, r = s / 2;
        const showHP = tk.hpMax > 0 && (isGM() || tk.owner);
        const hp = Math.max(0, Math.min(1, tk.hp / tk.hpMax || 0));
        return `<g class="token" data-id="${esc(tk.id)}" transform="translate(${tk.x * c},${tk.y * c})" style="cursor:${canMove(tk) ? 'move' : 'pointer'}" ${tk.hidden ? 'opacity=".5"' : ''}>
          <title>${esc(tk.name)}</title>
          <circle cx="${r}" cy="${r}" r="${r * 0.92}" fill="${esc(tk.color)}" ${tk.hidden ? `stroke="#fff" stroke-width="${c / 25}" stroke-dasharray="${c / 10} ${c / 14}"` : ''}/>
          ${tk.image ? `<image href="/img/${esc(tk.image)}" width="${s}" height="${s}" clip-path="url(#clip-token)" preserveAspectRatio="xMidYMid slice"/>`
            : `<text x="${r}" y="${r}" dy=".35em" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="700" font-size="${s / 2.6}" fill="${ink(tk.color)}">${esc(initials(tk.name))}</text>`}
          ${showHP ? `<rect x="${s * .15}" y="${s - c * .1}" width="${s * .7}" height="${c * .08}" fill="#000a"/><rect x="${s * .15}" y="${s - c * .1}" width="${s * .7 * hp}" height="${c * .08}" fill="${hp > .5 ? '#5cb85c' : hp > .25 ? '#f0b429' : '#e5534b'}"/>` : ''}
          ${tk.id === selected ? `<circle cx="${r}" cy="${r}" r="${r * 0.98}" fill="none" stroke="#f0b429" stroke-width="${c / 20}"/>` : ''}
        </g>`;
      }).join('');
    }

    function renderFog() {
      const m = geom(), c = m.cell, f = S.fog;
      if (!f.on || f.cells.length !== m.cols * m.rows) { $('#l-fog').innerHTML = ''; return; }
      let out = '';
      for (let y = 0; y < m.rows; y++) {
        let x = 0;
        while (x < m.cols) {
          if (f.cells[y * m.cols + x] !== '1') { x++; continue; }
          const x0 = x;
          while (x < m.cols && f.cells[y * m.cols + x] === '1') x++;
          out += `<rect x="${x0 * c}" y="${y * c}" width="${(x - x0) * c + .5}" height="${c + .5}"/>`;
        }
      }
      // il master vede attraverso la nebbia, i giocatori no
      $('#l-fog').innerHTML = `<g fill="${isGM() ? 'url(#hatch)' : '#121417'}" shape-rendering="crispEdges">${out}</g>`;
    }

    // ---------------- Vista: spostamento e zoom ----------------
    function applyView() {
      svg.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.z})`;
      $('#zval').textContent = Math.round(view.z * 100) + '%';
    }
    function fit() {
      const m = geom(), W = m.cols * m.cell, H = m.rows * m.cell;
      view.z = Math.min(innerWidth / W, innerHeight / H) * 0.9;
      view.x = (innerWidth - W * view.z) / 2;
      view.y = (innerHeight - H * view.z) / 2;
      applyView();
    }
    function zoomAt(factor, cx, cy) {
      const z = Math.min(4, Math.max(0.05, view.z * factor));
      view.x = cx - (cx - view.x) * z / view.z;
      view.y = cy - (cy - view.y) * z / view.z;
      view.z = z;
      applyView();
    }
    function centerOn(tk) {
      const c = geom().cell;
      view.x = innerWidth / 2 - (tk.x + tk.size / 2) * c * view.z;
      view.y = innerHeight / 2 - (tk.y + tk.size / 2) * c * view.z;
      applyView();
    }
    $('#zin').onclick = () => zoomAt(1.25, innerWidth / 2, innerHeight / 2);
    $('#zout').onclick = () => zoomAt(0.8, innerWidth / 2, innerHeight / 2);
    $('#zfit').onclick = fit;
    stage.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.deltaY > 0 ? 0.9 : 1.1, e.clientX, e.clientY); }, { passive: false });

    // coordinate dello schermo → caselle della mappa
    const toCells = e => {
      const c = geom().cell;
      return { x: (e.clientX - view.x) / view.z / c, y: (e.clientY - view.y) / view.z / c };
    };
    const canMove = tk => isGM() || tk.owner === V.me;
    const tokenAt = e => { const g = e.target.closest('.token'); return g && S.tokens.find(tk => tk.id === g.dataset.id); };

    // ---------------- Strumenti ----------------
    const fx = $('#l-fx');
    function setTool(name) {
      if (!isGM() && (name === 'fog' || name === 'token')) return;
      tool = name;
      stage.className = 'stage tool-' + name;
      document.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === name));
      UI.showHint(t('hint.' + name));
    }
    document.querySelectorAll('[data-tool]').forEach(b => { b.onclick = () => setTool(b.dataset.tool); });

    stage.addEventListener('contextmenu', e => e.preventDefault());
    stage.addEventListener('pointerdown', e => {
      if (!S || e.target.closest('.token-pop')) return;
      e.preventDefault(); // niente selezione di testo durante i trascinamenti
      document.activeElement?.blur?.(); // un click sulla mappa riattiva le scorciatoie da tastiera
      UI.closeMenu();
      const tk = tokenAt(e);
      if (tk?.id !== selected) closePop();
      stage.setPointerCapture(e.pointerId);
      const p = toCells(e);
      const pan = e.button === 1 || e.button === 2 || spaceDown || (tool === 'move' && !tk);
      if (pan) { drag = { mode: 'pan', sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y }; return; }
      if (e.button !== 0) return;
      const m = geom();
      switch (tool) {
        case 'move':
          drag = { mode: 'token', tk, sx: e.clientX, sy: e.clientY, moved: false, el: e.target.closest('.token') };
          break;
        case 'ruler': {
          const a = { x: Math.floor(p.x) + .5, y: Math.floor(p.y) + .5 };
          drag = { mode: 'ruler', a };
          break;
        }
        case 'draw':
          drag = { mode: 'draw', pts: [[p.x, p.y]] };
          drag.el = document.createElementNS(NS, 'path');
          drag.el.setAttribute('fill', 'none');
          drag.el.setAttribute('stroke', player(V.me)?.color || '#fff');
          drag.el.setAttribute('stroke-width', 0.08 * m.cell);
          drag.el.setAttribute('stroke-linecap', 'round');
          fx.appendChild(drag.el);
          break;
        case 'ping':
          act('ping', { px: p.x, py: p.y }).catch(() => {});
          break;
        case 'erase': {
          const d = e.target.closest('.drawing');
          if (d) act('draw.delete', { id: d.dataset.id }).catch(() => {});
          break;
        }
        case 'fog':
          drag = { mode: 'fog', a: { x: Math.floor(p.x), y: Math.floor(p.y) }, cover: e.shiftKey };
          drag.el = document.createElementNS(NS, 'rect');
          drag.el.setAttribute('fill', drag.cover ? '#000a' : '#f0b42955');
          drag.el.setAttribute('stroke', '#f0b429');
          drag.el.setAttribute('stroke-width', m.cell / 20);
          fx.appendChild(drag.el);
          updateFogRect(p);
          break;
        case 'token':
          tokenDialog(null, { x: Math.floor(p.x), y: Math.floor(p.y) });
          break;
      }
    });

    stage.addEventListener('pointermove', e => {
      if (!drag) return;
      const p = toCells(e), c = geom().cell;
      switch (drag.mode) {
        case 'pan':
          view.x = drag.vx + e.clientX - drag.sx;
          view.y = drag.vy + e.clientY - drag.sy;
          applyView();
          break;
        case 'token': {
          if (!drag.tk || !canMove(drag.tk)) return;
          const dx = (e.clientX - drag.sx) / view.z, dy = (e.clientY - drag.sy) / view.z;
          if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
          if (drag.moved) drag.el.setAttribute('transform', `translate(${drag.tk.x * c + dx},${drag.tk.y * c + dy})`);
          break;
        }
        case 'ruler': {
          const b = { x: Math.floor(p.x) + .5, y: Math.floor(p.y) + .5 };
          const n = Math.max(Math.abs(b.x - drag.a.x), Math.abs(b.y - drag.a.y));
          const m = geom();
          const dist = Math.round(n * m.scale * 100) / 100;
          const lx = (drag.a.x + b.x) / 2 * c, ly = (drag.a.y + b.y) / 2 * c;
          const label = `${n} ${t('ruler.cells')} · ${dist.toLocaleString(I18N.lang)} ${m.unit}`;
          fx.innerHTML = `<line x1="${drag.a.x * c}" y1="${drag.a.y * c}" x2="${b.x * c}" y2="${b.y * c}" stroke="#f0b429" stroke-width="${c / 16}" stroke-dasharray="${c / 6} ${c / 8}"/>
            <circle cx="${b.x * c}" cy="${b.y * c}" r="${c / 8}" fill="#f0b429"/>
            <g transform="translate(${lx},${ly}) scale(${1 / view.z})"><rect x="-58" y="-14" width="116" height="26" rx="4" fill="#121417"/>
            <text text-anchor="middle" y="4" fill="#f0b429" font-size="13" font-family="system-ui,sans-serif">${esc(label)}</text></g>`;
          break;
        }
        case 'draw': {
          const last = drag.pts[drag.pts.length - 1];
          if (Math.hypot(p.x - last[0], p.y - last[1]) > 0.04 && drag.pts.length < 2000) {
            drag.pts.push([p.x, p.y]);
            drag.el.setAttribute('d', pathD(drag.pts, c));
          }
          break;
        }
        case 'fog':
          updateFogRect(p);
          break;
      }
    });

    function fogBox(p, d = drag) {
      const b = { x: Math.floor(p.x), y: Math.floor(p.y) }, a = d.a;
      return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x) + 1, h: Math.abs(a.y - b.y) + 1 };
    }
    function updateFogRect(p) {
      const r = fogBox(p), c = geom().cell;
      drag.el.setAttribute('x', r.x * c);
      drag.el.setAttribute('y', r.y * c);
      drag.el.setAttribute('width', r.w * c);
      drag.el.setAttribute('height', r.h * c);
    }

    // gesto interrotto dal sistema: si annulla senza inviare nulla
    stage.addEventListener('pointercancel', () => {
      if (drag?.el && drag.mode !== 'token') drag.el.remove();
      if (drag?.mode === 'ruler') fx.innerHTML = '';
      drag = null;
      render();
    });

    stage.addEventListener('pointerup', e => {
      const d = drag;
      drag = null;
      if (!d) return;
      const c = geom().cell;
      switch (d.mode) {
        case 'token':
          if (!d.tk) break;
          if (d.moved) {
            const tk = d.tk;
            const x = Math.round(tk.x + (e.clientX - d.sx) / view.z / c);
            const y = Math.round(tk.y + (e.clientY - d.sy) / view.z / c);
            const m = geom();
            tk.x = Math.max(0, Math.min(m.cols - tk.size, x)); // subito, senza aspettare il server
            tk.y = Math.max(0, Math.min(m.rows - tk.size, y));
            act('token.update', { id: tk.id, x: tk.x, y: tk.y }).catch(() => {});
            render();
          } else openPop(d.tk, e);
          break;
        case 'ruler':
          fx.innerHTML = '';
          break;
        case 'draw':
          d.el.remove();
          if (d.pts.length > 1) {
            const pts = d.pts.map(p => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100]);
            S.drawings.push({ id: 'tmp', color: player(V.me)?.color || '#fff', width: 0.08, points: pts });
            renderDrawings();
            act('draw.add', { points: pts }).catch(() => { S.drawings = S.drawings.filter(x => x.id !== 'tmp'); renderDrawings(); });
          }
          break;
        case 'fog': {
          d.el.remove();
          const r = fogBox(toCells(e), d);
          act('fog.rect', { x: r.x, y: r.y, w: r.w, h: r.h, cover: d.cover || e.shiftKey }).catch(() => {});
          break;
        }
      }
      if (pendingRender) { pendingRender = false; render(); }
    });

    function showPing(p) {
      const c = geom().cell, g = document.createElementNS(NS, 'g');
      const r = c * 1.2;
      g.innerHTML = `<circle cx="${p.x * c}" cy="${p.y * c}" r="${r}" fill="none" stroke="${esc(p.color)}" stroke-width="${c / 10}">
          <animate attributeName="r" values="${c / 6};${r}" dur="0.9s" repeatCount="3"/>
          <animate attributeName="opacity" values="1;0" dur="0.9s" repeatCount="3"/></circle>
        <g transform="translate(${p.x * c},${p.y * c - c * .5}) scale(${1 / view.z})"><text text-anchor="middle" fill="#fff" stroke="#000" stroke-width="3" paint-order="stroke" font-size="13" font-family="system-ui,sans-serif">${esc(p.name)}</text></g>`;
      fx.appendChild(g);
      setTimeout(() => g.remove(), 2700);
    }

    // ---------------- Scheda rapida del token ----------------
    function openPop(tk, e) {
      selected = tk.id;
      const own = tk.owner && player(tk.owner);
      const editHP = isGM() || tk.owner === V.me;
      const showHP = tk.hpMax > 0 && (isGM() || tk.owner);
      pop.innerHTML =
        `<div class="row"><b style="flex:1;overflow:hidden;text-overflow:ellipsis">${esc(tk.name)}</b><small style="color:var(--muted)">${own ? esc(own.name) : t('token.npc')}</small></div>` +
        (showHP ? `<div class="row" style="margin-top:8px">${t('token.hp')} <div class="hp"><b style="width:${Math.max(0, Math.min(100, 100 * tk.hp / tk.hpMax))}%"></b></div>` +
          (editHP ? `<input id="pop-hp" value="${tk.hp}" inputmode="numeric" title="${t('token.hpHelp')}"> / ${tk.hpMax}` : `${tk.hp}/${tk.hpMax}`) + `</div>` : '') +
        sheetActs(tk) +
        (isGM() ? `<div class="acts"><button data-a="edit">${t('token.edit')}</button><button data-a="hide">${t(tk.hidden ? 'token.show' : 'token.hide')}</button><button data-a="del" class="danger">${t('token.delete')}</button></div>` : '');
      pop.hidden = false;
      pop.style.left = Math.min(e.clientX + 14, innerWidth - 220) + 'px';
      pop.style.top = Math.min(e.clientY + 14, innerHeight - 120) + 'px';
      const hpIn = $('#pop-hp');
      if (hpIn) hpIn.onkeydown = ev => {
        if (ev.key !== 'Enter') return;
        // "12" imposta, "-5" o "+3" sottrae/aggiunge
        const v = hpIn.value.trim();
        const n = parseInt(v, 10);
        if (isNaN(n)) return;
        const hp = /^[+-]/.test(v) ? tk.hp + n : n;
        act('token.update', { id: tk.id, hp }).then(closePop, () => {});
      };
      pop.onclick = ev => {
        const a = ev.target.dataset.a;
        if (a === 'edit') { closePop(); tokenDialog(tk); }
        if (a === 'sheet') { closePop(); SHEETS.open(tk.sheet); }
        if (a === 'newsheet') { closePop(); newSheet(ev.target.dataset.kind, tk); }
        if (a === 'hide') act('token.update', { id: tk.id, hidden: !tk.hidden }).then(closePop, () => {});
        if (a === 'del' && confirm(t('token.deleteConfirm', { name: tk.name }))) act('token.delete', { id: tk.id }).then(closePop, () => {});
      };
      renderTokens();
    }
    // pulsanti della scheda nel popup del token: apri la scheda collegata, oppure creane una
    function sheetActs(tk) {
      if (!V.system || !SHEETS.ready()) return '';
      if (tk.sheet && SHEETS.has(tk.sheet)) return `<div class="acts"><button data-a="sheet">${t('token.openSheet')}</button></div>`;
      if (tk.sheet || !(isGM() || tk.owner === V.me)) return '';
      const kinds = SHEETS.kinds().filter(k => isGM() || k.players);
      return kinds.length ? `<div class="acts">${kinds.map(k => `<button data-a="newsheet" data-kind="${esc(k.kind)}">${esc(t('sheet.newFor', { kind: k.label }))}</button>`).join('')}</div>` : '';
    }

    function closePop() {
      if (!selected && pop.hidden) return;
      selected = null;
      pop.hidden = true;
      if (S) renderTokens();
    }

    // ---------------- Caricamento immagini ----------------
    function pickImage() {
      return new Promise((resolve, reject) => {
        const input = $('#file');
        input.value = '';
        input.onchange = async () => {
          input.blur();
          const f = input.files[0];
          if (!f) return reject(new Error('cancel'));
          UI.toast(t('upload.wait'));
          try {
            const r = await LVTT.api(base + '/upload', f, creds, true);
            const img = new Image();
            img.onload = () => resolve({ file: r.file, w: img.naturalWidth, h: img.naturalHeight });
            img.onerror = () => reject(new Error('bad_input'));
            img.src = '/img/' + r.file;
          } catch (e) { UI.toast(t('err.' + e.message) || t('err.error'), true); reject(e); }
        };
        input.click();
      });
    }

    // ---------------- Dialoghi ----------------
    const opt = (v, label, sel) => `<option value="${esc(v)}" ${sel ? 'selected' : ''}>${esc(label)}</option>`;

    function tokenDialog(tk, pos) {
      const isNew = !tk;
      tk = tk || { name: '', color: ['#5cb85c', '#5b9bd5', '#e5534b', '#9b7fc4', '#e58a3a', '#3bb3a8'][S.tokens.length % 6], size: 1, hp: 0, hpMax: 0, owner: '', hidden: false, image: '' };
      let image = tk.image || '';
      const d = UI.dialog(`
        <h3>${t(isNew ? 'token.new' : 'token.editTitle')}</h3>
        <label>${t('token.name')}</label><input name="name" maxlength="60" value="${esc(tk.name)}" required>
        <div class="row2">
          <div><label>${t('token.color')}</label><input name="color" type="color" value="${esc(tk.color)}"></div>
          <div><label>${t('token.size')}</label><select name="size">${[1, 2, 3, 4].map(n => opt(n, t('token.size' + n), n === tk.size)).join('')}</select></div>
        </div>
        <div class="row2">
          <div><label>${t('token.hp')}</label><input name="hp" type="number" value="${tk.hp}"></div>
          <div><label>${t('token.hpMax')}</label><input name="hpMax" type="number" min="0" value="${tk.hpMax}"></div>
        </div>
        <label>${t('token.owner')}</label>
        <select name="owner">${opt('', t('token.noOwner'), !tk.owner)}${players().filter(p => !p.gm).map(p => opt(p.id, p.name, p.id === tk.owner)).join('')}</select>
        ${V.system && SHEETS.ready() ? `<label>${t('token.sheet')}</label>
        <select name="sheet">${opt('', t('token.noSheet'), !tk.sheet)}${V.sheets.map(sh => opt(sh.id, sh.name, sh.id === tk.sheet)).join('')}</select>` : ''}
        <label>${t('token.image')}</label>
        <div class="row2"><button type="button" data-img>${t('token.upload')}</button><button type="button" data-noimg>${t('token.noImage')}</button></div>
        <p data-imgname>${image ? t('token.hasImage') : t('token.initials')}</p>
        <label class="check"><input type="checkbox" name="hidden" ${tk.hidden ? 'checked' : ''}>${t('token.hiddenLabel')}</label>
        <div class="acts">${isNew ? '' : `<button data-del class="danger left" type="button">${t('token.delete')}</button>`}<button data-cancel>${t('ui.cancel')}</button><button class="primary">${t('ui.save')}</button></div>`,
      f => {
        const data = {
          name: f.name.value, color: f.color.value, size: +f.size.value, hp: parseInt(f.hp.value, 10) || 0,
          hpMax: parseInt(f.hpMax.value, 10) || 0, owner: f.owner.value, hidden: f.hidden.checked, image,
        };
        if (f.sheet && f.sheet.value !== (tk.sheet || '')) data.sheet = f.sheet.value;
        if (isNew) return act('token.add', Object.assign(data, pos)).then(() => true, () => false);
        return act('token.update', Object.assign(data, { id: tk.id })).then(() => true, () => false);
      });
      const f = d.form;
      f.querySelector('[data-img]').onclick = () => pickImage().then(r => { image = r.file; f.querySelector('[data-imgname]').textContent = t('token.hasImage'); }, () => {});
      f.querySelector('[data-noimg]').onclick = () => { image = ''; f.querySelector('[data-imgname]').textContent = t('token.initials'); };
      const del = f.querySelector('[data-del]');
      if (del) del.onclick = () => { if (confirm(t('token.deleteConfirm', { name: tk.name }))) act('token.delete', { id: tk.id }).then(d.close, () => {}); };
    }

    // Griglia e mappa, con anteprima dal vivo mentre si cambiano i valori.
    function mapDialog(newImage) {
      const m = Object.assign({}, S.map, newImage ? { image: newImage.file, imgW: newImage.w, imgH: newImage.h, offX: 0, offY: 0 } : {});
      const img = !!m.image;
      const d = UI.dialog(`
        <h3>${t('map.title')}</h3>
        <p>${t(img ? 'map.helpImage' : 'map.helpBlank')}</p>
        ${img ? `<div class="row2">
            <div><label>${t('map.cell')}</label><input name="cell" type="number" min="10" max="1000" value="${m.cell}" required></div>
            <div><label>${t('map.size')}</label><input name="sizeinfo" disabled></div></div>
          <div class="row2">
            <div><label>${t('map.offX')}</label><input name="offX" type="number" value="${m.offX}"></div>
            <div><label>${t('map.offY')}</label><input name="offY" type="number" value="${m.offY}"></div></div>`
        : `<div class="row2">
            <div><label>${t('map.cols')}</label><input name="cols" type="number" min="1" max="300" value="${m.cols}" required></div>
            <div><label>${t('map.rows')}</label><input name="rows" type="number" min="1" max="300" value="${m.rows}" required></div></div>`}
        <div class="row2">
          <div><label>${t('map.scale')}</label><input name="scale" type="number" min="0.01" step="any" value="${m.scale}" required></div>
          <div><label>${t('map.unit')}</label><input name="unit" maxlength="8" value="${esc(m.unit)}"></div>
        </div>
        <p>${t('map.fogReset')}</p>
        <div class="acts">${img ? `<button type="button" data-noimg class="left">${t('map.removeImage')}</button>` : ''}<button data-cancel>${t('ui.cancel')}</button><button class="primary">${t('ui.save')}</button></div>`,
      () => act('scene.map', { map: read() }).then(() => true, () => false),
      () => { previewMap = null; render(); }, true);
      const f = d.form;
      function read() {
        const r = Object.assign({}, m, { scale: parseFloat(f.scale.value) || 1.5, unit: f.unit.value });
        if (img) {
          r.cell = Math.max(10, parseInt(f.cell.value, 10) || 70);
          r.offX = Math.max(-r.cell, Math.min(r.cell, parseInt(f.offX.value, 10) || 0));
          r.offY = Math.max(-r.cell, Math.min(r.cell, parseInt(f.offY.value, 10) || 0));
          r.cols = Math.ceil((r.imgW - r.offX) / r.cell);
          r.rows = Math.ceil((r.imgH - r.offY) / r.cell);
          f.sizeinfo.value = `${r.cols} × ${r.rows}`;
        } else {
          r.cols = Math.max(1, Math.min(300, parseInt(f.cols.value, 10) || 1));
          r.rows = Math.max(1, Math.min(300, parseInt(f.rows.value, 10) || 1));
        }
        return r;
      }
      const preview = () => { previewMap = read(); render(); };
      f.oninput = preview;
      preview();
      if (newImage) fit();
      const noimg = f.querySelector('[data-noimg]');
      if (noimg) noimg.onclick = () => {
        act('scene.map', { map: Object.assign({}, m, { image: '', imgW: 0, imgH: 0, offX: 0, offY: 0, cell: 70 }) }).then(d.close, () => {});
      };
    }

    function uploadMap() {
      pickImage().then(r => mapDialog(r), () => {});
    }

    function textDialog(title, value, onSave) {
      UI.dialog(`<h3>${esc(title)}</h3><input name="v" maxlength="60" value="${esc(value)}" required>
        <div class="acts"><button data-cancel>${t('ui.cancel')}</button><button class="primary">${t('ui.save')}</button></div>`,
      f => onSave(f.v.value).then(() => true, () => false));
    }

    function meDialog() {
      const me = player(V.me);
      UI.dialog(`<h3>${t('me.title')}</h3>
        <label>${t('join.name')}</label><input name="name" maxlength="60" value="${esc(me.name)}" required>
        <label>${t('me.color')}</label><input name="color" type="color" value="${esc(me.color)}">
        <div class="acts"><button data-cancel>${t('ui.cancel')}</button><button class="primary">${t('ui.save')}</button></div>`,
      f => act('player.update', { name: f.name.value, color: f.color.value }).then(() => true, () => false));
    }

    // ---------------- Menu ----------------
    function copyInvite() {
      const url = location.origin + '/p/' + code;
      const done = () => UI.toast(t('menu.copied', { url }));
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(url).then(done, () => prompt(t('menu.copyThis'), url));
      else prompt(t('menu.copyThis'), url);
    }
    $('#btn-menu').onclick = e => UI.openMenu(e.currentTarget, [
      { label: t('menu.invite'), act: copyInvite },
      { label: t('menu.me'), act: meDialog },
      ...(isGM() ? [{ label: t('menu.renameGame'), act: () => textDialog(t('menu.renameGame'), V.name, v => act('game.rename', { name: v })) }] : []),
      { label: t(isGM() ? 'menu.clearAll' : 'menu.clearMine'), act: () => confirm(t(isGM() ? 'menu.clearAllConfirm' : 'menu.clearMineConfirm')) && act('draw.clear').catch(() => {}) },
      { sep: true },
      { label: 'Italiano', on: I18N.lang === 'it', act: () => setLang('it') },
      { label: 'English', on: I18N.lang === 'en', act: () => setLang('en') },
      { sep: true },
      { label: t('menu.resetLayout'), act: UI.resetLayout },
      { label: t('menu.exit'), act: () => { location.href = '/'; } },
    ]);
    $('#btn-scene').onclick = e => {
      if (!isGM()) return;
      UI.openMenu(e.currentTarget, [
        ...V.scenes.map(s => ({ label: s.name, on: s.id === S.id, act: () => act('scene.switch', { id: s.id }).catch(() => {}) })),
        { sep: true },
        { label: t('scene.new'), act: newScene },
      ]);
    };
    const newScene = () => textDialog(t('scene.new'), '', v => act('scene.add', { name: v }));

    // ---------------- Schede (dal modulo della partita) ----------------
    function sheetsMenu(anchor) {
      if (!V?.system) return;
      if (!SHEETS.ready()) return UI.toast(t('sheet.loading'));
      const list = V.sheets.map(sh => ({
        label: sh.name + (sh.owner === V.me ? '' : sh.owner && player(sh.owner) ? ' · ' + player(sh.owner).name : '') +
          (isGM() || sh.owner === V.me || sh.access === 'edit' ? '' : ' · ' + t('sheet.readonly')),
        act: () => SHEETS.open(sh.id),
      }));
      const kinds = SHEETS.kinds().filter(k => isGM() || k.players);
      UI.openMenu(anchor, [
        ...(list.length ? list : [{ label: t('sheet.none') }]),
        ...(kinds.length ? [{ sep: true }] : []),
        ...kinds.map(k => ({ label: t('sheet.new', { kind: k.label }), act: () => newSheet(k.kind) })),
      ]);
    }
    function newSheet(kind, tk) {
      const k = SHEETS.kinds().find(x => x.kind === kind);
      textDialog(t('sheet.new', { kind: k ? k.label : kind }), tk ? tk.name : (isGM() ? '' : player(V.me)?.name || ''), name =>
        act('sheet.add', { kind, name, token: tk ? tk.id : '' }).then(r => {
          // la scheda arriva subito dopo con l'evento "sheet": la apriamo appena c'è
          const tryOpen = (n = 0) => { if (!SHEETS.open(r.id) && n < 20) setTimeout(() => tryOpen(n + 1), 100); };
          tryOpen();
        }));
    }
    $('#btn-sheets').onclick = e => sheetsMenu(e.currentTarget);

    function setLang(l) {
      I18N.set(l);
      if (V) onState(V);
      renderChat();
      SHEETS.relabel();
      COMP.relabel();
    }

    // ---------------- Finestra Scena (master) ----------------
    function renderScenePanel() {
      const m = S.map;
      const sceneItems = V.scenes.map(s => `
        <div class="item ${s.id === S.id ? 'cur' : ''}"><span class="t" data-a="switch" data-id="${esc(s.id)}" style="cursor:pointer">${esc(s.name)}${s.id === S.id ? ` <small>· ${t('scene.active')}</small>` : ''}</span>
          <span class="acts"><button class="ico-btn" data-a="rename" data-id="${esc(s.id)}" title="${t('scene.rename')}"><svg class="ic" viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg></button>${V.scenes.length > 1 ? `<button class="ico-btn" data-a="delscene" data-id="${esc(s.id)}" title="${t('scene.delete')}">×</button>` : ''}</span></div>`).join('');
      const tokenItems = S.tokens.map(tk => `
        <div class="item"><span class="dot" style="background:${esc(tk.color)};color:${ink(tk.color)}">${esc(initials(tk.name))}</span>
          <span class="t" data-a="center" data-id="${esc(tk.id)}" style="cursor:pointer">${esc(tk.name)} ${tk.hpMax ? `<small>· ${tk.hp}/${tk.hpMax}</small>` : ''}${tk.owner && player(tk.owner) ? ` <small>· ${esc(player(tk.owner).name)}</small>` : ''}</span>
          <span class="acts"><button class="ico-btn ${tk.hidden ? 'off' : ''}" data-a="vis" data-id="${esc(tk.id)}" title="${t(tk.hidden ? 'token.show' : 'token.hide')}"><svg class="ic" viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg></button><button class="ico-btn" data-a="edittok" data-id="${esc(tk.id)}" title="${t('token.edit')}"><svg class="ic" viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg></button></span></div>`).join('');
      const playerItems = players().map(p => `
        <div class="item"><span class="dot" style="background:${esc(p.color)};color:${ink(p.color)}">${esc(initials(p.name))}</span>
          <span class="t">${esc(p.name)} <small>· ${p.gm ? t('role.gm') : t(p.online ? 'player.online' : 'player.offline')}</small></span>
          ${p.gm ? '' : `<button class="ico-btn" data-a="kick" data-id="${esc(p.id)}" title="${t('player.kick')}">×</button>`}</div>`).join('');
      $('#scene-panel').innerHTML = `
        <h4>${t('scene.scenes')}</h4>${sceneItems}
        <button class="add" data-a="newscene">${t('scene.new')}</button>
        <h4>${t('scene.map')}</h4>
        <div class="item"><span class="t">${m.image ? t('map.image') : t('map.noImage')}<br><small>${m.cols} × ${m.rows} · 1 ${t('ruler.cell')} = ${m.scale.toLocaleString(I18N.lang)} ${esc(m.unit)}</small></span></div>
        <div class="row"><button data-a="upload">${t('map.upload')}</button><button data-a="grid">${t('map.grid')}</button></div>
        <h4>${t('scene.fog')}</h4>
        <div class="row"><button data-a="fogtoggle" class="${S.fog.on ? 'primary' : ''}">${t(S.fog.on ? 'fog.on' : 'fog.off')}</button><button data-a="fogcover">${t('fog.coverAll')}</button><button data-a="fogreveal">${t('fog.revealAll')}</button></div>
        <h4>${t('scene.tokens')}</h4>${tokenItems || `<div class="item"><small>${t('scene.noTokens')}</small></div>`}
        <button class="add" data-a="addtok">${t('scene.addToken')}</button>
        <h4>${t('scene.players')}</h4>${playerItems}`;
    }
    $('#scene-panel').onclick = e => {
      const el = e.target.closest('[data-a]');
      if (!el) return;
      const id = el.dataset.id, tk = S.tokens.find(x => x.id === id);
      const none = () => {};
      switch (el.dataset.a) {
        case 'switch': act('scene.switch', { id }).catch(none); break;
        case 'rename': textDialog(t('scene.rename'), V.scenes.find(s => s.id === id).name, v => act('scene.rename', { id, name: v })); break;
        case 'delscene': if (confirm(t('scene.deleteConfirm'))) act('scene.delete', { id }).catch(none); break;
        case 'newscene': newScene(); break;
        case 'upload': uploadMap(); break;
        case 'grid': mapDialog(); break;
        case 'fogtoggle': act('fog.toggle', { on: !S.fog.on }).catch(none); break;
        case 'fogcover': act('fog.all', { cover: true }).catch(none); break;
        case 'fogreveal': act('fog.all', { cover: false }).catch(none); break;
        case 'center': centerOn(tk); break;
        case 'vis': act('token.update', { id, hidden: !tk.hidden }).catch(none); break;
        case 'edittok': tokenDialog(tk); break;
        case 'addtok': setTool('token'); break;
        case 'kick': if (confirm(t('player.kickConfirm', { name: player(id).name }))) act('player.kick', { id }).catch(none); break;
      }
    };

    // ---------------- Chat e dadi ----------------
    const log = $('#log');
    let unread = 0;
    function msgHTML(m) {
      const who = `<b style="color:${esc(m.color)}">${esc(m.author)}</b>`;
      if (!m.roll) return `<div class="msg"><span class="who" style="color:${esc(m.color)}">${esc(m.author)}</span><span class="txt">${COMP.links(esc(m.text))}</span></div>`;
      const r = m.roll;
      const det = r.parts.map((p, i) => {
        const sign = p.sign < 0 ? '− ' : i ? '+ ' : '';
        if (!p.count) return sign + p.value;
        const dice = p.results.map((v, j) => p.dropped && p.dropped[j] ? `<span class="dropped">${v}</span>` : v).join(', ');
        return `${sign}[${dice}]`;
      }).join(' ');
      return `<div class="roll ${m.secret ? 'secret' : ''}"><span class="res">${r.total}</span>${who}${r.label ? ` <span class="label">· ${esc(r.label)}</span>` : ''}${m.secret ? ` <span class="label">· ${t('chat.secret')}</span>` : ''}
        <div class="det">${esc(r.expr)} → ${det}</div></div>`;
    }
    function renderChat() {
      log.innerHTML = chat.length ? chat.map(msgHTML).join('') : `<div class="msg"><span class="who">LightWebVTT</span>${t('chat.welcome')}</div>`;
      log.scrollTop = log.scrollHeight;
    }
    function addMessage(m) {
      if (!chat.length) log.innerHTML = '';
      chat.push(m);
      if (chat.length > 300) chat.shift();
      const stick = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
      log.insertAdjacentHTML('beforeend', msgHTML(m));
      if (stick || m.authorId === V?.me) log.scrollTop = log.scrollHeight;
      const w = $('#win-chat');
      if ((w.hidden || w.classList.contains('min')) && m.authorId !== V?.me) { unread++; updateUnread(); }
    }
    function updateUnread() {
      const u = $('#unread');
      u.textContent = unread > 99 ? '99+' : unread;
      u.hidden = !unread;
    }
    UI.onWin((w, show) => { if (w.id === 'win-chat' && show) { unread = 0; updateUnread(); log.scrollTop = log.scrollHeight; } });
    $('#win-chat [data-min]').addEventListener('click', () => { if (!$('#win-chat').classList.contains('min')) { unread = 0; updateUnread(); } });

    $('#say').onsubmit = e => {
      e.preventDefault();
      const input = $('#say-in'), text = input.value.trim();
      if (!text) return;
      input.value = '';
      act('chat', { text }).catch(() => { if (!input.value) input.value = text; });
    };
    $('#dice').onclick = e => {
      const b = e.target.closest('button');
      if (b) act('chat', { text: (e.shiftKey && isGM() ? '/gr 1' : '/r 1') + b.textContent }).catch(() => {});
    };

    // ---------------- Tastiera ----------------
    const keys = { v: 'move', m: 'ruler', d: 'draw', p: 'ping', e: 'erase', f: 'fog', t: 'token' };
    addEventListener('keydown', e => {
      if (e.target.closest?.('input:not([type=file]):not([type=checkbox]), select, textarea') || document.querySelector('.dialog') || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === ' ') { spaceDown = true; e.preventDefault(); return; }
      if (k === 'escape') { closePop(); UI.closeMenu(); return; }
      if (keys[k]) setTool(keys[k]);
      if (k === 'c') UI.showWin($('#win-chat'), $('#win-chat').hidden);
      if (k === 's' && isGM()) UI.showWin($('#win-scene'), $('#win-scene').hidden);
      if (k === 'k') sheetsMenu($('#btn-sheets'));
      if (k === 'l') COMP.toggle();
      if (k === 'enter') { UI.showWin($('#win-chat'), true); $('#say-in').focus(); e.preventDefault(); }
    });
    addEventListener('keyup', e => { if (e.key === ' ') spaceDown = false; });

    const roll = (expr, label) => act('chat', { text: `/r ${expr} # ${label}` }).catch(() => {});
    SHEETS.init({ act, me: () => V?.me, isGM, players, roll, onModule: m => COMP.setModule(m) });
    // centro della vista, in caselle: lì il compendio mette i mostri
    const center = () => {
      const c = geom().cell;
      return { x: Math.max(0, Math.floor((innerWidth / 2 - view.x) / view.z / c)), y: Math.max(0, Math.floor((innerHeight / 2 - view.y) / view.z / c)) };
    };
    COMP.init({ act, isGM, roll, center });
    I18N.apply();
    renderChat();
    connect();
  }
}
