// Test end-to-end delle funzioni della v0.5: combattimento, condizioni, selezione multipla,
// annulla e ripeti, attacchi dalla barra delle azioni, righello condiviso, esportare e importare.
// Come test/e2e.js: avvia un server su 127.0.0.1:8099 e poi
//   node test/e2e-fight.js         (SHOTS=cartella per salvare le immagini)
const { chromium } = require('playwright');
const B = process.env.LVTT_URL || 'http://127.0.0.1:8099';
const SHOTS = process.env.SHOTS;

(async () => {
  const b = await chromium.launch();
  const errs = [];
  const ok = (cond, msg) => { if (!cond) throw new Error('FALLITO: ' + msg); console.log('ok -', msg); };
  const mk = async (vp, lang = 'it-IT') => {
    const ctx = await b.newContext({ viewport: vp || { width: 1400, height: 860 }, locale: lang, acceptDownloads: true });
    const p = await ctx.newPage();
    p.on('pageerror', e => errs.push('pageerror: ' + e.message));
    p.on('console', m => m.type() === 'error' && !/409/.test(m.text()) && errs.push('console: ' + m.text()));
    p.on('dialog', d => d.accept());
    return p;
  };
  const shot = (p, name) => SHOTS && p.screenshot({ path: `${SHOTS}/${name}.png` });
  // la mappa si ridisegna a ogni aggiornamento: se il token è appena stato sostituito, riprova
  const center = async (p, name) => {
    for (let i = 0; i < 20; i++) {
      const r = await p.locator(`.token:has(title:text-is("${name}"))`).boundingBox().catch(() => null);
      if (r) return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      await p.waitForTimeout(100);
    }
    throw new Error('FALLITO: token non trovato: ' + name);
  };
  // ---- il master crea la partita (SRD 5.2) e una griglia ----
  const gm = await mk();
  await gm.goto(B);
  await gm.waitForSelector('#c-sys option[value="srd52"]', { state: 'attached' });
  await gm.fill('#c-name', 'Agguato');
  await gm.fill('#c-pw', 'segreta');
  await gm.click('#c-go');
  await gm.waitForURL(/\/t\//);
  const code = gm.url().split('/t/')[1];
  await gm.waitForSelector('#empty:not([hidden])');
  ok(true, 'scena vuota: il master vede i primi passi');
  await shot(gm, 'scena-vuota');
  await gm.click('#empty [data-e=grid]');
  await gm.fill('.dialog input[name=cols]', '12');
  await gm.fill('.dialog input[name=rows]', '8');
  await gm.click('.dialog button.primary');
  await gm.waitForSelector('.dialog', { state: 'detached' });

  const addToken = async (x, y, name, hp) => {
    await gm.click('[data-tool="token"]');
    const box = await gm.locator('#l-grid').boundingBox();
    const z = box.width / (12 * 70);
    await gm.mouse.click(box.x + (x + .5) * 70 * z, box.y + (y + .5) * 70 * z);
    await gm.fill('.dialog input[name=name]', name);
    await gm.fill('.dialog input[name=hp]', String(hp));
    await gm.fill('.dialog input[name=hpMax]', String(hp));
    await gm.click('.dialog button.primary');
    await gm.waitForSelector('.dialog', { state: 'detached' });
    await gm.waitForSelector(`.token title:text-is("${name}")`, { state: 'attached' });
  };
  await addToken(2, 2, 'Goblin', 7);
  await addToken(4, 2, 'Lupo', 11);
  await addToken(6, 5, 'Arianna', 20);
  await gm.click('[data-tool="move"]');

  // ---- il giocatore entra; il master gli dà il token e una scheda con un'arma ----
  const pl = await mk();
  await pl.goto(B + '/p/' + code);
  await pl.fill('#j-name', 'Arianna');
  await pl.click('#join button.primary');
  await pl.waitForSelector('#game-name:has-text("Agguato")');
  await pl.keyboard.press('k');
  await pl.click('#sheets-head [data-kind=character]');
  await pl.click('.dialog .primary');
  const win = await pl.waitForSelector('#sheets-body .sheet');
  const dex = await win.$('input[data-f="dex"]');
  await dex.fill('16'); await dex.press('Enter');
  await (await win.$('.subtabs [data-tab="1"]')).click();
  await (await win.$('[data-ladd="weapons"]')).click();
  await pl.waitForSelector('.sheet [data-list="weapons"] tr[data-i="0"]');
  const cells = await win.$$('[data-list="weapons"] tr[data-i="0"] input');
  await cells[0].fill('Spada corta'); await cells[0].press('Tab');
  await cells[1].fill('@dexMod+@pb'); await cells[1].press('Tab');
  await cells[2].fill('1d6+@dexMod'); await cells[2].press('Tab');
  await cells[3].fill('perforanti'); await cells[3].press('Tab');
  await pl.waitForTimeout(400);
  await gm.click('#tabs [data-tab=scene]');
  await gm.click('#scene-panel .item:has-text("Arianna") [data-a="edittok"]');
  await gm.selectOption('.dialog select[name=owner]', { label: 'Arianna' });
  await gm.selectOption('.dialog select[name=sheet]', { label: 'Arianna' });
  await gm.click('.dialog button.primary');
  await gm.waitForSelector('.dialog', { state: 'detached' });

  // ---- condizioni dal riquadro del token ----
  let c = await center(gm, 'Goblin');
  await gm.mouse.click(c.x, c.y);
  await gm.waitForSelector('#pop:not([hidden])');
  await gm.click('#pop [data-a=addcond]');
  await gm.fill('#cond-rounds', '1');
  await gm.click('#pop [data-cond="prone"]');
  await gm.waitForSelector('#pop .cond:has-text("Prono")');
  ok(true, 'condizione del modulo con durata: Prono per 1 round');
  await pl.waitForFunction(() => [...document.querySelectorAll('.token text')].some(t => t.textContent === 'Pr'));
  ok(true, 'il giocatore vede il tondino della condizione sul token');
  // annulla e ripeti con la tastiera
  await gm.keyboard.press('Escape');
  await gm.keyboard.press('Control+z');
  await pl.waitForFunction(() => ![...document.querySelectorAll('.token text')].some(t => t.textContent === 'Pr'));
  ok(true, 'Ctrl+Z toglie la condizione');
  await gm.keyboard.press('Control+Shift+z');
  await pl.waitForFunction(() => [...document.querySelectorAll('.token text')].some(t => t.textContent === 'Pr'));
  ok(true, 'Ctrl+Maiusc+Z la rimette');

  // ---- selezione multipla: Maiusc+clic, poi «Al combattimento» ----
  await gm.keyboard.down('Shift');
  for (const n of ['Goblin', 'Lupo', 'Arianna']) { c = await center(gm, n); await gm.mouse.click(c.x, c.y); }
  await gm.keyboard.up('Shift');
  await gm.waitForSelector('#ctx :text("3 selezionati")');
  ok(true, 'tre token selezionati con Maiusc+clic');
  await shot(gm, 'selezione');
  await gm.click('#ctx [data-s=fight]');
  await gm.waitForSelector('#page-fight:not([hidden]) .frow >> nth=2');
  ok(await gm.locator('.frow').count() === 3, 'tutti e tre al combattimento');

  // ---- iniziativa: il master tira per i PNG, il giocatore con il bonus della scheda ----
  await gm.click('#page-fight [data-f=npcs]');
  await gm.waitForFunction(() => document.querySelectorAll('.frow input[data-init]').length === 2);
  await pl.click('#tabs [data-tab=fight]');
  await pl.click('#page-fight [data-f=mine]');
  await pl.waitForSelector('#log .roll:has-text("Iniziativa · Arianna")', { state: 'attached' });
  ok(/1d20\+3/.test(await pl.textContent('#log .roll:has-text("Iniziativa · Arianna") .det')), 'iniziativa con il bonus di DES: 1d20+3');
  ok(await pl.locator('#log .roll:has-text("Iniziativa · Goblin")').count() === 0, 'il giocatore non vede i tiri d\'iniziativa dei PNG');
  // il master corregge un'iniziativa a mano: Arianna 30, così parte per prima
  await gm.waitForFunction(() => document.querySelectorAll('.frow input[data-init]').length === 3);
  await gm.fill('.frow:has-text("Arianna") input[data-init]', '30');
  await gm.press('.frow:has-text("Arianna") input[data-init]', 'Enter');
  await gm.waitForFunction(() => document.querySelector('.frow')?.textContent.includes('Arianna'));
  await gm.click('#page-fight [data-f=start]');
  await pl.waitForSelector('.toast.turn');
  ok(true, '«Tocca a te» al giocatore di turno');
  await pl.waitForSelector('#ribbon:not([hidden]) li.now');
  await shot(pl, 'turno-giocatore');

  // ---- attacco dalla barra delle azioni ----
  await pl.waitForSelector('#actbar:not([hidden]) .act:has-text("Spada corta")');
  await pl.click('#actbar .act:has-text("Spada corta")');
  await gm.click('#tabs [data-tab=chat]');
  await gm.waitForSelector('#log .atk:has-text("Spada corta")');
  const atk = await gm.textContent('#log .atk:last-child');
  ok(/1d20\+3\+2|1d20\+5/.test(atk) && /1d6\+3|2d6\+3/.test(atk), 'la carta d\'attacco ha il colpo e i danni');
  await shot(gm, 'attacco');
  // il master applica i danni al goblin
  const dmg = await gm.$eval('#log .atk:last-child .atk-body > div:nth-child(2) .die-badge b', e => +e.textContent);
  await gm.click('#log .atk:last-child [data-apply]:not([data-half])');
  await gm.click('.applymenu button:has-text("Goblin")');
  await gm.waitForSelector('#log .atk:last-child .done');
  await gm.click('#tabs [data-tab=fight]');
  const left = Math.max(-999, 7 - dmg);
  await gm.waitForFunction(v => [...document.querySelectorAll('.frow')].some(r => r.textContent.includes('Goblin') && r.textContent.includes(`PF ${v}/7`)), left);
  ok(true, `«Applica danni»: il goblin scende a ${left} PF`);
  // il giocatore finisce il turno; al giro nuovo la condizione di 1 round finisce
  await pl.click('#ribbon .go');
  await gm.waitForFunction(() => document.querySelector('#ribbon li.now')?.title !== 'Arianna');
  await gm.click('#page-fight [data-f=next]');
  await gm.click('#page-fight [data-f=next]');
  await pl.waitForSelector('#log .ev:has-text("Round 2")', { state: 'attached' });
  ok(true, 'round 2 in chat');
  await gm.waitForFunction(() => ![...document.querySelectorAll('.token text')].some(t => t.textContent === 'Pr'));
  ok(true, 'la condizione di 1 round è finita da sola');

  // ---- eliminare con «Annulla» nell'avviso ----
  await gm.keyboard.press('Escape');
  c = await center(gm, 'Lupo');
  await gm.mouse.click(c.x, c.y);
  await gm.click('#pop [data-a=del]');
  await gm.waitForFunction(() => ![...document.querySelectorAll('.token title')].some(t => t.textContent === 'Lupo'));
  await gm.click('.toast .tbtn:has-text("Annulla")');
  await gm.waitForSelector('.token title:text-is("Lupo")', { state: 'attached' });
  ok(true, 'il lupo eliminato torna con «Annulla»');

  // ---- righello condiviso ----
  const box = await pl.locator('#l-grid').boundingBox();
  await pl.keyboard.press('m');
  await pl.mouse.move(box.x + 20, box.y + 20);
  await pl.mouse.down();
  await pl.mouse.move(box.x + 300, box.y + 200, { steps: 6 });
  await gm.waitForSelector('#l-rulers text:has-text("Arianna")', { state: 'attached' });
  ok(true, 'il master vede il righello del giocatore');
  await pl.mouse.up();
  await gm.waitForFunction(() => !document.querySelector('#l-rulers text'));
  ok(true, 'il righello sparisce quando il giocatore lascia');

  // ---- nebbia: copri tutto e annulla ----
  await gm.click('[data-tool="fog"]');
  await gm.click('#ctx [data-s=fogon]');
  await gm.waitForSelector('#ctx [data-s=fogreveal]');
  await gm.click('#ctx [data-s=fogreveal]');
  await pl.waitForFunction(() => document.querySelectorAll('#l-fog rect').length === 0);
  await gm.click('.toast .tbtn:has-text("Annulla")');
  await pl.waitForFunction(() => document.querySelectorAll('#l-fog rect').length > 0);
  ok(true, '«Scopri tutto» si annulla dall\'avviso');
  await gm.click('[data-tool="move"]');

  // ---- fine combattimento ----
  await gm.click('#page-fight [data-f=end]').catch(async () => { await gm.click('#tabs [data-tab=fight]'); await gm.click('#page-fight [data-f=end]'); });
  await pl.waitForSelector('#ribbon', { state: 'hidden' });
  ok(true, 'combattimento finito: il nastro sparisce');

  // ---- esportare e importare ----
  await gm.click('#btn-menu');
  await gm.click('#menu button:has-text("Esporta")');
  const [dl] = await Promise.all([gm.waitForEvent('download'), gm.click('.dialog button.primary')]);
  const file = await dl.path();
  ok(!!file, 'la partita si scarica come .zip');
  const imp = await mk();
  await imp.goto(B);
  await imp.fill('#c-pw', 'nuova-pw');
  const [fc] = await Promise.all([imp.waitForEvent('filechooser'), imp.click('#c-import')]);
  await fc.setFiles(file);
  await imp.waitForURL(/\/t\//);
  await imp.waitForSelector('#game-name:has-text("Agguato")');
  ok(imp.url().split('/t/')[1] !== code, 'importata con un codice nuovo');
  await imp.waitForFunction(() => document.querySelectorAll('.token').length === 3);
  ok(true, 'la copia ha i suoi token');
  await imp.click('#tabs [data-tab=sheets]');
  await imp.waitForSelector('#sheets-body [data-sheet]:has-text("Arianna")');
  ok(true, 'e la scheda di Arianna');

  // ---- telefono ----
  const ph = await mk({ width: 390, height: 800 });
  await ph.goto(B + '/p/' + code);
  await ph.fill('#j-name', 'Bruno');
  await ph.click('#join button.primary');
  await ph.waitForSelector('#game-name:has-text("Agguato")');
  ok(await ph.isHidden('#page-chat'), 'sul telefono si parte dalla mappa, pannello chiuso');
  await ph.click('#tabs [data-tab=chat]');
  await ph.waitForSelector('#page-chat:not([hidden]) #say-in');
  await shot(ph, 'telefono-chat');
  await ph.click('#tabs [data-tab=chat]');
  await ph.waitForSelector('#say-in', { state: 'hidden' });
  ok(true, 'la stessa linguetta richiude il pannello');

  if (errs.length) { console.log(errs.join('\n')); process.exit(1); }
  console.log('OK: tutti i passaggi della v0.5 sono riusciti');
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
