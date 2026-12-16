// LightWebVTT — interfaccia flottante: barre, finestre, menu, dialoghi, avvisi.
'use strict';

const UI = (() => {
  const $ = s => document.querySelector(s);
  let z = 10;
  let layoutKey = 'lvtt:layout';
  let layout = {};
  const save = () => { try { localStorage.setItem(layoutKey, JSON.stringify(layout)); } catch (e) { /* niente storage */ } };

  // Tiene un elemento flottante dentro lo schermo.
  function place(el, x, y) {
    x = Math.max(0, Math.min(innerWidth - el.offsetWidth, x));
    y = Math.max(0, Math.min(innerHeight - el.offsetHeight, y));
    Object.assign(el.style, { left: x + 'px', top: y + 'px', right: 'auto', bottom: 'auto' });
  }
  function remember(el) {
    const r = el.getBoundingClientRect();
    const win = el.classList.contains('win') && !el.classList.contains('min');
    layout[el.id] = { x: r.left, y: r.top, v: el.classList.contains('vertical'), hidden: el.hidden,
      w: win && r.width ? r.width : layout[el.id]?.w, h: win && r.height ? r.height : layout[el.id]?.h };
    save();
  }

  // Prepara un elemento flottante: posizione salvata, trascinamento, pulsanti della finestra.
  function setupFloat(el) {
    const s = layout[el.id];
    if (s) {
      if (el.classList.contains('bar')) el.classList.toggle('vertical', !!s.v);
      if (el.classList.contains('win') && s.hidden != null) el.hidden = s.hidden;
      if (s.w) { el.style.width = s.w + 'px'; el.style.height = s.h + 'px'; }
      requestAnimationFrame(() => place(el, s.x, s.y));
    }
    el.addEventListener('pointerdown', () => { el.style.zIndex = ++z; });
    el.querySelectorAll('.grip, .win-head b').forEach(h => h.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      e.preventDefault();
      const r = el.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
      el.classList.add('dragging');
      const move = ev => place(el, ev.clientX - dx, ev.clientY - dy);
      const up = () => {
        el.classList.remove('dragging');
        removeEventListener('pointermove', move);
        removeEventListener('pointerup', up);
        remember(el);
      };
      addEventListener('pointermove', move);
      addEventListener('pointerup', up);
    }));
    if (el.classList.contains('bar')) {
      el.querySelector('.grip').addEventListener('dblclick', () => {
        el.classList.toggle('vertical');
        requestAnimationFrame(() => { const r = el.getBoundingClientRect(); place(el, r.left, r.top); remember(el); });
      });
    }
    if (el.classList.contains('win')) {
      el.querySelector('[data-close]').onclick = () => showWin(el, false);
      el.querySelector('[data-min]').onclick = () => el.classList.toggle('min');
      el.querySelector('.win-head b').ondblclick = () => el.classList.toggle('min');
      let t;
      new ResizeObserver(() => {
        clearTimeout(t);
        t = setTimeout(() => { if (!el.hidden && !el.classList.contains('min')) remember(el); }, 300);
      }).observe(el);
    }
  }

  // Rende trascinabili barre e finestre e ripristina la disposizione salvata.
  function initFloats(key) {
    layoutKey = key;
    try { layout = JSON.parse(localStorage.getItem(key)) || {}; } catch (e) { layout = {}; }
    document.querySelectorAll('.float').forEach(setupFloat);
    document.querySelectorAll('[data-win]').forEach(b => {
      const win = document.getElementById(b.dataset.win);
      b.classList.toggle('on', !win.hidden);
      b.addEventListener('click', () => showWin(win, win.hidden));
    });
    // dopo un ridimensionamento della finestra del browser, nulla resta fuori schermo
    addEventListener('resize', () => document.querySelectorAll('.float').forEach(el => {
      const r = el.getBoundingClientRect();
      if (!el.hidden) place(el, r.left, r.top);
    }));
  }

  const winListeners = [];
  function showWin(win, show) {
    win.hidden = !show;
    if (show) {
      win.classList.remove('min');
      win.style.zIndex = ++z;
      const r = win.getBoundingClientRect();
      place(win, r.left, r.top);
    }
    document.querySelectorAll(`[data-win="${win.id}"]`).forEach(b => b.classList.toggle('on', show));
    remember(win);
    winListeners.forEach(f => f(win, show));
  }
  const onWin = f => winListeners.push(f);

  function resetLayout() {
    try { localStorage.removeItem(layoutKey); } catch (e) { /* niente storage */ }
    location.reload();
  }

  // ---- Menu a tendina: items = [{label, act, on, sep, danger}] ----
  const menu = $('#menu');
  let menuOwner = null;
  function openMenu(anchor, items) {
    if (!menu.hidden && menuOwner === anchor) return closeMenu();
    menuOwner = anchor;
    menu.innerHTML = items.map((it, i) => it.sep ? '<hr>'
      : `<button data-i="${i}" class="${it.on ? 'on' : ''} ${it.danger ? 'danger' : ''}">${LVTT.esc(it.label)}</button>`).join('');
    menu.hidden = false;
    menu.style.zIndex = ++z;
    const r = anchor.getBoundingClientRect();
    menu.style.left = Math.max(4, Math.min(r.left, innerWidth - menu.offsetWidth - 4)) + 'px';
    const below = r.bottom + 4 + menu.offsetHeight < innerHeight;
    menu.style.top = (below ? r.bottom + 4 : Math.max(4, r.top - menu.offsetHeight - 4)) + 'px';
    menu.onclick = e => {
      const b = e.target.closest('button[data-i]');
      if (!b) return;
      closeMenu();
      items[b.dataset.i].act?.();
    };
  }
  function closeMenu() { menu.hidden = true; menuOwner = null; }
  addEventListener('pointerdown', e => { if (!menu.hidden && !menu.contains(e.target) && !menuOwner?.contains(e.target)) closeMenu(); });

  // ---- Dialogo modale: html del contenuto, onSubmit(form) → false per non chiudere ----
  // side: il dialogo sta di lato e non oscura la mappa (per vedere un'anteprima dal vivo)
  function dialog(html, onSubmit, onClose, side) {
    const wrap = document.createElement('div');
    wrap.className = 'dialog' + (side ? ' side' : '');
    wrap.innerHTML = `<form>${html}</form>`;
    document.body.appendChild(wrap);
    const form = wrap.firstChild;
    const close = () => { wrap.remove(); removeEventListener('keydown', esc); onClose?.(); };
    const esc = e => { if (e.key === 'Escape') close(); };
    addEventListener('keydown', esc);
    wrap.addEventListener('pointerdown', e => { if (e.target === wrap) close(); });
    form.querySelectorAll('[data-cancel]').forEach(b => { b.type = 'button'; b.onclick = close; });
    form.onsubmit = async e => {
      e.preventDefault();
      if (await onSubmit(form) !== false) close();
    };
    form.querySelector('input:not([type=hidden]), select, button')?.focus();
    return { form, close };
  }

  // ---- Avvisi ----
  let toastEl;
  function toast(msg, bad) {
    toastEl?.remove();
    toastEl = document.createElement('div');
    toastEl.className = 'toast' + (bad ? ' bad' : '');
    toastEl.textContent = msg;
    document.body.appendChild(toastEl);
    const el = toastEl;
    setTimeout(() => el.remove(), bad ? 4000 : 2500);
  }
  const hint = $('#hint');
  let hintT;
  function showHint(msg) {
    hint.textContent = msg;
    hint.style.opacity = 1;
    clearTimeout(hintT);
    hintT = setTimeout(() => { hint.style.opacity = 0; }, 4000);
  }

  // finestre create dopo l'avvio (es. le schede)
  const addFloat = setupFloat;
  const raise = el => { el.style.zIndex = ++z; };
  const wasOpen = id => layout[id] ? layout[id].hidden === false : false;

  return { initFloats, addFloat, raise, wasOpen, showWin, onWin, resetLayout, openMenu, closeMenu, dialog, toast, showHint, place };
})();
