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
  await gm.click('#create button');
  await gm.waitForURL(/\/t\//);
  const code = gm.url().split('/t/')[1];
  await gm.waitForSelector('#btn-comp:not([hidden])');
  ok(true, 'il pulsante Compendio compare con il modulo');

  const pl = await mk();
  await pl.goto(B + '/p/' + code);
  await pl.fill('#j-name', 'Arianna');
  await pl.click('#join button');
  await pl.waitForURL(/\/t\//);
  await pl.waitForSelector('#btn-comp:not([hidden])');

  // ---- ricerca e lettura ----
  await gm.keyboard.press('l');
  await gm.waitForSelector('#win-comp:not([hidden]) #comp-res [data-entry]');
  ok(await gm.$$eval('#comp-cat button', x => x.length) === 8, 'una categoria per raccolta, più Tutto');
  await gm.click('#comp-cat button:has-text("Mostri")');
  await gm.fill('#comp-q', 'goblin');
  await gm.waitForSelector('#comp-res [data-entry="monsters/goblin-boss"]');
  await gm.click('#comp-res [data-entry="monsters/goblin-warrior"]');
  await gm.waitForSelector('#comp-det h3:text-is("Goblin Warrior")');
  ok(await gm.$$eval('#comp-det table.ct', x => x.length) === 1, 'le caratteristiche sono una tabella');

  // un tiro dal compendio finisce in chat con il nome della voce
  await gm.click('#comp-det [data-roll="1d20+4"]');
  await gm.waitForSelector('#log .roll .label:has-text("Goblin Warrior · Scimitar")');
  ok(true, 'i dadi del compendio tirano in chat');

  // ---- il master mette il mostro sulla mappa ----
  await gm.click('#comp-det [data-place]');
  await gm.waitForSelector('.token title:text-is("Goblin Warrior")', { state: 'attached' });
  await gm.keyboard.press('k');
  await gm.click('#menu button:has-text("Goblin Warrior")');
  await gm.waitForSelector('.sheet-win:not([hidden]) .win-head b:text-is("Scheda · Goblin Warrior")');
  ok(await gm.inputValue('.sheet-win:not([hidden]) input[data-f="ac"]') === '15', 'il mostro ha la sua scheda con CA 15');
  await shot(gm, 'compendio');

  // ---- mostra in chat: il collegamento apre la voce anche al giocatore ----
  await gm.click('.sheet-win:not([hidden]) [data-close]');
  await gm.click('#comp-det [data-chat]');
  await pl.waitForSelector('#log [data-comp="monsters/goblin-warrior"]');
  ok(!(await pl.$('#btn-comp.on')), 'il giocatore non ha ancora il compendio aperto');
  await pl.click('#log [data-comp="monsters/goblin-warrior"]');
  await pl.waitForSelector('#win-comp:not([hidden]) #comp-det h3:text-is("Goblin Warrior")');
  ok(!(await pl.$('#comp-det [data-place]')), 'il giocatore non può mettere mostri sulla mappa');

  // ---- il giocatore aggiunge un incantesimo alla propria scheda ----
  await pl.click('#btn-sheets');
  await pl.click('#menu button:has-text("Nuova scheda: Personaggio")');
  await pl.click('.dialog .primary');
  await pl.waitForSelector('.sheet-win:not([hidden])');
  await pl.click('.sheet-win:not([hidden]) [data-close]'); // si aggiunge anche a scheda chiusa
  await pl.fill('#comp-q', 'fireb');
  await pl.click('#comp-cat button:has-text("Tutto")');
  await pl.waitForSelector('#comp-res [data-entry="spells/fireball"]');
  await pl.click('#comp-res [data-entry="spells/fireball"]');
  await pl.waitForSelector('#comp-det h3:text-is("Fireball")');
  await pl.click('#comp-det [data-add]');
  await pl.waitForSelector('.toast:has-text("Fireball aggiunto a Arianna")');
  await pl.click('#btn-sheets');
  await pl.click('#menu button:has-text("Arianna")');
  await pl.waitForFunction(() => [...document.querySelectorAll('.sheet-win [data-list="spells"] input[data-lc="name"]')].some(x => x.value === 'Fireball'));
  ok(true, 'Fireball è nella lista degli incantesimi');
  await pl.waitForTimeout(300);
  await pl.reload();
  await pl.waitForSelector('.sheet-win:not([hidden]) [data-list="spells"]', { state: 'attached' });
  await pl.waitForFunction(() => [...document.querySelectorAll('.sheet-win [data-list="spells"] input[data-lc="name"]')].some(x => x.value === 'Fireball'));
  ok(true, 'e ci resta dopo la ricarica');

  // ---- lingua ----
  await pl.click('#btn-menu');
  await pl.click('#menu button:has-text("English")');
  await pl.waitForSelector('#comp-cat button:text-is("Spells")');
  ok(true, 'le categorie cambiano lingua');

  if (errs.length) { console.log(errs.join('\n')); process.exit(1); }
  console.log('OK: tutti i passaggi sul compendio sono riusciti');
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
