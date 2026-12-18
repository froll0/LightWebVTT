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
    let fogCover = false;    // nebbia: copri invece di scoprire
    let popId = null;        // token con il riquadro aperto
    let sel = new Set();     // token selezionati
    let fittedScene = null;
    let drag = null;
    let pendingRender = false;
    let spaceDown = false;
    let tab = 'chat';
    let compOn = false;
    let curSheet = null;     // scheda aperta nel pannello
    let lastTurn = null;
    let emptyOff = {};       // scene in cui il master ha chiuso il riquadro «scena vuota»
    const rulers = {};       // righelli degli altri: id → {color, name, points, at}
    const view = { x: 0, y: 0, z: 1 };

    const stage = $('#stage'), svg = $('#map'), pop = $('#pop');
    const isGM = () => V && V.gm;
    const geom = () => previewMap || S.map;
    const players = () => V ? V.players : [];
    const player = id => players().find(p => p.id === id);
    const token = id => S && S.tokens.find(tk => tk.id === rid(id));
    const canMove = tk => isGM() || (tk.owner && tk.owner === V.me);
    const none = () => {};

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
      es.addEventListener('ruler', e => onRuler(JSON.parse(e.data)));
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
        UI.initLayout('lvtt:layout2:' + (v.gm ? 'gm' : 'pl'), ['game', 'rail', 'people', 'zoom', 'ribbon', 'ctx', 'actbar', 'panel']);
      }
      const me = player(v.me);
      LVTT.remember(Object.assign({}, creds, { game: v.name, gm: v.gm, name: me?.name || creds.name }));
      document.title = v.name + ' · LightWebVTT';
      $('#game-name').textContent = v.name;
      $('#scene-name').textContent = S.name;
      $('#people-list').innerHTML = players().map(p =>
        `<i style="background:${esc(p.color)};color:${ink(p.color)}" class="${p.online ? '' : 'off'} ${p.id === v.me ? 'me' : ''}" title="${esc(p.name)}${p.gm ? ' (' + t('role.gm') + ')' : ''}${p.online ? '' : ' · offline'}">${esc(initials(p.name))}</i>`).join('');
      // la selezione perde i token che non ci sono più
      sel.forEach(id => { if (!token(id)) sel.delete(id); });
      SHEETS.state(v);
      renderTabs();
      if (v.gm && tab === 'scene') renderScenePanel();
      if (tab === 'sheets') renderSheets();
      renderFight();
      renderEmpty();
      if (fittedScene !== S.id) { fittedScene = S.id; fit(); }
      if (drag && (drag.mode === 'token' || drag.mode === 'group')) pendingRender = true;
      else render();
      // «Tocca a te»: il turno è passato a un mio token
      const f = S.fight;
      const turn = f.on ? f.turn : null;
      if (turn !== lastTurn) {
        const tk = token(turn);
        if (!first && tk && tk.owner === v.me && !v.gm) UI.toast(t('fight.yourTurn'), false, { cls: 'turn', ms: 2600 });
        lastTurn = turn;
      }
      if (popId) { const tk = token(popId); if (!tk) closePop(); else if (!pop.contains(document.activeElement)) fillPop(tk); }
      bars();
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
      return l > 0.55 ? '#141822' : '#fff';
    }
    const avatar = (color, name, cls = '') => `<span class="avatar ${cls}" style="background:${esc(color)};color:${ink(color)}">${esc(initials(name))}</span>`;
    const hpColor = f => f > .5 ? '#5cb867' : f > .25 ? '#f4b544' : '#e2604f';

    function render() {
      if (!S) return;
      const m = geom(), c = m.cell, W = m.cols * c, H = m.rows * c;
      svg.setAttribute('width', W);
      svg.setAttribute('height', H);
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      $('#l-map').innerHTML = `<rect width="${W}" height="${H}" fill="#232937"/>` + (m.image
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
      renderRulers();
    }

    function renderDrawings() {
      const c = geom().cell;
      $('#l-draw').innerHTML = S.drawings.map(d =>
        `<path class="drawing" data-id="${esc(d.id)}" d="${pathD(d.points, c)}" fill="none" stroke="${esc(d.color)}" stroke-width="${d.width * c}" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
    }
    const pathD = (pts, c) => 'M' + pts.map(p => (p[0] * c).toFixed(1) + ' ' + (p[1] * c).toFixed(1)).join('L');

    // Il token è una moneta: bordo scuro, colore o immagine, anello dei punti ferita,
    // doppio anello color lanterna per chi ha il turno, tondini delle condizioni.
    function tokenSVG(tk, c) {
      const s = tk.size * c, r = s / 2, k = c / 70;
      const turn = S.fight.on && S.fight.turn === tk.id, on = sel.has(tk.id) || tk.id === popId;
      const ring = (rad, stroke, w, extra = '') => `<circle cx="${r}" cy="${r}" r="${rad}" fill="none" stroke="${stroke}" stroke-width="${w}" ${extra}/>`;
      let o = `<g class="token" data-id="${esc(tk.id)}" transform="translate(${tk.x * c},${tk.y * c})" ${tk.hidden ? 'opacity=".55"' : ''}><title>${esc(tk.name)}</title>`;
      if (turn) o += ring(r + 8 * k, '#f4b544', 2 * k, 'opacity=".6"') + ring(r + 3.5 * k, '#f4b544', 3 * k);
      if (on) o += ring(r + (turn ? 12 : 4) * k, '#f1ece1', 2 * k, `stroke-dasharray="${6 * k} ${4 * k}"`);
      const ri = r - 3 * k;
      o += `<circle cx="${r}" cy="${r}" r="${r}" fill="#141822"/><circle cx="${r}" cy="${r}" r="${ri}" fill="${esc(tk.color)}"/>`;
      o += tk.image ? `<image x="${r - ri}" y="${r - ri}" width="${ri * 2}" height="${ri * 2}" href="/img/${esc(tk.image)}" clip-path="url(#clip-token)" preserveAspectRatio="xMidYMid slice"/>`
        : `<text x="${r}" y="${r}" dy=".35em" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="700" font-size="${ri * .8}" fill="${ink(tk.color)}">${esc(initials(tk.name))}</text>`;
      o += ring(ri, '#0000002e', 2 * k);
      if (tk.hpMax > 0 && (isGM() || tk.owner)) {
        const f = Math.max(0, Math.min(1, tk.hp / tk.hpMax || 0)), R = r - 1.5 * k, C = 2 * Math.PI * R;
        o += ring(R, '#0009', 3 * k) + ring(R, hpColor(f), 3 * k, `stroke-dasharray="${(C * f).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 ${r} ${r})"`);
      }
      if (tk.hidden) o += ring(r, '#fff', 1.5 * k, `stroke-dasharray="${5 * k} ${4 * k}"`);
      const cs = tk.conds || [];
      cs.slice(0, 4).forEach((cd, i) => {
        const a = (-50 + i * 34) * Math.PI / 180, x = r + r * Math.cos(a), y = r + r * Math.sin(a);
        const label = i === 3 && cs.length > 4 ? '+' + (cs.length - 3) : condAbbr(cd.name);
        o += `<circle cx="${x}" cy="${y}" r="${10 * k}" fill="#f1ece1" stroke="#141822" stroke-width="${2 * k}"><title>${esc(condLabel(cd.name))}</title></circle><text x="${x}" y="${y}" dy=".35em" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="700" font-size="${9 * k}" fill="#141822">${esc(label)}</text>`;
      });
      if (turn || on) o += `<text class="tok-name" x="${r}" y="${s + 16 * k}" text-anchor="middle" style="font-size:${13 * k}px;stroke-width:${4 * k}px">${esc(tk.name)}</text>`;
      return o + '</g>';
    }
    function renderTokens() {
      const c = geom().cell;
      $('#l-tokens').innerHTML = S.tokens.map(tk => tokenSVG(tk, c)).join('');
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
      $('#l-fog').innerHTML = `<g fill="${isGM() ? 'url(#hatch)' : '#141822'}" shape-rendering="crispEdges">${out}</g>`;
    }

    // ---------------- Righello, anche quello degli altri ----------------
    function rulerSVG(a, b, color, who) {
      const m = geom(), c = m.cell;
      const n = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
      const dist = Math.round(n * m.scale * 100) / 100;
      const label = (who ? who + ' · ' : '') + `${n} ${t('ruler.cells')} · ${dist.toLocaleString(I18N.lang)} ${m.unit}`;
      const w = label.length * 7.4 + 18;
      return `<line x1="${a[0] * c}" y1="${a[1] * c}" x2="${b[0] * c}" y2="${b[1] * c}" stroke="${esc(color)}" stroke-width="${c / 16}" stroke-dasharray="${c / 6} ${c / 8}" stroke-linecap="round"/>
        <circle cx="${a[0] * c}" cy="${a[1] * c}" r="${c / 10}" fill="${esc(color)}"/><circle cx="${b[0] * c}" cy="${b[1] * c}" r="${c / 8}" fill="${esc(color)}"/>
        <g transform="translate(${(a[0] + b[0]) / 2 * c},${(a[1] + b[1]) / 2 * c}) scale(${1 / view.z})"><rect x="${-w / 2}" y="-14" width="${w}" height="26" rx="7" fill="#1f2431"/>
        <text text-anchor="middle" y="4" fill="#f1ece1" font-size="13" font-weight="600" font-family="system-ui,sans-serif">${esc(label)}</text></g>`;
    }
    function onRuler(r) {
      if (!r.points || r.points.length !== 2) delete rulers[r.id];
      else rulers[r.id] = Object.assign(r, { at: Date.now() });
      renderRulers();
    }
    function renderRulers() {
      const now = Date.now();
      $('#l-rulers').innerHTML = Object.values(rulers).filter(r => now - r.at < 15000)
        .map(r => rulerSVG(r.points[0], r.points[1], r.color, r.name)).join('');
    }

    // ---------------- Vista: spostamento e zoom ----------------
    function applyView() {
      svg.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.z})`;
      $('#zval').textContent = Math.round(view.z * 100) + '%';
    }
    const area = () => ({ w: stage.clientWidth || innerWidth, h: stage.clientHeight || innerHeight });
    function fit() {
      const m = geom(), W = m.cols * m.cell, H = m.rows * m.cell, a = area();
      view.z = Math.min(a.w / W, a.h / H) * 0.9;
      view.x = (a.w - W * view.z) / 2;
      view.y = (a.h - H * view.z) / 2;
      applyView();
    }
    function zoomAt(factor, cx, cy) {
      const z = Math.min(4, Math.max(0.05, view.z * factor));
      view.x = cx - (cx - view.x) * z / view.z;
      view.y = cy - (cy - view.y) * z / view.z;
      view.z = z;
      applyView();
      if (Object.keys(rulers).length) renderRulers();
    }
    function centerOn(tk) {
      const c = geom().cell, a = area();
      view.x = a.w / 2 - (tk.x + tk.size / 2) * c * view.z;
      view.y = a.h / 2 - (tk.y + tk.size / 2) * c * view.z;
      applyView();
    }
    $('#zin').onclick = () => zoomAt(1.25, area().w / 2, area().h / 2);
    $('#zout').onclick = () => zoomAt(0.8, area().w / 2, area().h / 2);
    $('#zfit').onclick = fit;
    stage.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.deltaY > 0 ? 0.9 : 1.1, e.clientX, e.clientY); }, { passive: false });

    // coordinate dello schermo → caselle della mappa
    const toCells = e => {
      const c = geom().cell;
      return { x: (e.clientX - view.x) / view.z / c, y: (e.clientY - view.y) / view.z / c };
    };
    const tokenAt = e => { const g = e.target.closest('.token'); return g && token(g.dataset.id); };

    // ---------------- Annulla e ripeti ----------------
    // Ogni voce sa come tornare indietro e come rifare. I token rimessi con «Annulla» hanno un id nuovo:
    // alias li ritrova, così le voci più vecchie continuano a funzionare.
    const undos = [], redos = [], alias = {};
    function rid(id) { let n = 0; while (alias[id] && n++ < 50) id = alias[id]; return id; }
    function record(e) {
      undos.push(e);
      if (undos.length > 30) undos.shift();
      redos.length = 0;
      undoButtons();
    }
    function undoButtons() {
      $('#undo').disabled = !undos.length;
      $('#redo').disabled = !redos.length;
    }
    // annulla e ripeti vanno in fila: «ripeti» subito dopo «annulla» aspetta che l'annullamento sia finito
    let queue = Promise.resolve();
    const serial = f => (queue = queue.then(f, f));
    const undo = () => serial(async () => {
      const e = undos.pop();
      if (!e) return UI.toast(t('undo.nothing'));
      undoButtons();
      try { await e.undo(); redos.push(e); } catch (err) { /* già segnalato */ }
      undoButtons();
    });
    const redo = () => serial(async () => {
      const e = redos.pop();
      if (!e) return;
      undoButtons();
      try { await e.redo(); undos.push(e); } catch (err) { /* già segnalato */ }
      undoButtons();
    });
    // «Annulla» nell'avviso: annulla proprio quella voce
    const undoNow = e => serial(async () => {
      const i = undos.indexOf(e);
      if (i < 0) return;
      undos.splice(i, 1);
      undoButtons();
      try { await e.undo(); redos.push(e); } catch (err) { /* già segnalato */ }
      undoButtons();
    });
    $('#undo').onclick = undo;
    $('#redo').onclick = redo;
    // un token com'è adesso, per poterlo rimettere
    const tokenData = tk => ({ name: tk.name, color: tk.color, size: tk.size, hp: tk.hp, hpMax: tk.hpMax, owner: tk.owner || '', hidden: tk.hidden, image: tk.image || '', sheet: tk.sheet || '', x: tk.x, y: tk.y, conds: tk.conds || [] });
    async function readd(oldId, data) {
      const r = await act('token.add', data);
      if (r.id) alias[rid(oldId)] = r.id;
    }
    // elimina dei token, con «Annulla» nell'avviso
    function deleteTokens(ids) {
      const list = ids.map(token).filter(Boolean);
      if (!list.length) return;
      const saved = list.map(tk => [tk.id, tokenData(tk)]);
      const del = () => Promise.all(saved.map(([id]) => act('token.delete', { id: rid(id) })));
      const back = () => Promise.all(saved.map(([id, d]) => readd(id, d)));
      del().then(() => {
        const e = { undo: back, redo: del };
        record(e);
        UI.toast(list.length > 1 ? t('undo.deletedN', { n: list.length }) : t('undo.deleted', { name: list[0].name }), false, { undo: () => undoNow(e) });
      }, none);
      closePop();
      sel.clear();
    }
    // modifica di un token che si può annullare: data = i nuovi valori
    function editToken(tk, data, toast) {
      const before = {};
      Object.keys(data).forEach(k => { before[k] = k === 'owner' || k === 'image' || k === 'sheet' ? tk[k] || '' : tk[k]; });
      const id = tk.id;
      const go = d => act('token.update', Object.assign({ id: rid(id) }, d));
      return go(data).then(() => {
        const e = { undo: () => go(before), redo: () => go(data) };
        record(e);
        if (toast) UI.toast(toast, false, { undo: () => undoNow(e) });
      });
    }
    function setConds(tk, conds) {
      const before = tk.conds || [], id = tk.id;
      const go = c => act('token.conds', { id: rid(id), conds: c });
      return go(conds).then(() => record({ undo: () => go(before), redo: () => go(conds) }));
    }
    function fogAction(type, data, toast) {
      const before = S.fog.cells, wasOn = S.fog.on;
      return act(type, data).then(() => {
        const e = { undo: () => type === 'fog.toggle' || !wasOn ? act('fog.toggle', { on: wasOn }) : act('fog.set', { cells: before }), redo: () => act(type, data) };
        record(e);
        if (toast) UI.toast(toast, false, { undo: () => undoNow(e) });
      }, none);
    }

    // ---------------- Strumenti ----------------
    const fx = $('#l-fx');
    function setTool(name) {
      if (!isGM() && (name === 'fog' || name === 'token')) return;
      tool = name;
      stage.className = 'stage tool-' + name;
      document.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === name));
      if (name === 'move') UI.showHint(t('hint.move'));
      bars();
      if (S) renderEmpty();
    }
    document.querySelectorAll('[data-tool]').forEach(b => { b.onclick = () => setTool(b.dataset.tool); });

    stage.addEventListener('contextmenu', e => e.preventDefault());
    stage.addEventListener('pointerdown', e => {
      if (!S) return;
      e.preventDefault(); // niente selezione di testo durante i trascinamenti
      document.activeElement?.blur?.(); // un click sulla mappa riattiva le scorciatoie da tastiera
      UI.closeMenu();
      closeApply();
      const tk = tokenAt(e);
      stage.setPointerCapture(e.pointerId);
      const p = toCells(e);
      const pan = e.button === 1 || e.button === 2 || spaceDown || (tool === 'move' && !tk && !e.shiftKey);
      if (tk?.id !== popId) closePop();
      if (pan) {
        if (e.button === 0 && sel.size) { sel.clear(); renderTokens(); bars(); }
        drag = { mode: 'pan', sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y };
        return;
      }
      if (e.button !== 0) return;
      const m = geom();
      switch (tool) {
        case 'move':
          if (!tk) { // Maiusc + trascina: rettangolo di selezione
            drag = { mode: 'select', a: p, add: new Set(sel) };
            drag.el = document.createElementNS(NS, 'rect');
            drag.el.setAttribute('class', 'sel-rect');
            fx.appendChild(drag.el);
            break;
          }
          if (e.shiftKey) { sel.has(tk.id) ? sel.delete(tk.id) : sel.add(tk.id); renderTokens(); bars(); break; }
          // trascinare un token selezionato insieme ad altri li sposta tutti
          if (sel.has(tk.id) && sel.size > 1) {
            const list = [...sel].map(token).filter(x => x && canMove(x));
            drag = { mode: 'group', list, sx: e.clientX, sy: e.clientY, moved: false, tk };
          } else drag = { mode: 'token', tk, sx: e.clientX, sy: e.clientY, moved: false, el: e.target.closest('.token') };
          break;
        case 'ruler': {
          const a = [Math.floor(p.x) + .5, Math.floor(p.y) + .5];
          drag = { mode: 'ruler', a, b: a, sent: 0 };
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
          act('ping', { px: p.x, py: p.y }).catch(none);
          break;
        case 'erase': {
          const d = e.target.closest('.drawing');
          if (!d) break;
          const dr = S.drawings.find(x => x.id === d.dataset.id);
          act('draw.delete', { id: d.dataset.id }).then(() => {
            // un proprio disegno cancellato si può rimettere
            if (dr && dr.author === V.me) record({ undo: () => act('draw.add', { points: dr.points, width: dr.width }), redo: none });
          }, none);
          break;
        }
        case 'fog': {
          const cover = fogCover !== e.shiftKey;
          drag = { mode: 'fog', a: { x: Math.floor(p.x), y: Math.floor(p.y) }, cover };
          drag.el = document.createElementNS(NS, 'rect');
          drag.el.setAttribute('fill', cover ? '#000a' : '#f4b54455');
          drag.el.setAttribute('stroke', '#f4b544');
          drag.el.setAttribute('stroke-width', m.cell / 20);
          fx.appendChild(drag.el);
          updateFogRect(p);
          break;
        }
        case 'token':
          tokenDialog(null, { x: Math.floor(p.x), y: Math.floor(p.y) });
          break;
      }
    });

    let rulerTimer = null;
    function sendRuler() {
      rulerTimer = null;
      if (!drag || drag.mode !== 'ruler') return;
      drag.sent = Date.now();
      act('ruler', { points: [drag.a, drag.b] }).catch(none);
    }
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
        case 'group': {
          const dx = (e.clientX - drag.sx) / view.z, dy = (e.clientY - drag.sy) / view.z;
          if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
          if (drag.moved) drag.list.forEach(tk => $(`.token[data-id="${CSS.escape(tk.id)}"]`)?.setAttribute('transform', `translate(${tk.x * c + dx},${tk.y * c + dy})`));
          break;
        }
        case 'select': {
          const r = box(drag.a, p);
          Object.entries({ x: r.x * c, y: r.y * c, width: r.w * c, height: r.h * c }).forEach(([k, v]) => drag.el.setAttribute(k, v));
          sel = new Set(drag.add);
          S.tokens.forEach(tk => {
            const cx = tk.x + tk.size / 2, cy = tk.y + tk.size / 2;
            if (cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h) sel.add(tk.id);
          });
          renderTokens();
          break;
        }
        case 'ruler': {
          const b = [Math.floor(p.x) + .5, Math.floor(p.y) + .5];
          if (b[0] === drag.b[0] && b[1] === drag.b[1] && fx.innerHTML) break;
          drag.b = b;
          fx.innerHTML = rulerSVG(drag.a, b, player(V.me)?.color || '#f4b544');
          // gli altri vedono il righello: un aggiornamento ogni 150 ms basta
          if (!rulerTimer) rulerTimer = setTimeout(sendRuler, Math.max(0, 150 - (Date.now() - drag.sent)));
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

    const box = (a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });
    function fogBox(p, d = drag) {
      const b = { x: Math.floor(p.x), y: Math.floor(p.y) }, a = d.a;
      return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x) + 1, h: Math.abs(a.y - b.y) + 1 };
    }
    function updateFogRect(p) {
      const r = fogBox(p), c = geom().cell;
      Object.entries({ x: r.x * c, y: r.y * c, width: r.w * c, height: r.h * c }).forEach(([k, v]) => drag.el.setAttribute(k, v));
    }
    function endRuler() {
      fx.innerHTML = '';
      clearTimeout(rulerTimer);
      rulerTimer = null;
      act('ruler', { points: [] }).catch(none);
    }

    // gesto interrotto dal sistema: si annulla senza inviare nulla
    stage.addEventListener('pointercancel', () => {
      if (drag?.el && drag.mode !== 'token') drag.el.remove();
      if (drag?.mode === 'ruler') endRuler();
      drag = null;
      render();
    });

    function moveTokens(moves) {
      // moves: [[tk, x, y]]; subito sulla mappa, senza aspettare il server
      const m = geom();
      const list = moves.map(([tk, x, y]) => [tk.id, tk.x, tk.y, Math.max(0, Math.min(m.cols - tk.size, x)), Math.max(0, Math.min(m.rows - tk.size, y))])
        .filter(([, ox, oy, nx, ny]) => ox !== nx || oy !== ny);
      list.forEach(([id, , , nx, ny]) => { const tk = token(id); tk.x = nx; tk.y = ny; });
      render();
      if (!list.length) return;
      const go = to => Promise.all(list.map(r => act('token.update', { id: rid(r[0]), x: to ? r[3] : r[1], y: to ? r[4] : r[2] })));
      go(true).then(() => record({ undo: () => go(false), redo: () => go(true) }), none);
    }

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
            moveTokens([[tk, Math.round(tk.x + (e.clientX - d.sx) / view.z / c), Math.round(tk.y + (e.clientY - d.sy) / view.z / c)]]);
          } else { sel = new Set([d.tk.id]); openPop(d.tk, e); bars(); }
          break;
        case 'group':
          if (d.moved) {
            const dx = Math.round((e.clientX - d.sx) / view.z / c), dy = Math.round((e.clientY - d.sy) / view.z / c);
            moveTokens(d.list.map(tk => [tk, tk.x + dx, tk.y + dy]));
          } else { sel = new Set([d.tk.id]); openPop(d.tk, e); bars(); }
          break;
        case 'select':
          d.el.remove();
          renderTokens();
          bars();
          break;
        case 'ruler':
          endRuler();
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
          fogAction('fog.rect', { x: r.x, y: r.y, w: r.w, h: r.h, cover: d.cover });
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

    // ---------------- Condizioni ----------------
    const condDefs = () => SHEETS.module()?.conditions || [];
    const condDef = n => condDefs().find(c => c.id === n);
    const condLabel = n => { const d = condDef(n); return d ? SHEETS.ml(d.label) : n; };
    const condAbbr = n => { const d = condDef(n); return d && d.abbr ? SHEETS.ml(d.abbr) : String(n).slice(0, 2); };

    // ---------------- Riquadro del token ----------------
    let popPos = null;
    function openPop(tk, e) {
      popId = tk.id;
      popPos = { x: e.clientX, y: e.clientY };
      pop.hidden = false;
      fillPop(tk);
      renderTokens();
      bars();
    }
    const canEditTok = tk => isGM() || (tk.owner && tk.owner === V.me);
    function fillPop(tk, picking) {
      const own = tk.owner && player(tk.owner);
      const edit = canEditTok(tk);
      const showHP = tk.hpMax > 0 && (isGM() || tk.owner);
      const f = Math.max(0, Math.min(1, tk.hp / tk.hpMax || 0));
      const conds = tk.conds || [];
      const have = new Set(conds.map(c => c.name.toLowerCase()));
      pop.innerHTML = `<div class="head">${avatar(tk.color, tk.name)}<b>${esc(tk.name)}</b><small>${own ? esc(own.name) : t('token.npc')}</small></div>` +
        (showHP ? `<div class="hprow">${edit ? `<input id="pop-hp" value="${tk.hp}" inputmode="numeric" title="${t('token.hpHelp')}">` : `<b>${tk.hp}</b>`}<span class="of">/ ${tk.hpMax}</span><span class="hpbar"><b style="width:${f * 100}%;background:${hpColor(f)}"></b></span></div>` +
          (edit ? `<div class="phint">${t('token.hpHelp')}</div>` : '') : '') +
        `<div class="conds">${conds.map((c, i) => `<span class="cond" title="${esc(condLabel(c.name))}">${condDef(c.name)?.entry ? `<span class="roll-link" data-comp="${esc(condDef(c.name).entry)}">${esc(condLabel(c.name))}</span>` : esc(condLabel(c.name))}${c.rounds ? ` <small>${t('cond.left', { n: c.rounds })}</small>` : ''}${edit ? `<button type="button" data-delcond="${i}" title="${t('cond.remove')}">×</button>` : ''}</span>`).join('')}` +
        (edit && conds.length < 12 ? `<button type="button" class="cond add" data-a="addcond">+ ${t('cond.add')}</button>` : '') + '</div>' +
        (picking ? `<div class="cond-pick">${condDefs().filter(d => !have.has(d.id)).map(d => `<button type="button" data-cond="${esc(d.id)}">${esc(SHEETS.ml(d.label))}</button>`).join('')}
</div>
          <div class="cond-pick cond-free"><input id="cond-free" maxlength="30" placeholder="${t('cond.free')}"><input id="cond-rounds" class="rounds" type="number" min="0" max="999" placeholder="${t('cond.rounds')}" title="${t('cond.roundsHelp')}"></div>` : '') +
        `<div class="acts">${sheetActs(tk)}${edit ? `<button type="button" class="tbtn" data-a="fight">${t(tk.fight ? 'fight.leave' : 'fight.join')}</button>` : ''}</div>` +
        (isGM() ? `<div class="row3"><button type="button" class="tbtn" data-a="edit">${t('token.edit')}</button><button type="button" class="tbtn" data-a="hide">${t(tk.hidden ? 'token.show' : 'token.hide')}</button><button type="button" class="tbtn danger" data-a="del">${t('token.delete')}</button></div>` : '');
      placePop();
      const hpIn = $('#pop-hp');
      if (hpIn) hpIn.onkeydown = ev => {
        if (ev.key !== 'Enter') return;
        // "12" imposta, "-5" o "+3" sottrae/aggiunge
        const v = hpIn.value.trim(), n = parseInt(v, 10);
        if (isNaN(n)) return;
        hpIn.blur();
        editToken(tk, { hp: /^[+-]/.test(v) ? tk.hp + n : n }).catch(none);
      };
      const free = $('#cond-free');
      if (free) {
        free.onkeydown = ev => { if (ev.key === 'Enter' && free.value.trim()) addCond(tk, free.value.trim()); };
        $('#cond-rounds').onkeydown = ev => { if (ev.key === 'Enter' && free.value.trim()) addCond(tk, free.value.trim()); };
      }
    }
    function placePop() {
      if (!popPos) return;
      const w = pop.offsetWidth, h = pop.offsetHeight;
      pop.style.left = Math.max(8, Math.min(popPos.x + 14, innerWidth - w - 8)) + 'px';
      pop.style.top = Math.max(8, Math.min(popPos.y + 14, innerHeight - h - 8)) + 'px';
    }
    function addCond(tk, name) {
      const r = parseInt($('#cond-rounds')?.value, 10);
      setConds(tk, [...(tk.conds || []), { name, rounds: r > 0 ? r : 0 }]).catch(none);
      fillPop(tk);
    }
    pop.addEventListener('click', ev => {
      const tk = token(popId);
      if (!tk) return;
      const el = ev.target.closest('[data-a], [data-cond], [data-delcond]');
      if (!el) return;
      if (el.dataset.cond) return addCond(tk, el.dataset.cond);
      if (el.dataset.delcond) return setConds(tk, (tk.conds || []).filter((_, i) => i !== +el.dataset.delcond)).catch(none);
      switch (el.dataset.a) {
        case 'addcond': fillPop(tk, true); $('#cond-free')?.focus(); break;
        case 'edit': closePop(); tokenDialog(tk); break;
        case 'sheet': closePop(); openSheet(tk.sheet); break;
        case 'newsheet': closePop(); newSheet(el.dataset.kind, tk); break;
        case 'fight': act('fight.join', { id: tk.id, on: !tk.fight }).then(() => { if (!tk.fight) showTab('fight', 'open'); }, none); break;
        case 'hide': editToken(tk, { hidden: !tk.hidden }).catch(none); break;
        case 'del': deleteTokens([tk.id]); break;
      }
    });
    // pulsanti della scheda nel riquadro del token: apri la scheda collegata, oppure creane una
    function sheetActs(tk) {
      if (!V.system || !SHEETS.ready()) return '';
      if (tk.sheet && SHEETS.has(tk.sheet)) return `<button type="button" class="tbtn" data-a="sheet">${t('token.openSheet')}</button>`;
      if (tk.sheet || !canEditTok(tk)) return '';
      return SHEETS.kinds().filter(k => isGM() || k.players)
        .map(k => `<button type="button" class="tbtn" data-a="newsheet" data-kind="${esc(k.kind)}">${esc(t('sheet.newFor', { kind: k.label }))}</button>`).join('');
    }
    function closePop() {
      if (!popId && pop.hidden) return;
      popId = null;
      pop.hidden = true;
      if (S) renderTokens();
      bars();
    }

    // ---------------- Barre in basso: opzioni dello strumento, selezione, azioni ----------------
    const ctxEl = $('#ctx'), actEl = $('#actbar');
    function bars() {
      if (!V) return;
      let html = '';
      if (sel.size > 1) {
        const list = [...sel].map(token).filter(Boolean), mine = list.every(canEditTok);
        html = `<b>${t('sel.n', { n: list.length })}</b>` +
          (mine ? `<button type="button" class="tbtn" data-s="fight">${t('fight.join')}</button><button type="button" class="tbtn" data-s="cond">${t('cond.add')}</button>` : '') +
          (isGM() ? `<button type="button" class="tbtn" data-s="hide">${t(list.every(x => x.hidden) ? 'token.show' : 'token.hide')}</button><button type="button" class="tbtn danger" data-s="del">${t('token.delete')}</button>` : '') +
          `<button type="button" class="ibtn" data-s="clear" title="${t('sel.clear')}">×</button>`;
      } else if (tool === 'fog') {
        html = `<div class="opt"><button type="button" data-fog="0" class="${fogCover ? '' : 'on'}">${t('fog.reveal')}</button><button type="button" data-fog="1" class="${fogCover ? 'on' : ''}">${t('fog.cover')}</button></div>` +
          (S.fog.on ? `<button type="button" class="tbtn ghost" data-s="fogcover">${t('fog.coverAll')}</button><button type="button" class="tbtn ghost" data-s="fogreveal">${t('fog.revealAll')}</button>`
            : `<button type="button" class="tbtn primary" data-s="fogon">${t('fog.turnOn')}</button>`) + '<small></small>';
      } else if (tool !== 'move') {
        html = `<span>${t('hint.' + tool)}</span>` + (tool === 'draw' ? `<button type="button" class="tbtn ghost" data-s="clear-draw">${t(isGM() ? 'menu.clearAll' : 'menu.clearMine')}</button>` : '<small></small>');
      }
      ctxEl.innerHTML = html;
      renderActbar(!!html);
      UI.grips();
    }
    ctxEl.onclick = e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.fog) { fogCover = b.dataset.fog === '1'; return bars(); }
      const list = [...sel].map(token).filter(Boolean);
      switch (b.dataset.s) {
        case 'clear': sel.clear(); closePop(); renderTokens(); bars(); break;
        case 'fight': act('fight.join', { ids: list.map(x => x.id), on: true }).then(() => showTab('fight', 'open'), none); break;
        case 'cond': condMenu(b, list); break;
        case 'hide': { const h = !list.every(x => x.hidden); list.forEach(x => editToken(x, { hidden: h }).catch(none)); break; }
        case 'del': deleteTokens(list.map(x => x.id)); break;
        case 'fogon': fogAction('fog.toggle', { on: true }); break;
        case 'fogcover': fogAction('fog.all', { cover: true }, t('fog.coveredAll')); break;
        case 'fogreveal': fogAction('fog.all', { cover: false }, t('fog.revealedAll')); break;
        case 'clear-draw': if (confirm(t(isGM() ? 'menu.clearAllConfirm' : 'menu.clearMineConfirm'))) act('draw.clear').catch(none); break;
      }
    };
    function condMenu(anchor, list) {
      const items = condDefs().map(d => ({ label: SHEETS.ml(d.label), act: () => list.forEach(tk => {
        if (!(tk.conds || []).some(c => c.name === d.id)) setConds(tk, [...(tk.conds || []), { name: d.id }]).catch(none);
      }) }));
      if (!items.length) return UI.toast(t('cond.noModule'));
      UI.openMenu(anchor, items);
    }

    // La barra delle azioni mostra gli attacchi e i tiri della scheda del personaggio di cui si parla:
    // il token aperto o selezionato, quello di turno se è mio, altrimenti il mio primo token con una scheda.
    function actor() {
      if (!SHEETS.ready()) return null;
      const ok = tk => tk && tk.sheet && SHEETS.has(tk.sheet) && canEditTok(tk);
      const one = sel.size === 1 ? token([...sel][0]) : token(popId);
      if (ok(one)) return one;
      const turn = S.fight.on && token(S.fight.turn);
      if (ok(turn)) return turn;
      return isGM() ? null : S.tokens.find(tk => tk.owner === V.me && ok(tk)) || null;
    }
    let acts = [];
    function renderActbar(busy) {
      const tk = !busy && actor();
      acts = tk ? SHEETS.actions(tk.sheet) : [];
      actEl.hidden = !acts.length;
      if (!acts.length) { actEl.innerHTML = ''; return; }
      const sub = [SHEETS.name(tk.sheet) === tk.name ? '' : SHEETS.name(tk.sheet), tk.hpMax ? `${t('token.hp')} ${tk.hp}/${tk.hpMax}` : ''].filter(Boolean).join(' · ');
      actEl.dataset.tk = tk.id;
      actEl.innerHTML = `<div class="who">${avatar(tk.color, tk.name)}<span><b>${esc(tk.name)}</b><small>${esc(sub)}</small></span></div>` +
        acts.map((g, gi) => `<div class="grp"><span class="gl">${esc(g.label)}</span><div>${g.items.map((it, i) => `<button type="button" class="act" data-g="${gi}" data-i="${i}" title="${esc(it.note || it.roll || [it.atk, it.dmg].filter(Boolean).join(' · '))}"><b>${esc(it.name)}</b><small>${it.roll !== undefined
          ? `<i>${esc(it.show)}</i>` : `${it.atkShow ? `<i>${esc(it.atkShow)}</i>` : ''}${esc(it.dmgShow || '')} ${esc(it.type || '')}`}</small></button>`).join('')}</div></div>`).join('');
    }
    actEl.onclick = e => {
      const b = e.target.closest('.act');
      const tk = token(actEl.dataset.tk);
      if (!b || !tk) return;
      const it = acts[b.dataset.g]?.items[b.dataset.i];
      if (!it) return;
      const secret = isGM() && e.shiftKey;
      if (it.roll !== undefined) act('chat', { text: `${secret ? '/gr' : '/r'} ${it.roll} # ${tk.name}: ${it.name}` }).catch(none);
      else act('attack', { text: it.name, atk: it.atk, dmg: it.dmg, kind: it.type, token: tk.id, secret }).then(() => showTab('chat', 'quiet'), none);
    };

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
    const opt = (v, label, s) => `<option value="${esc(v)}" ${s ? 'selected' : ''}>${esc(label)}</option>`;

    function tokenDialog(tk, pos) {
      const isNew = !tk;
      tk = tk || { name: '', color: ['#5cb867', '#5b9bd5', '#e2604f', '#9b7fc4', '#e58a3a', '#3bb3a8'][S.tokens.length % 6], size: 1, hp: 0, hpMax: 0, owner: '', hidden: false, image: '' };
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
        if (isNew) {
          const add = () => act('token.add', Object.assign({}, data, pos));
          return add().then(r => {
            const e = { id: r.id, undo: () => act('token.delete', { id: rid(e.id) }), redo: () => add().then(x => { alias[rid(e.id)] = x.id; }) };
            record(e);
            return true;
          }, () => false);
        }
        return editToken(tk, data).then(() => true, () => false);
      });
      const f = d.form;
      f.querySelector('[data-img]').onclick = () => pickImage().then(r => { image = r.file; f.querySelector('[data-imgname]').textContent = t('token.hasImage'); }, none);
      f.querySelector('[data-noimg]').onclick = () => { image = ''; f.querySelector('[data-imgname]').textContent = t('token.initials'); };
      const del = f.querySelector('[data-del]');
      if (del) del.onclick = () => { d.close(); deleteTokens([tk.id]); };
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
      () => act('scene.map', { map: read() }).then(() => { setTimeout(fit, 50); return true; }, () => false),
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
        act('scene.map', { map: Object.assign({}, m, { image: '', imgW: 0, imgH: 0, offX: 0, offY: 0, cell: 70 }) }).then(d.close, none);
      };
    }
    const uploadMap = () => pickImage().then(r => mapDialog(r), none);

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

    // Esportare la partita: un .zip con scene, token, schede, chat e immagini.
    function exportDialog() {
      UI.dialog(`<h3>${t('exp.title')}</h3><p>${t('exp.help')}</p>
        <label class="check"><input type="checkbox" name="chat" checked>${t('exp.chat')}</label>
        <div class="acts"><button data-cancel>${t('ui.cancel')}</button><button class="primary">${t('exp.btn')}</button></div>`,
      f => {
        const a = document.createElement('a');
        a.href = `${base}/export?pid=${encodeURIComponent(creds.pid)}&secret=${encodeURIComponent(creds.secret)}&chat=${f.chat.checked ? 1 : 0}`;
        a.download = '';
        document.body.appendChild(a);
        a.click();
        a.remove();
      });
    }

    // ---------------- Menu ----------------
    const invite = () => location.origin + '/p/' + code;
    function copyInvite() {
      const url = invite();
      const done = () => UI.toast(t('menu.copied', { url }));
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(url).then(done, () => prompt(t('menu.copyThis'), url));
      else prompt(t('menu.copyThis'), url);
    }
    $('#btn-menu').onclick = e => UI.openMenu(e.currentTarget, [
      { label: t('menu.invite'), act: copyInvite },
      { label: t('menu.me'), act: meDialog },
      ...(isGM() ? [{ label: t('menu.renameGame'), act: () => textDialog(t('menu.renameGame'), V.name, v => act('game.rename', { name: v })) },
        { label: t('menu.export'), act: exportDialog }] : []),
      { label: t(isGM() ? 'menu.clearAll' : 'menu.clearMine'), act: () => confirm(t(isGM() ? 'menu.clearAllConfirm' : 'menu.clearMineConfirm')) && act('draw.clear').catch(none) },
      { sep: true },
      { label: 'Italiano', on: I18N.lang === 'it', act: () => setLang('it') },
      { label: 'English', on: I18N.lang === 'en', act: () => setLang('en') },
      { sep: true },
      { label: t('menu.resetLayout'), act: () => { UI.resetLayout(); fit(); } },
      { label: t('menu.exit'), act: () => { location.href = '/'; } },
    ]);
    $('#btn-scene').onclick = e => {
      if (!isGM()) return;
      UI.openMenu(e.currentTarget, [
        ...V.scenes.map(s => ({ label: s.name, on: s.id === S.id, act: () => act('scene.switch', { id: s.id }).catch(none) })),
        { sep: true },
        { label: t('scene.new'), act: newScene },
      ]);
    };
    const newScene = () => textDialog(t('scene.new'), '', v => act('scene.add', { name: v }));

    function setLang(l) {
      I18N.set(l);
      renderDice();
      if (V) onState(V);
      renderChat();
      SHEETS.relabel();
      COMP.relabel();
      bars();
    }

    // ---------------- Pannello a linguette ----------------
    const ICONS = {
      chat: '<path d="M4 5h16v11H9l-5 4z"/>',
      fight: '<path d="M4 4l10 10M4 4v4M4 4h4M20 4L10 14M20 4v4M20 4h-4M7 15l-3 3 2 2 3-3M17 15l3 3-2 2-3-3"/>',
      sheets: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h7M9 16h7"/>',
      comp: '<path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2z"/><path d="M4 21a2 2 0 012-2h13v2"/>',
      scene: '<path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z"/><path d="M9 3v15M15 6v15"/>',
    };
    const KEYS = { chat: 'C', fight: 'I', sheets: 'K', comp: 'L', scene: 'S' };
    let unread = 0;
    function tabsOn() {
      return ['chat', 'fight', ...(V?.system ? ['sheets'] : []), ...(compOn ? ['comp'] : []), ...(isGM() ? ['scene'] : [])];
    }
    function renderTabs() {
      const list = tabsOn();
      if (!list.includes(tab)) tab = 'chat';
      const fl = UI.panelState().floating;
      $('#tabs').innerHTML = list.map(id => `<button type="button" role="tab" data-tab="${id}" class="${id === tab && !(UI.phone() && UI.panelState().closed) ? 'on' : ''}" title="${t('tab.' + id)} (${KEYS[id]})"><svg class="i" viewBox="0 0 24 24">${ICONS[id]}</svg><span>${t('tab.' + id)}</span>${
        id === 'chat' && unread ? `<span class="num">${unread > 99 ? '99+' : unread}</span>` : id === 'fight' && S?.fight.on ? '<span class="dot"></span>' : ''}</button>`).join('') +
        `<button type="button" class="dock" data-dock title="${t(fl ? 'panel.dock' : 'panel.float')}"><svg class="i" viewBox="0 0 24 24">${fl ? '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>' : '<rect x="3" y="7" width="14" height="13" rx="2"/><path d="M9 3h12v12"/>'}</svg></button>`;
      document.querySelectorAll('#panel > .page').forEach(p => { p.hidden = p.id !== 'page-' + tab; });
    }
    // how: niente = clic sulla linguetta; 'open' = aprila comunque; 'quiet' = solo se il pannello è già aperto
    function showTab(id, how) {
      if (!tabsOn().includes(id)) return;
      const st = UI.panelState();
      // sul telefono la stessa linguetta chiude il pannello
      if (!how && id === tab && !st.closed && UI.phone()) return UI.setPanel({ closed: true });
      if (how === 'quiet' && st.closed) return; // dopo un attacco non si apre nulla di forza
      tab = id;
      if (st.closed) UI.setPanel({ closed: false });
      if (id === 'chat') { unread = 0; $('#logbox').scrollTop = $('#logbox').scrollHeight; }
      if (id === 'scene') renderScenePanel();
      if (id === 'sheets') renderSheets();
      if (id === 'fight') renderFight();
      renderTabs();
      if (id === 'comp') COMP.shown();
    }
    $('#tabs').onclick = e => {
      if (e.target.closest('[data-dock]')) return UI.setPanel({ floating: !UI.panelState().floating });
      const b = e.target.closest('[data-tab]');
      if (b) showTab(b.dataset.tab);
    };
    $('#close-panel').onclick = () => UI.setPanel({ closed: true });
    $('#reopen').onclick = () => showTab(tab);
    UI.onPanel(() => { renderTabs(); if (!UI.panelState().closed && tab === 'chat') { unread = 0; renderTabs(); } });
    const chatVisible = () => tab === 'chat' && !UI.panelState().closed;

    // ---------------- Combattimento ----------------
    function fightOrder() {
      return S.tokens.filter(tk => tk.fight).map((tk, i) => [tk, i])
        .sort((a, b) => (b[0].init ?? -1e9) - (a[0].init ?? -1e9) || a[1] - b[1]).map(x => x[0]);
    }
    const mayInit = tk => isGM() || (tk.owner && tk.owner === V.me);
    function rollInit(list) {
      list.forEach(tk => act('fight.roll', { ids: [tk.id], bonus: tk.sheet && SHEETS.has(tk.sheet) ? SHEETS.initBonus(tk.sheet) : 0 }).catch(none));
    }
    function renderFight() {
      if (!S) return;
      const f = S.fight, order = fightOrder(), gm = isGM();
      const cur = f.on ? order.findIndex(tk => tk.id === f.turn) : -1;
      const myTurn = cur >= 0 && order[cur].owner === V.me;
      // nastro dei turni sopra la mappa
      const rib = $('#ribbon');
      rib.hidden = !f.on || !order.length;
      if (!rib.hidden) {
        rib.innerHTML = `<div class="round">${t('fight.round')}<b>${f.round}</b></div><ol>${order.map((tk, i) => `<li data-id="${esc(tk.id)}" class="${i === cur ? 'now' : i < cur ? 'past' : ''}" title="${esc(tk.name)}">${avatar(tk.color, tk.name)}${tk.init ?? '–'}</li>`).join('')}</ol>` +
          (gm || myTurn ? `<button type="button" class="go" data-f="next" title="N">${t(gm && !myTurn ? 'fight.next' : 'fight.endTurn')}</button>` : '');
        UI.grips();
      }
      // pagina nel pannello
      const page = $('#page-fight');
      const mine = order.filter(tk => tk.owner === V.me && tk.init == null);
      const npcs = order.filter(tk => !tk.owner && tk.init == null);
      const row = (tk, i) => {
        const showHP = tk.hpMax > 0 && (gm || tk.owner), fr = Math.max(0, Math.min(1, tk.hp / tk.hpMax || 0));
        const ini = mayInit(tk) ? (tk.init == null && !f.on ? `<button type="button" data-f="roll" data-id="${esc(tk.id)}" title="${t('fight.rollHelp')}">d20</button>`
          : `<input data-init="${esc(tk.id)}" value="${tk.init ?? ''}" inputmode="numeric" title="${t('fight.initHelp')}">`) : (tk.init ?? '–');
        return `<div class="frow ${i === cur ? 'now' : ''} ${tk.hidden ? 'hid' : ''}" data-id="${esc(tk.id)}"><span class="ini">${ini}</span>${avatar(tk.color, tk.name)}
          <span class="t"><b>${esc(tk.name)}</b>${showHP ? `<small>${t('token.hp')} ${tk.hp}/${tk.hpMax}</small>` : ''}${tk.conds?.length ? `<span class="conds-mini">${tk.conds.map(c => `<span>${esc(condLabel(c.name))}${c.rounds ? ' ' + c.rounds : ''}</span>`).join('')}</span>` : ''}</span>
          <span class="end">${showHP ? `<span class="hpbar"><b style="width:${fr * 100}%;background:${hpColor(fr)}"></b></span>` : ''}${mayInit(tk) ? `<button type="button" class="out" data-f="out" data-id="${esc(tk.id)}" title="${t('fight.remove')}">×</button>` : ''}</span></div>`;
      };
      const foot = gm ? (f.on
        ? `<button type="button" class="tbtn" data-f="prev" title="${t('fight.prev')}">‹</button><button type="button" class="tbtn primary" data-f="next">${t('fight.next')}</button><button type="button" class="tbtn ghost" data-f="end">${t('fight.end')}</button>`
        : order.length ? `${npcs.length ? `<button type="button" class="tbtn" data-f="npcs">${t('fight.rollNpc')}</button>` : ''}<button type="button" class="tbtn primary" data-f="start">${t('fight.start')}</button><button type="button" class="tbtn ghost" data-f="end">${t('fight.clear')}</button>` : '')
        : (mine.length ? `<button type="button" class="tbtn primary" data-f="mine">${t('fight.rollMine')}</button>` : '') + (myTurn ? `<button type="button" class="tbtn primary" data-f="next">${t('fight.endTurn')}</button>` : '');
      const active = document.activeElement?.dataset?.init;
      page.innerHTML = `<div class="page-head"><h2>${t('tab.fight')}</h2>${f.on ? `<span class="tbtn ghost">${t('fight.roundN', { n: f.round })}</span>` : ''}</div>
        <div class="scroll">${order.length ? order.map(row).join('') + (f.on ? '' : `<p class="fight-tip">${t(gm ? 'fight.tipGM' : 'fight.tipPl')}</p>`)
          : `<div class="empty-page"><p>${t('fight.empty')}</p><p>${t('fight.emptyHelp')}</p>${gm && S.tokens.length ? `<button type="button" class="tbtn" data-f="all">${t('fight.addAll')}</button>` : ''}</div>`}</div>
        ${foot ? `<div class="fight-foot">${foot}</div>` : ''}`;
      if (active) { const i = page.querySelector(`[data-init="${CSS.escape(active)}"]`); i?.focus(); i?.select?.(); }
    }
    function fightClick(e) {
      const b = e.target.closest('[data-f]');
      if (!b) {
        const r = e.target.closest('.frow, #ribbon li');
        if (r && !e.target.closest('input')) { const tk = token(r.dataset.id); if (tk) { centerOn(tk); sel = new Set([tk.id]); renderTokens(); bars(); } }
        return;
      }
      const tk = token(b.dataset.id), order = fightOrder();
      switch (b.dataset.f) {
        case 'roll': rollInit([tk]); break;
        case 'out': act('fight.join', { id: tk.id, on: false }).catch(none); break;
        case 'npcs': rollInit(order.filter(x => !x.owner && x.init == null)); break;
        case 'mine': rollInit(order.filter(x => x.owner === V.me && x.init == null)); break;
        case 'all': act('fight.join', { ids: S.tokens.map(x => x.id), on: true }).catch(none); break;
        case 'start': act('fight.start').catch(none); break;
        case 'next': act('fight.next').catch(none); break;
        case 'prev': act('fight.prev').catch(none); break;
        case 'end': if (!S.fight.on || confirm(t('fight.endConfirm'))) act('fight.end').catch(none); break;
      }
    }
    $('#page-fight').onclick = fightClick;
    $('#ribbon').onclick = fightClick;
    $('#page-fight').addEventListener('keydown', e => {
      const id = e.target.dataset?.init;
      if (!id || e.key !== 'Enter') return;
      const v = e.target.value.trim();
      act('fight.init', { id, init: v === '' ? null : parseInt(v, 10) || 0 }).then(() => e.target.blur(), none);
    });

    // ---------------- Schede (dal modulo della partita) ----------------
    function renderSheets() {
      const body = $('#sheets-body'), head = $('#sheets-head');
      if (curSheet && SHEETS.has(curSheet) && !SHEETS.isFloating(curSheet) && body.firstElementChild?.id === 'sheet-' + curSheet) { head.hidden = true; return; }
      curSheet = null;
      head.hidden = false;
      if (!V?.system) return;
      if (!SHEETS.ready()) { head.innerHTML = `<h2>${t('tab.sheets')}</h2>`; body.innerHTML = `<p class="empty-page">${t('sheet.loading')}</p>`; return; }
      const kinds = SHEETS.kinds().filter(k => isGM() || k.players);
      head.innerHTML = `<h2>${t('tab.sheets')}</h2>` + kinds.map(k => `<button type="button" class="tbtn" data-kind="${esc(k.kind)}" title="${esc(t('sheet.new', { kind: k.label }))}">+ ${esc(k.label)}</button>`).join('');
      body.innerHTML = V.sheets.length ? `<div class="sheet-list">${V.sheets.map(sh => {
        const own = sh.owner && player(sh.owner);
        const tk = S.tokens.find(x => x.sheet === sh.id);
        return `<button type="button" class="row" data-sheet="${esc(sh.id)}">${avatar(tk?.color || own?.color || '#9aa3b6', sh.name, 'dot')}<span class="t"><b>${esc(sh.name)}</b><small>${esc(SHEETS.kinds().find(k => k.kind === sh.kind)?.label || sh.kind)}${own && sh.owner !== V.me ? ' · ' + esc(own.name) : ''}${isGM() || sh.owner === V.me || sh.access === 'edit' ? '' : ' · ' + t('sheet.readonly')}</small></span></button>`;
      }).join('')}</div>` : `<p class="empty-page">${t('sheet.none')}</p>`;
    }
    function openSheet(id) {
      if (!SHEETS.ready()) return UI.toast(t('sheet.loading'));
      if (SHEETS.isFloating(id)) return SHEETS.open(id);
      showTab('sheets', 'open');
      if (SHEETS.open(id, $('#sheets-body')) === true) { curSheet = id; $('#sheets-head').hidden = true; $('#sheets-body').scrollTop = 0; }
      return true;
    }
    $('#sheets-head').onclick = e => { const b = e.target.closest('[data-kind]'); if (b) newSheet(b.dataset.kind); };
    $('#sheets-body').addEventListener('click', e => { const b = e.target.closest('[data-sheet]'); if (b) openSheet(b.dataset.sheet); });
    function newSheet(kind, tk) {
      const k = SHEETS.kinds().find(x => x.kind === kind);
      textDialog(t('sheet.new', { kind: k ? k.label : kind }), tk ? tk.name : (isGM() ? '' : player(V.me)?.name || ''), name =>
        act('sheet.add', { kind, name, token: tk ? tk.id : '' }).then(r => {
          // la scheda arriva subito dopo con l'evento "sheet": la apriamo appena c'è
          const tryOpen = (n = 0) => { if (SHEETS.has(r.id)) openSheet(r.id); else if (n < 20) setTimeout(() => tryOpen(n + 1), 100); };
          tryOpen();
        }));
    }

    // ---------------- Scena (master) ----------------
    const IC = {
      edit: '<svg class="ic" viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
      eye: '<svg class="ic" viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    };
    function renderScenePanel() {
      if (!isGM() || !S) return;
      const m = S.map;
      const sceneItems = V.scenes.map(s => `
        <div class="item ${s.id === S.id ? 'cur' : ''}"><span class="t" data-a="switch" data-id="${esc(s.id)}" style="cursor:pointer">${esc(s.name)}${s.id === S.id ? ` <small>· ${t('scene.active')}</small>` : ''}</span>
          <span class="acts"><button class="ico-btn" data-a="rename" data-id="${esc(s.id)}" title="${t('scene.rename')}">${IC.edit}</button>${V.scenes.length > 1 ? `<button class="ico-btn" data-a="delscene" data-id="${esc(s.id)}" title="${t('scene.delete')}">×</button>` : ''}</span></div>`).join('');
      const tokenItems = S.tokens.map(tk => `
        <div class="item"><span class="dot" style="background:${esc(tk.color)};color:${ink(tk.color)}">${esc(initials(tk.name))}</span>
          <span class="t" data-a="center" data-id="${esc(tk.id)}" style="cursor:pointer">${esc(tk.name)} ${tk.hpMax ? `<small>· ${tk.hp}/${tk.hpMax}</small>` : ''}${tk.owner && player(tk.owner) ? ` <small>· ${esc(player(tk.owner).name)}</small>` : ''}</span>
          <span class="acts"><button class="ico-btn ${tk.hidden ? 'off' : ''}" data-a="vis" data-id="${esc(tk.id)}" title="${t(tk.hidden ? 'token.show' : 'token.hide')}">${IC.eye}</button><button class="ico-btn" data-a="edittok" data-id="${esc(tk.id)}" title="${t('token.edit')}">${IC.edit}</button></span></div>`).join('');
      const playerItems = players().map(p => `
        <div class="item"><span class="dot" style="background:${esc(p.color)};color:${ink(p.color)}">${esc(initials(p.name))}</span>
          <span class="t">${esc(p.name)} <small>· ${p.gm ? t('role.gm') : t(p.online ? 'player.online' : 'player.offline')}</small></span>
          ${p.gm ? '' : `<button class="ico-btn" data-a="kick" data-id="${esc(p.id)}" title="${t('player.kick')}">×</button>`}</div>`).join('');
      $('#scene-panel').innerHTML = `
        <h4>${t('scene.scenes')}</h4>${sceneItems}
        <button class="add-row" data-a="newscene">${t('scene.new')}</button>
        <h4>${t('scene.map')}</h4>
        <div class="item"><span class="t">${m.image ? t('map.image') : t('map.noImage')}<br><small>${m.cols} × ${m.rows} · 1 ${t('ruler.cell')} = ${m.scale.toLocaleString(I18N.lang)} ${esc(m.unit)}</small></span></div>
        <div class="btnrow"><button class="tbtn" data-a="upload">${t('map.upload')}</button><button class="tbtn" data-a="grid">${t('map.grid')}</button></div>
        <h4>${t('scene.fog')}</h4>
        <div class="btnrow"><button class="tbtn ${S.fog.on ? 'primary' : ''}" data-a="fogtoggle">${t(S.fog.on ? 'fog.on' : 'fog.off')}</button><button class="tbtn" data-a="fogcover">${t('fog.coverAll')}</button><button class="tbtn" data-a="fogreveal">${t('fog.revealAll')}</button></div>
        <h4>${t('scene.tokens')}</h4>${tokenItems || `<div class="item"><small>${t('scene.noTokens')}</small></div>`}
        <button class="add-row" data-a="addtok">${t('scene.addToken')}</button>
        <h4>${t('scene.players')}</h4>${playerItems}`;
    }
    $('#scene-panel').onclick = e => {
      const el = e.target.closest('[data-a]');
      if (!el) return;
      const id = el.dataset.id, tk = token(id);
      switch (el.dataset.a) {
        case 'switch': act('scene.switch', { id }).catch(none); break;
        case 'rename': textDialog(t('scene.rename'), V.scenes.find(s => s.id === id).name, v => act('scene.rename', { id, name: v })); break;
        case 'delscene': if (confirm(t('scene.deleteConfirm'))) act('scene.delete', { id }).catch(none); break;
        case 'newscene': newScene(); break;
        case 'upload': uploadMap(); break;
        case 'grid': mapDialog(); break;
        case 'fogtoggle': fogAction('fog.toggle', { on: !S.fog.on }); break;
        case 'fogcover': fogAction('fog.all', { cover: true }, t('fog.coveredAll')); break;
        case 'fogreveal': fogAction('fog.all', { cover: false }, t('fog.revealedAll')); break;
        case 'center': centerOn(tk); break;
        case 'vis': editToken(tk, { hidden: !tk.hidden }).catch(none); break;
        case 'edittok': tokenDialog(tk); break;
        case 'addtok': setTool('token'); break;
        case 'kick': if (confirm(t('player.kickConfirm', { name: player(id).name }))) act('player.kick', { id }).catch(none); break;
      }
    };

    // Scena vuota: per il master, i primi passi
    function renderEmpty() {
      const el = $('#empty');
      const empty = isGM() && tool === 'move' && !S.map.image && !S.tokens.length && !S.drawings.length && !emptyOff[S.id];
      el.hidden = !empty;
      if (!empty) return;
      el.innerHTML = `<h2>${t('empty.title')}</h2><p>${t('empty.text')}</p>
        <div class="row2"><button type="button" class="tbtn primary" data-e="upload">${t('map.upload')}</button><button type="button" class="tbtn" data-e="grid">${t('map.grid')}</button><button type="button" class="tbtn ghost" data-e="close">${t('empty.blank')}</button></div>
        <hr><p>${t('empty.invite')}</p><div class="row2"><code>${esc(code)}</code><button type="button" class="tbtn" data-e="copy">${t('menu.invite')}</button></div>`;
    }
    $('#empty').onclick = e => {
      const b = e.target.closest('[data-e]');
      if (!b) return;
      if (b.dataset.e === 'upload') uploadMap();
      if (b.dataset.e === 'grid') mapDialog();
      if (b.dataset.e === 'copy') copyInvite();
      if (b.dataset.e === 'close') { emptyOff[S.id] = true; renderEmpty(); }
    };

    // ---------------- Chat e dadi ----------------
    const log = $('#log');
    // sagome dei dadi (viewBox 50×54): contorno e spigoli
    const SHAPE = {
      4: ['M25 3L49 50H1z', 'M25 3v47'],
      6: ['M4 5h42a2 2 0 012 2v40a2 2 0 01-2 2H4a2 2 0 01-2-2V7a2 2 0 012-2z', ''],
      8: ['M25 1l24 26-24 26L1 27z', 'M1 27h48'],
      10: ['M25 1l24 21-24 31L1 22z', 'M1 22l24 9 24-9'],
      12: ['M25 2l23 17-9 32H11L2 19z', ''],
      20: ['M25 1l23 13v26L25 53 2 40V14z', 'M25 1v8M2 14l7 23M48 14l-7 23M2 40l7-3M48 40l-7-3M25 53v-6'],
    };
    const shapeOf = f => SHAPE[f] ? f : f === 100 ? 10 : 6;
    const dieSVG = f => { const s = SHAPE[shapeOf(f)]; return `<svg viewBox="0 0 50 54"><path class="f" d="${s[0]}"/>${s[1] ? `<path class="l" d="${s[1]}"/>` : ''}</svg>`; };
    const badge = (v, f, cls = '') => `<span class="die-badge d${shapeOf(f)} ${cls}">${dieSVG(f)}<b>${v}</b></span>`;
    // il primo d20 tenuto: 20 naturale o 1 naturale
    function natural(r) {
      const p = r.parts.find(x => x.count && x.faces === 20);
      if (!p) return 0;
      const i = p.results.findIndex((_, j) => !(p.dropped && p.dropped[j]));
      return i < 0 ? 0 : p.results[i];
    }
    function rollDet(r) {
      return esc(r.expr) + ' → ' + r.parts.map((p, i) => {
        const sign = p.sign < 0 ? '− ' : i ? '+ ' : '';
        if (!p.count) return sign + p.value;
        return `${sign}[${p.results.map((v, j) => p.dropped && p.dropped[j] ? `<span class="dropped">${v}</span>` : v).join(', ')}]`;
      }).join(' ');
    }
    const faceOf = r => r.parts.find(p => p.count)?.faces || 0;
    function evText(e) {
      const b = s => `<b>${esc(s)}</b>`;
      if (e.kind === 'turn') return e.name ? t('ev.turn', { round: e.round, name: b(e.name) }) : t('ev.turnGM', { round: e.round });
      if (e.kind === 'start') return t('ev.start');
      if (e.kind === 'end') return t('ev.end');
      if (e.kind === 'cond') return t('ev.cond', { name: b(e.name), cond: b(condLabel(e.cond)) });
      return '';
    }
    const applied = {}; // danni già applicati da questo client: id del messaggio → testo
    function msgHTML(m) {
      const who = `<span class="who" style="color:${esc(m.color)}">${esc(m.author)}</span>`;
      if (m.event && m.event.kind !== 'init') return `<div class="m ev ${m.event.kind}">${evText(m.event)}</div>`;
      if (m.dmg) return atkHTML(m);
      if (!m.roll) return `<div class="m">${who}<span class="txt">${COMP.links(esc(m.text))}</span></div>`;
      const r = m.roll, nat = natural(r), f = faceOf(r);
      const cls = nat === 20 ? 'crit' : nat === 1 ? 'fumble' : '';
      const label = m.event ? t('ev.init', { name: r.label }) : r.label;
      return `<div class="roll ${m.secret ? 'secret' : ''} ${cls}"><div class="what">${who}${m.secret ? ` <span class="how">· ${t('chat.secret')}</span>` : ''}<b>${esc(label || r.expr)}</b>
        <div class="det">${rollDet(r)}</div></div>${badge(r.total, f, cls)}</div>`;
    }
    function atkHTML(m) {
      const r = m.roll, d = m.dmg, nat = r ? natural(r) : 0, cls = nat === 20 ? 'crit' : nat === 1 ? 'fumble' : '';
      const label = (r || d).label;
      const col = (x, lbl, bcls) => `<div>${badge(x.total, faceOf(x) || 6, bcls)}<span><span class="lbl">${lbl}</span><span class="det">${rollDet(x)}</span></span></div>`;
      const done = applied[m.id];
      return `<div class="atk ${m.secret ? 'secret' : ''}"><div class="atk-head"><b style="color:${esc(m.color)}">${esc(m.author)}</b>${esc(label)}${m.crit ? ` · <b>${t('atk.crit')}</b>` : ''}${m.secret ? ` · ${t('chat.secret')}` : ''}</div>
        <div class="atk-body">${r ? col(r, t('atk.hit'), cls) : ''}${d ? col(d, `${t('atk.dmg')} <span class="dmgt">${esc(m.dmgType || '')}</span>`, '') : ''}</div>
        ${d && isGM() ? `<div class="atk-foot">${done ? `<span class="done">${esc(done)}</span>` : `<button type="button" class="tbtn" data-apply="${esc(m.id)}">${t('atk.apply')}</button><button type="button" class="tbtn ghost" data-apply="${esc(m.id)}" data-half="1">${t('atk.half')}</button>`}</div>` : ''}</div>`;
    }
    function renderChat() {
      log.innerHTML = chat.length ? chat.map(msgHTML).join('') : `<div class="m sys">${t('chat.welcome')}</div>`;
      $('#logbox').scrollTop = $('#logbox').scrollHeight;
    }
    function addMessage(m) {
      if (!chat.length) log.innerHTML = '';
      chat.push(m);
      if (chat.length > 300) chat.shift();
      const box = $('#logbox');
      const stick = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
      log.insertAdjacentHTML('beforeend', msgHTML(m));
      log.lastElementChild.classList.add('new');
      if (stick || m.authorId === V?.me) box.scrollTop = box.scrollHeight;
      if (!chatVisible() && m.authorId !== V?.me && !m.event) { unread++; renderTabs(); }
    }

    // Applicare i danni di un attacco a un token (master)
    let applyEl = null;
    function closeApply() { applyEl?.remove(); applyEl = null; }
    log.addEventListener('click', e => {
      const b = e.target.closest('[data-apply]');
      if (!b) return;
      const m = chat.find(x => x.id === b.dataset.apply);
      if (!m?.dmg) return;
      const n = b.dataset.half ? Math.floor(m.dmg.total / 2) : m.dmg.total;
      // prima i selezionati, poi chi combatte, poi gli altri
      const order = fightOrder();
      const list = [...[...sel].map(token).filter(Boolean), ...order, ...S.tokens].filter((x, i, a) => x.hpMax > 0 && a.indexOf(x) === i).slice(0, 12);
      closeApply();
      if (!list.length) return UI.toast(t('atk.noTarget'), true);
      applyEl = document.createElement('div');
      applyEl.className = 'applymenu';
      applyEl.innerHTML = `<div class="am-h">${t('atk.to', { n })}</div>` + list.map(tk => `<button type="button" data-id="${esc(tk.id)}">${avatar(tk.color, tk.name)}<span>${esc(tk.name)}</span><small>${tk.hp}/${tk.hpMax}</small></button>`).join('');
      document.body.appendChild(applyEl);
      const r = b.getBoundingClientRect();
      applyEl.style.left = Math.max(8, Math.min(r.left, innerWidth - applyEl.offsetWidth - 8)) + 'px';
      applyEl.style.top = Math.max(8, r.top - applyEl.offsetHeight - 6) + 'px';
      applyEl.onclick = ev => {
        const x = ev.target.closest('[data-id]');
        const tk = x && token(x.dataset.id);
        if (!tk) return;
        closeApply();
        const txt = t('atk.applied', { n, name: tk.name });
        editToken(tk, { hp: tk.hp - n }, txt).then(() => { applied[m.id] = txt; renderChat(); }, none);
      };
    });
    addEventListener('pointerdown', e => { if (applyEl && !applyEl.contains(e.target) && !e.target.closest('[data-apply]')) closeApply(); });

    $('#say').onsubmit = e => {
      e.preventDefault();
      const input = $('#say-in'), text = input.value.trim();
      if (!text) return;
      input.value = '';
      act('chat', { text }).catch(() => { if (!input.value) input.value = text; });
    };

    // Vassoio dei dadi: un clic aggiunge un dado, il clic destro lo toglie; «Lancia» li tira insieme.
    const FACES = [4, 6, 8, 10, 12, 20, 100];
    const pool = {};
    let adv = '';
    function renderDice() {
      $('#dice').innerHTML = FACES.map(f => `<button type="button" class="dk ${pool[f] ? 'sel' : ''}" data-d="${f}" title="${t('dice.help')}">${dieSVG(f)}d${f}${pool[f] ? `<span class="n">${pool[f]}</span>` : ''}</button>`).join('');
      const ex = expr();
      $('#throw').hidden = !ex;
      $('#throw').textContent = ex ? t('dice.throw', { expr: ex }) : '';
    }
    function expr() {
      return FACES.filter(f => pool[f]).map(f => f === 20 && adv && pool[f] === 1 ? `2d20${adv === 'adv' ? 'kh1' : 'kl1'}` : `${pool[f]}d${f}`).join('+');
    }
    $('#dice').onclick = e => {
      const b = e.target.closest('[data-d]');
      if (!b) return;
      const f = +b.dataset.d;
      pool[f] = Math.min(20, (pool[f] || 0) + 1);
      renderDice();
      $('#dice').querySelector(`[data-d="${f}"]`).classList.add('spin');
    };
    $('#dice').oncontextmenu = e => {
      const b = e.target.closest('[data-d]');
      if (!b) return;
      e.preventDefault();
      const f = +b.dataset.d;
      if (pool[f]) pool[f]--;
      renderDice();
    };
    $('#throw').onclick = e => {
      const ex = expr();
      if (!ex) return;
      FACES.forEach(f => { delete pool[f]; });
      renderDice();
      act('chat', { text: (e.shiftKey && isGM() ? '/gr ' : '/r ') + ex }).catch(none);
    };
    $('#adv').onclick = e => {
      const b = e.target.closest('[data-a]');
      if (!b) return;
      adv = b.dataset.a;
      $('#adv').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      // con vantaggio o svantaggio e nessun dado scelto, si tira subito il d20
      if (adv && !expr()) { pool[20] = 1; }
      renderDice();
    };

    // ---------------- Tastiera ----------------
    const keys = { v: 'move', m: 'ruler', d: 'draw', p: 'ping', e: 'erase', f: 'fog', t: 'token' };
    const tabKeys = { c: 'chat', i: 'fight', k: 'sheets', l: 'comp', s: 'scene' };
    addEventListener('keydown', e => {
      if (e.target.closest?.('input:not([type=file]):not([type=checkbox]), select, textarea') || document.querySelector('.dialog')) return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        if (k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
        if (k === 'y') { e.preventDefault(); redo(); }
        return;
      }
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (k === ' ') { spaceDown = true; e.preventDefault(); return; }
      if (k === 'escape') { closePop(); closeApply(); UI.closeMenu(); if (sel.size) { sel.clear(); renderTokens(); bars(); } return; }
      if ((k === 'delete' || k === 'backspace') && isGM() && sel.size) { deleteTokens([...sel]); return; }
      if (keys[k]) setTool(keys[k]);
      if (tabKeys[k]) {
        if (tab === tabKeys[k] && !UI.panelState().closed) UI.setPanel({ closed: true });
        else showTab(tabKeys[k], 'open');
      }
      if (k === 'n' && S?.fight.on) {
        const tk = token(S.fight.turn);
        if (isGM() || (tk && tk.owner === V.me)) act('fight.next').catch(none);
      }
      if (k === 'enter') { showTab('chat', 'open'); $('#say-in').focus(); e.preventDefault(); }
    });
    addEventListener('keyup', e => { if (e.key === ' ') spaceDown = false; });

    const roll = (ex, label) => act('chat', { text: `/r ${ex} # ${label}` }).catch(none);
    SHEETS.init({
      act, me: () => V?.me, isGM, players, roll,
      onModule: m => { COMP.setModule(m); if (V) onState(V); },
      onChange: () => { if (V) bars(); },
      onBack: () => { curSheet = null; renderSheets(); },
      onOpen: id => openSheet(id),
      onDock: (id, docked) => { if (!docked && curSheet === id) { curSheet = null; renderSheets(); } },
      onGone: id => { if (curSheet === id) { curSheet = null; renderSheets(); } },
    });
    // centro della vista, in caselle: lì il compendio mette i mostri
    const center = () => {
      const c = geom().cell, a = area();
      return { x: Math.max(0, Math.floor((a.w / 2 - view.x) / view.z / c)), y: Math.max(0, Math.floor((a.h / 2 - view.y) / view.z / c)) };
    };
    COMP.init({ act, isGM, roll, center, show: () => showTab('comp', 'open'), available: on => { compOn = on; if (V) renderTabs(); } });
    I18N.apply();
    renderDice();
    undoButtons();
    renderChat();
    connect();
    setInterval(() => { if (Object.keys(rulers).length) renderRulers(); }, 5000);
  }
}
