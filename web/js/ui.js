// LightWebVTT — interfaccia: barre spostabili, pannello, finestre staccate, menu, dialoghi, avvisi.
'use strict';

const UI = (() => {
  const $ = s => document.querySelector(s);
  let z = 20;
  let key = 'lvtt:layout2';
  let saved = {};   // id → [x, y] delle barre spostate; panel: {float, closed, x, y, w, h}
  const save = () => { try { localStorage.setItem(key, JSON.stringify(saved)); } catch (e) { /* niente storage */ } };
  const phone = () => matchMedia('(max-width: 700px)').matches;

  // ---- Barre spostabili ----
  // Ogni barra ha un posto predefinito (nel CSS) e una maniglia che compare al passaggio del mouse.
  // Trascinata, la barra resta dove la si lascia; doppio click sulla maniglia la rimette al suo posto.
  let movable = [];
  function place(el) {
    const p = saved[el.id];
    ['left', 'top', 'right', 'bottom', 'transform'].forEach(k => { el.style[k] = ''; });
    if (!p || phone()) return;
    if (el.id === 'panel' && !document.body.classList.contains('floating')) return;
    const x = Math.max(0, Math.min(innerWidth - 60, p[0])), y = Math.max(0, Math.min(innerHeight - 40, p[1]));
    Object.assign(el.style, { left: x + 'px', top: y + 'px', right: 'auto', bottom: 'auto', transform: 'none' });
  }
  // aggiunge la maniglia se manca (le barre che si ridisegnano la perdono) e rimette la barra al suo posto
  function grips() {
    movable.forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      if (![...el.children].some(c => c.classList.contains('grip'))) {
        const g = document.createElement('span');
        g.className = 'grip';
        g.title = I18N.t('ui.grip');
        el.prepend(g);
      }
      place(el);
    });
  }
  addEventListener('pointerdown', e => {
    const g = e.target.closest?.('.grip');
    if (!g || e.button !== 0) return;
    const el = g.parentNode;
    if (!movable.includes(el.id)) return;
    e.preventDefault();
    const r = el.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    el.classList.add('moving');
    const mv = ev => { saved[el.id] = [Math.round(ev.clientX - dx), Math.round(ev.clientY - dy)]; place(el); };
    const up = () => { el.classList.remove('moving'); removeEventListener('pointermove', mv); removeEventListener('pointerup', up); save(); };
    addEventListener('pointermove', mv);
    addEventListener('pointerup', up);
  });
  addEventListener('dblclick', e => {
    const g = e.target.closest?.('.grip');
    if (!g || !movable.includes(g.parentNode.id)) return;
    delete saved[g.parentNode.id];
    save();
    place(g.parentNode);
  });
  addEventListener('resize', () => movable.forEach(id => { const el = document.getElementById(id); if (el) place(el); }));

  // ---- Pannello: attaccato a destra, chiuso, o staccato come finestra ----
  const panelListeners = [];
  function panelState() {
    const b = document.body.classList;
    return { closed: b.contains('closed'), floating: b.contains('floating') };
  }
  function setPanel(st) {
    const b = document.body.classList;
    if ('closed' in st) b.toggle('closed', st.closed);
    if ('floating' in st) b.toggle('floating', st.floating);
    saved.panelState = panelState();
    const p = $('#panel');
    if (p) {
      if (b.contains('floating') && !phone() && saved.panelSize) { p.style.width = saved.panelSize[0] + 'px'; p.style.height = saved.panelSize[1] + 'px'; }
      else { p.style.width = ''; p.style.height = ''; }
      place(p);
    }
    save();
    panelListeners.forEach(f => f(panelState()));
  }
  const onPanel = f => panelListeners.push(f);

  function initLayout(k, ids) {
    key = k;
    try { saved = JSON.parse(localStorage.getItem(key)) || {}; } catch (e) { saved = {}; }
    movable = ids;
    const st = saved.panelState || {};
    // sul telefono il pannello parte chiuso: la mappa prima di tutto
    setPanel({ closed: phone() ? true : !!st.closed, floating: !!st.floating });
    grips();
    // la grandezza del pannello staccato si ricorda
    const p = $('#panel');
    if (p && window.ResizeObserver) {
      let t;
      new ResizeObserver(() => {
        clearTimeout(t);
        t = setTimeout(() => {
          if (!document.body.classList.contains('floating') || phone() || !p.offsetWidth) return;
          saved.panelSize = [p.offsetWidth, p.offsetHeight];
          save();
        }, 300);
      }).observe(p);
    }
  }
  function resetLayout() {
    saved = {};
    save();
    document.querySelectorAll('.float.win').forEach(w => { w.style.left = ''; w.style.top = ''; });
    setPanel({ closed: false, floating: false });
    grips();
  }

  // ---- Finestre staccate (schede): trascinabili dalla testata ----
  function addFloat(el) {
    el.addEventListener('pointerdown', () => { el.style.zIndex = ++z; });
    el.querySelectorAll('.win-head').forEach(h => h.addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.target.closest('button, select, input')) return;
      e.preventDefault();
      const r = el.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
      const move = ev => {
        const x = Math.max(0, Math.min(innerWidth - 80, ev.clientX - dx)), y = Math.max(0, Math.min(innerHeight - 40, ev.clientY - dy));
        Object.assign(el.style, { left: x + 'px', top: y + 'px' });
      };
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
      addEventListener('pointermove', move);
      addEventListener('pointerup', up);
    }));
  }
  const raise = el => { el.style.zIndex = ++z; };

  // ---- Menu a tendina: items = [{label, act, on, sep, danger}] ----
  const menu = $('#menu');
  let menuOwner = null;
  function openMenu(anchor, items) {
    if (!menu) return;
    if (!menu.hidden && menuOwner === anchor) return closeMenu();
    menuOwner = anchor;
    menu.innerHTML = items.map((it, i) => it.sep ? '<hr>'
      : `<button type="button" data-i="${i}" class="${it.on ? 'on' : ''} ${it.danger ? 'danger' : ''}">${LVTT.esc(it.label)}</button>`).join('');
    menu.hidden = false;
    menu.style.zIndex = ++z + 30;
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
  function closeMenu() { if (menu) menu.hidden = true; menuOwner = null; }
  addEventListener('pointerdown', e => { if (menu && !menu.hidden && !menu.contains(e.target) && !menuOwner?.contains(e.target)) closeMenu(); });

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

  // ---- Avvisi: un testo, oppure {html, undo, cls, ms} ----
  let toastEl;
  function toast(msg, bad, o = {}) {
    toastEl?.remove();
    const el = toastEl = document.createElement('div');
    el.className = 'toast' + (bad ? ' bad' : '') + (o.cls ? ' ' + o.cls : '');
    const span = document.createElement('span');
    if (o.html) span.innerHTML = msg; else span.textContent = msg;
    el.appendChild(span);
    if (o.undo) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tbtn';
      b.textContent = I18N.t('undo.undo');
      b.onclick = () => { el.remove(); o.undo(); };
      el.appendChild(b);
    }
    document.body.appendChild(el);
    setTimeout(() => el.remove(), o.ms || (bad ? 4000 : o.undo ? 6000 : 2600));
  }
  const hint = $('#hint');
  let hintT;
  function showHint(msg) {
    if (!hint) return;
    hint.textContent = msg;
    hint.style.opacity = 1;
    clearTimeout(hintT);
    hintT = setTimeout(() => { hint.style.opacity = 0; }, 4000);
  }

  return { initLayout, grips, place, setPanel, panelState, onPanel, resetLayout, addFloat, raise, openMenu, closeMenu, dialog, toast, showHint, phone };
})();
