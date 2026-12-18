// Barra di navigazione dei mockup e note di progettazione numerate.
// Serve solo per la revisione: non farà parte dell'applicazione.
(function () {
  const params = new URLSearchParams(location.search);
  const page = document.body.dataset.page;
  const ruolo = params.get('ruolo') || 'master';

  const links = [
    ['home.html', 'Home', page === 'home'],
    ['tavolo.html?ruolo=master', 'Tavolo · Master', page === 'tavolo' && ruolo === 'master'],
    ['tavolo.html?ruolo=giocatore', 'Tavolo · Giocatore', page === 'tavolo' && ruolo === 'giocatore'],
    ['combattimento.html?ruolo=master', 'v0.5 · Master', page === 'v05' && ruolo === 'master'],
    ['combattimento.html?ruolo=giocatore', 'v0.5 · Giocatore', page === 'v05' && ruolo === 'giocatore'],
    ['nuovo.html?ruolo=master', 'Nuovo aspetto', false],
    ['compendio.html', 'Compendio', page === 'compendio'], ['admin.html', 'Moduli del server', page === 'admin'], ['store.html', 'Sito dello store', page === 'store'],
  ];
  const bar = document.createElement('div');
  bar.className = 'mock-bar';
  bar.innerHTML = '<span>MOCKUP</span>' +
    links.map(([h, t, on]) => `<a href="${h}" class="${on ? 'on' : ''}">${t}</a>`).join('') +
    '<button type="button" id="toggle-notes">Note</button>';
  document.body.appendChild(bar);

  // numera ogni elemento con data-note visibile
  const notes = [...document.querySelectorAll('[data-note]')]
    .filter(el => el.getClientRects().length > 0);
  const list = document.createElement('div');
  list.className = 'notes-list';
  list.innerHTML = '<b>Note di progettazione</b><ol>' +
    notes.map(el => `<li>${el.dataset.note}</li>`).join('') + '</ol>';
  notes.forEach((el, i) => {
    const b = document.createElement('span');
    b.className = 'note-badge';
    b.textContent = i + 1;
    el.appendChild(b);
  });
  document.body.appendChild(list);
  document.getElementById('toggle-notes').onclick = () => document.body.classList.toggle('notes');
  if (params.has('note')) document.body.classList.add('notes');
})();
