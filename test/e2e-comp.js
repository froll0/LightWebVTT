// Test end-to-end del compendio (modulo SRD 5.2) nel browser.
// Come test/e2e.js: avvia un server su 127.0.0.1:8099 e poi
//   node test/e2e-comp.js         (SHOTS=cartella per salvare le immagini)
const { chromium } = require('playwright');
const B = process.env.LVTT_URL || 'http://127.0.0.1:8099';
const SHOTS = process.env.SHOTS;

(async () => {
  const b = await chromium.launch();
  const errs = [];
  const ok = (cond, msg) => { if (!cond) throw new Error('FALLITO: ' + msg); console.log('ok -', msg); };
  const mk = async () => {
    const ctx = await b.newContext({ viewport: { width: 1400, height: 860 }, locale: 'it-IT' });
    const p = await ctx.newPage();
    p.on('pageerror', e => errs.push('pageerror: ' + e.message));
    p.on('console', m => m.type() === 'error' && errs.push('console: ' + m.text()));
    p.on('dialog', d => d.accept());
    return p;
  };
  const shot = (p, name) => SHOTS && p.screenshot({ path: `${SHOTS}/${name}.png` });

  // ---- partita con il sistema SRD 5.2 ----
  const gm = await mk();
  await gm.goto(B);
  await gm.waitForSelector('#c-sys option[value="srd52"]', { state: 'attached' });
  await gm.fill('#c-name', 'Compendio di prova');
  await gm.fill('#c-pw', 'segreta');
  await gm.click('#c-go');
  await gm.waitForURL(/\/t\//);
  const code = gm.url().split('/t/')[1];
  await gm.waitForSelector('#tabs [data-tab=comp]');
  ok(true, 'la linguetta Compendio compare con il modulo');

  const pl = await mk();
  await pl.goto(B + '/p/' + code);
  await pl.fill('#j-name', 'Arianna');
  await pl.click('#join button');
  await pl.waitForURL(/\/t\//);
  await pl.waitForSelector('#tabs [data-tab=comp]');

  // ---- ricerca e lettura ----
  await gm.keyboard.press('l');
  await gm.waitForSelector('#page-comp:not([hidden]) #comp-res [data-entry]');
  ok(await gm.$$eval('#comp-cat button', x => x.length) === 9, 'una categoria per raccolta, più Tutto');
  await gm.click('#comp-cat button:has-text("Mostri")');
  await gm.fill('#comp-q', 'goblin');
  await gm.waitForSelector('#comp-res [data-entry="monsters/goblin-boss"]');
  await gm.click('#comp-res [data-entry="monsters/goblin-warrior"]');
  await gm.waitForSelector('#comp-det h3:has-text("Guerriero goblin")');
  ok(await gm.$$eval('#comp-det h3 .tag', x => x.length) === 0, 'i mostri sono tradotti: niente segno «in inglese»');
  await gm.waitForSelector('#comp-det :text-is("Azioni")');
  ok(true, 'il blocco statistiche è in italiano');
  ok(await gm.$$eval('#comp-det table.ct', x => x.length) === 1, 'le caratteristiche sono una tabella');

  // un tiro dal compendio finisce in chat con il nome della voce
  await gm.click('#comp-det [data-roll="1d20+4"]');
  await gm.waitForSelector('#log .roll:has-text("Guerriero goblin · Scimitarra")', { state: 'attached' });
  ok(true, 'i dadi del compendio tirano in chat');

  // ---- il master mette il mostro sulla mappa ----
  await gm.click('#comp-det [data-place]');
  await gm.waitForSelector('.token title:text-is("Guerriero goblin")', { state: 'attached' });
  await gm.keyboard.press('k');
  await gm.click('#sheets-body [data-sheet]:has-text("Guerriero goblin")');
  await gm.waitForSelector('#sheets-body .sheet .win-head b:text-is("Guerriero goblin")');
  ok(await gm.inputValue('.sheet input[data-f="ac"]') === '15', 'il mostro ha la sua scheda con CA 15');
  await shot(gm, 'compendio');

  // ---- mostra in chat: il collegamento apre la voce anche al giocatore ----
  await gm.keyboard.press('l');
  await gm.click('#comp-det [data-chat]');
  await pl.waitForSelector('#log [data-comp="monsters/goblin-warrior"]');
  ok(!(await pl.$('#tabs [data-tab=comp].on')), 'il giocatore non ha ancora il compendio aperto');
  await pl.click('#log [data-comp="monsters/goblin-warrior"]');
  await pl.waitForSelector('#page-comp:not([hidden]) #comp-det h3:has-text("Guerriero goblin")');
  ok(!(await pl.$('#comp-det [data-place]')), 'il giocatore non può mettere mostri sulla mappa');

  // ---- il giocatore aggiunge un incantesimo alla propria scheda ----
  await pl.click('#tabs [data-tab=sheets]');
  await pl.click('#sheets-head [data-kind=character]');
  await pl.click('.dialog .primary');
  await pl.waitForSelector('#sheets-body .sheet');
  await pl.click('#sheets-body .sheet [data-back]'); // si aggiunge anche a scheda chiusa
  await pl.keyboard.press('l');
  await pl.click('#comp-back');
  await pl.fill('#comp-q', 'fireb');
  await pl.click('#comp-cat button:has-text("Tutto")');
  await pl.waitForSelector('#comp-res [data-entry="spells/fireball"]');
  await pl.click('#comp-res [data-entry="spells/fireball"]');
  await pl.waitForSelector('#comp-det h3:has-text("Palla di fuoco")');
  ok((await pl.textContent('#comp-det h3 .orig')).includes('Fireball'), 'accanto al nome italiano c\'è quello originale');
  ok((await pl.textContent('#comp-res [data-entry="spells/fireball"]')).includes('Invocazione di 3° livello'), 'anche il riassunto è in italiano');
  await pl.click('#comp-det [data-add]');
  await pl.waitForSelector('.toast:has-text("Palla di fuoco aggiunto a Arianna")');
  await pl.keyboard.press('k');
  await pl.click('#sheets-body [data-sheet]:has-text("Arianna")');
  await pl.waitForFunction(() => [...document.querySelectorAll('.sheet [data-list="spells"] input[data-lc="name"]')].some(x => x.value === 'Palla di fuoco'));
  ok(true, 'Palla di fuoco è nella lista degli incantesimi, con il nome italiano');
  await pl.waitForTimeout(300);
  await pl.reload();
  await pl.waitForSelector('#tabs [data-tab=sheets]');
  await pl.keyboard.press('k');
  await pl.click('#sheets-body [data-sheet]:has-text("Arianna")');
  await pl.waitForSelector('.sheet [data-list="spells"]', { state: 'attached' });
  await pl.waitForFunction(() => [...document.querySelectorAll('.sheet [data-list="spells"] input[data-lc="name"]')].some(x => x.value === 'Palla di fuoco'));
  ok(true, 'e ci resta dopo la ricarica');

  // ---- una classe: la riga del livello, poi "aggiungi alla scheda" con conferma ----
  const sw = '.sheet';
  await pl.fill(`${sw} input[data-f="level"]`, '3');
  await pl.press(`${sw} input[data-f="level"]`, 'Tab');
  await pl.click('#tabs [data-tab=comp]');
  if (await pl.isVisible('#comp-back')) await pl.click('#comp-back');
  await pl.click('#comp-cat button:has-text("Classi")');
  await pl.fill('#comp-q', 'ranger');
  await pl.click('#comp-res [data-entry="classes/ranger"]');
  await pl.waitForSelector('#comp-det h3:text-is("Ranger")');
  ok(await pl.$eval('#comp-det tr.me td', x => x.textContent) === '3', 'la tabella dei livelli evidenzia il livello 3');
  await pl.click('#comp-det [data-add]');
  await pl.waitForSelector('#comp-det .ask [data-aok]');
  const ask = await pl.textContent('#comp-det .ask');
  ok(ask.includes('Ranger') && ask.includes('d10') && ask.includes('Nemico prescelto') && !ask.includes('Attacco extra'), 'la conferma elenca classe, dado vita e i privilegi fino al livello 3');
  await shot(pl, 'classe');
  await pl.click('#comp-det [data-aok]');
  await pl.waitForSelector('.toast:has-text("Ranger aggiunto a Arianna")');
  ok(await pl.inputValue(`${sw} input[data-f="class"]`) === 'Ranger' && await pl.inputValue(`${sw} input[data-f="hitDie"]`) === 'd10', 'classe e dado vita sono nella scheda');
  const feats = await pl.$eval(`${sw} textarea[data-f="classFeatures"]`, x => x.value);
  ok(feats.includes('Liv. 1 · Nemico prescelto:') && feats.includes('Liv. 3 · Sottoclasse del ranger:') && !feats.includes('Liv. 5'), 'i privilegi fino al livello 3 sono nei Privilegi di classe');
  await pl.click('#comp-det [data-add]');
  await pl.waitForSelector('#comp-det .ask');
  ok((await pl.textContent('#comp-det .ask')).includes('niente di nuovo'), 'ripetuto allo stesso livello non aggiunge niente');
  await pl.click('#comp-det [data-ano]');
  // il collegamento agli incantesimi della classe filtra la raccolta
  await pl.click('#comp-det [data-find="spells/ranger"]');
  await pl.waitForSelector('#comp-res .tagf');
  await pl.waitForSelector('#comp-res [data-entry="spells/hunters-mark"]');
  ok(!(await pl.$('#comp-res [data-entry="spells/fireball"]')), 'gli incantesimi del ranger, senza Fireball');
  await pl.click('#comp-res [data-untag]');
  await pl.waitForSelector('#comp-res [data-entry="spells/fireball"]');
  ok(true, 'il filtro si toglie');

  // ---- lingua ----
  await pl.click('#btn-menu');
  await pl.click('#menu button:has-text("English")');
  await pl.waitForSelector('#comp-cat button:text-is("Spells")');
  ok(true, 'le categorie cambiano lingua');

  if (errs.length) { console.log(errs.join('\n')); process.exit(1); }
  console.log('OK: tutti i passaggi sul compendio sono riusciti');
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
