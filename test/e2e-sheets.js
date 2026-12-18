// Test end-to-end delle schede (modulo SRD 5.2) nel browser.
// Come test/e2e.js: avvia un server su 127.0.0.1:8099 e poi
//   node test/e2e-sheets.js         (SHOTS=cartella per salvare le immagini)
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

  // ---- il master crea una partita con il sistema SRD 5.2 ----
  const gm = await mk();
  await gm.goto(B);
  await gm.waitForSelector('#c-sys option[value="srd52"]', { state: 'attached' });
  ok(await gm.$eval('#c-sys', s => s.value) === 'srd52', 'SRD 5.2 proposto alla creazione');
  await gm.fill('#c-name', 'Schede di prova');
  await gm.fill('#c-pw', 'segreta');
  await gm.click('#c-go');
  await gm.waitForURL(/\/t\//);
  const code = gm.url().split('/t/')[1];
  await gm.waitForSelector('#tabs [data-tab=sheets]');

  const join = async name => {
    const p = await mk();
    await p.goto(B + '/p/' + code);
    await p.fill('#j-name', name);
    await p.click('#join button');
    await p.waitForURL(/\/t\//);
    await p.waitForSelector('#tabs [data-tab=sheets]');
    return p;
  };
  const pl = await join('Arianna');
  const other = await join('Bruno');

  // ---- il giocatore crea la propria scheda dal pulsante Schede ----
  await pl.keyboard.press('k');
  await pl.click('#sheets-head [data-kind=character]');
  ok(await pl.inputValue('.dialog input') === 'Arianna', 'il nome proposto è quello del giocatore');
  await pl.click('.dialog .primary');
  const win = await pl.waitForSelector('#sheets-body .sheet');
  ok(await win.$eval('.win-head b', e => e.textContent) === 'Arianna', 'la scheda si apre nel pannello');

  // caratteristiche: DES 17 → +3; Furtività con maestria → +3 + 2×2 = +7
  const dex = await win.$('.abx:nth-child(2) input[data-f="dex"]');
  await dex.fill('17');
  await dex.press('Enter');
  await pl.waitForFunction(() => document.querySelector('.sheet .abx:nth-child(2) .abn b').textContent === '+3');
  ok(true, 'DES 17 dà modificatore +3');
  const stealth = await win.$('[data-f="stealthProf"]');
  await stealth.click();
  await stealth.click();
  ok(await stealth.evaluate(e => e.classList.contains('ex')), 'due click: maestria');
  const stealthVal = await win.$eval('.srw:has([data-f="stealthProf"]) b', e => e.textContent);
  ok(stealthVal === '+7', 'Furtività con maestria: +7 (era ' + stealthVal + ')');
  await win.$eval('.srw:has([data-f="stealthProf"]) .srb', e => e.click());
  await pl.waitForSelector('#log .roll:has-text("Furtività")', { state: 'attached' });
  ok(/1d20\+7/.test(await pl.textContent('#log .roll:last-child .det')), 'il tiro va in chat con modificatore ed etichetta');
  await gm.waitForSelector('#log .roll:has-text("Furtività")', { state: 'attached' });
  ok(true, 'il master vede il tiro');

  // punti ferita e iniziativa
  const hp = await win.$('.st input[data-f="hp"]');
  await hp.fill('18'); await hp.press('Enter');
  const hpMax = await win.$('.st input[data-f="hpMax"]');
  await hpMax.fill('28'); await hpMax.press('Enter');
  ok(await win.$eval('.st button[data-roll="1d20+@init"] b', e => e.textContent) === '+3', 'iniziativa = DES');

  // armi: aggiungi una riga e tira
  await (await win.$('[data-tab="1"]')).click();
  await (await win.$('[data-ladd="weapons"]')).click();
  await pl.waitForSelector('.sheet [data-list="weapons"] tr[data-i="0"]');
  const cells = await win.$$('[data-list="weapons"] tr[data-i="0"] input');
  await cells[0].fill('Arco lungo'); await cells[0].press('Tab');
  await cells[1].fill('@dexMod+@pb'); await cells[1].press('Tab');
  await cells[2].fill('1d8+@dexMod'); await cells[2].press('Tab');
  await pl.waitForTimeout(300);
  await (await win.$('[data-list="weapons"] tr[data-i="0"] [data-lroll="dmg"]')).click();
  await pl.waitForSelector('#log .roll:has-text("Arco lungo · Danni")', { state: 'attached' });
  ok(/1d8\+3/.test(await pl.textContent('#log .roll:last-child .det')), 'danni dell\'arma con formula: 1d8+3');
  await (await win.$('[data-list="weapons"] tr[data-i="0"] [data-lroll="atk"]')).click();
  await pl.waitForSelector('#log .roll:has-text("Arco lungo · Attacco")', { state: 'attached' });
  ok(/1d20\+3\+2/.test(await pl.textContent('#log .roll:last-child .det')), 'attacco: 1d20+3+2');
  await (await win.$('[data-tab="0"]')).click();
  await shot(pl, 'scheda-giocatore');

  // ---- visibilità: Bruno non la vede, il master sì ----
  await other.click('#tabs [data-tab=sheets]');
  await other.waitForSelector('#sheets-head [data-kind]');
  ok(!(await other.$('#sheets-body [data-sheet]:has-text("Arianna")')), 'Bruno non vede la scheda privata di Arianna');
  await gm.click('#tabs [data-tab=sheets]');
  await gm.click('#sheets-body [data-sheet]:has-text("Arianna")');
  const gwin = await gm.waitForSelector('#sheets-body .sheet');
  await gm.waitForFunction(() => document.querySelector('.sheet input[data-f="dex"]').value === '17');
  ok(true, 'il master vede la scheda con i valori aggiornati');
  // il master la rende visibile a tutti in sola lettura
  await gwin.$eval('[data-access]', s => { s.value = 'read'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await other.click('#sheets-body [data-sheet]:has-text("Arianna")');
  const owin = await other.waitForSelector('#sheets-body .sheet');
  ok(await owin.evaluate(e => e.classList.contains('ro')), 'per Bruno è in sola lettura');
  ok(await owin.$eval('input[data-f="dex"]', e => e.disabled), 'i campi non sono modificabili');
  await shot(other, 'scheda-sola-lettura');
  // torna privata: sparisce a Bruno
  await gwin.$eval('[data-access]', s => { s.value = 'private'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await other.waitForFunction(() => !document.querySelector('.sheet'));
  ok(true, 'tornata privata, la scheda sparisce a Bruno');

  // ---- token collegato: PF sincronizzati ----
  // il master crea un token per Arianna e lo collega alla scheda
  await (await gwin.$('[data-back]')).click();
  await gm.keyboard.press('t');
  await gm.mouse.click(700, 430);
  await gm.fill('.dialog input[name="name"]', 'A');
  await gm.selectOption('.dialog select[name="owner"]', { label: 'Arianna' });
  await gm.selectOption('.dialog select[name="sheet"]', { label: 'Arianna' });
  await gm.click('.dialog .primary');
  await gm.waitForSelector('.token title:text-is("Arianna")', { state: 'attached' });
  ok(true, 'il token prende il nome dalla scheda');
  await gm.keyboard.press('v');
  const box = await gm.$eval('.token', e => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await gm.mouse.click(box.x, box.y);
  ok(await gm.inputValue('#pop-hp') === '18', 'PF del token dalla scheda');
  await gm.fill('#pop-hp', '-5');
  await gm.press('#pop-hp', 'Enter');
  await pl.waitForFunction(() => document.querySelector('.sheet input[data-f="hp"]').value === '13');
  ok(true, 'danno sul token → PF nella scheda del giocatore');

  // ---- il master crea un mostro dal popup di un token ----
  await gm.click('[data-tool="token"]'); // non il tasto T: il cursore può essere ancora nei PF del token
  await gm.mouse.click(900, 430);
  await gm.fill('.dialog input[name="name"]', 'Goblin');
  await gm.fill('.dialog input[name="hp"]', '7');
  await gm.fill('.dialog input[name="hpMax"]', '7');
  await gm.click('.dialog .primary');
  await gm.waitForSelector('.token title:text-is("Goblin")', { state: 'attached' });
  await gm.click('[data-tool="move"]');
  const gb = await gm.$eval('.token:last-child', e => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await gm.mouse.click(gb.x, gb.y);
  await gm.click('#pop button:has-text("Crea scheda: Mostro")');
  await gm.click('.dialog .primary');
  await gm.waitForSelector('#sheets-body .sheet .win-head b:text-is("Goblin")');
  ok(await gm.inputValue('.sheet:has(.win-head b:text-is("Goblin")) input[data-f="hp"]') === '7', 'il mostro prende i PF dal token');
  // staccata in una finestra e rimessa nel pannello
  await gm.click('#sheets-body .sheet [data-detach]');
  await gm.waitForSelector('body > .sheet.win .win-head b:text-is("Goblin")');
  ok(await gm.isVisible('#sheets-head'), 'staccata la scheda, il pannello torna all\'elenco');
  await gm.click('body > .sheet.win [data-dock]');
  await gm.waitForSelector('#sheets-body .sheet.docked .win-head b:text-is("Goblin")');
  ok(true, 'la scheda torna nel pannello');
  await shot(gm, 'scheda-mostro');

  // ---- lingua e ricarica ----
  await pl.click('#btn-menu');
  await pl.click('#menu button:has-text("English")');
  await pl.waitForSelector('.sheet .abn span:text-is("Dexterity")');
  ok(true, 'la scheda cambia lingua');
  await pl.click('#btn-menu');
  await pl.click('#menu button:has-text("Italiano")');
  await pl.reload();
  await pl.waitForSelector('#tabs [data-tab=sheets]');
  await pl.keyboard.press('k');
  await pl.click('#sheets-body [data-sheet]:has-text("Arianna")');
  await pl.waitForSelector('.sheet input[data-f="dex"]');
  ok(await pl.inputValue('.sheet input[data-f="dex"]') === '17', 'dopo la ricarica la scheda ha i valori');

  // ---- eliminazione ----
  await pl.click('.sheet [data-delsheet]');
  await gm.waitForFunction(() => ![...document.querySelectorAll('#sheets-body [data-sheet]')].some(b => b.textContent.includes('Arianna')));
  ok(true, 'scheda eliminata anche per il master');

  if (errs.length) { console.log(errs.join('\n')); process.exit(1); }
  console.log('OK: tutti i passaggi sulle schede sono riusciti');
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
