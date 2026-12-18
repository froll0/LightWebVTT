// Test end-to-end nel browser: un master e un giocatore giocano insieme.
// Richiede Node.js e Playwright (npm i -D playwright) e un server LightWebVTT avviato:
//   go run . -addr 127.0.0.1:8099 -data /tmp/lvtt-test &
//   node test/e2e.js            (oppure LVTT_URL=http://... node test/e2e.js)
const { chromium } = require('playwright');
const zlib = require('zlib');
const fs = require('fs');
const os = require('os');
const path = require('path');
const B = process.env.LVTT_URL || 'http://127.0.0.1:8099';

// mappa di prova 700x490 con una griglia disegnata ogni 70px
function testMap() {
  const w = 700, h = 490, rows = [];
  for (let y = 0; y < h; y++) {
    const r = Buffer.alloc(1 + w * 3);
    for (let x = 0; x < w; x++) {
      const grid = x % 70 === 0 || y % 70 === 0;
      const room = (x >= 70 && x < 420 && y >= 70 && y < 350) || (x >= 420 && x < 630 && y >= 140 && y < 280);
      const c = grid ? [40, 40, 40] : room ? [170, 160, 140] : [60, 62, 66];
      r.set(c, 1 + x * 3);
    }
    rows.push(r);
  }
  const crc = buf => { let c = ~0; for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr.set([8, 2, 0, 0, 0], 8);
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
  const f = path.join(os.tmpdir(), 'lvtt-testmap.png');
  fs.writeFileSync(f, png);
  return f;
}

(async () => {
  const b = await chromium.launch();
  const errs = [];
  // ---- partita 1: mappa, token, movimento, chat, dadi, nebbia, disegno ----
  
  
  const mk = async (lang) => {
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, locale: lang });
    const p = await ctx.newPage();
    p.on('pageerror', e => errs.push(lang + ' pageerror: ' + e.message));
    p.on('console', m => m.type() === 'error' && errs.push(lang + ' console: ' + m.text()));
    p.on('dialog', d => d.accept());
    return p;
  };
  const gm = await mk('it-IT');
  await gm.goto(B);
    await gm.fill('#c-name', 'La Cripta di Ossidiana');
  await gm.fill('#c-pw', 'segreta');
  await gm.click('#c-go');
  await gm.waitForURL(/\/t\//);
  await gm.waitForSelector('#game-name:has-text("Cripta")');
  const code = gm.url().split('/t/')[1];
  console.log('code', code);

  // master: carica mappa
  await gm.click('#tabs [data-tab=scene]');
  const [fc] = await Promise.all([gm.waitForEvent('filechooser'), gm.click('[data-a="upload"]')]);
  await fc.setFiles(testMap());
  await gm.waitForSelector('.dialog input[name=cell]');
  await gm.fill('.dialog input[name=cell]', '70');
  await gm.click('.dialog button.primary');
  await gm.waitForSelector('.dialog', { state: 'detached' });
  // token: il personaggio di Arianna sarà assegnato dopo; aggiungo un goblin e un ogre nascosto
  const addToken = async (x, y, name, hidden) => {
    await gm.keyboard.press('t');
    const box = await gm.locator('#l-grid').boundingBox();
    const z = box.width / 700;
    await gm.mouse.click(box.x + (x + .5) * 70 * z, box.y + (y + .5) * 70 * z);

    await gm.fill('.dialog input[name=name]', name);
    if (hidden) await gm.check('.dialog input[name=hidden]');
    await gm.click('.dialog button.primary');
    await gm.waitForSelector('.dialog', { state: 'detached' });
    await gm.waitForSelector(`.token title:text("${name}")`, { state: 'attached' });
  };
  await addToken(5, 2, 'Goblin');
  await addToken(8, 1, 'Ogre', true);

  // giocatore entra dal link d'invito
  const pl = await mk('en-US');
  await pl.goto(B + '/p/' + code);
  await pl.waitForSelector('#join-sub:has-text("invited")');
  await pl.fill('#j-name', 'Arianna');
  await pl.click('#join button.primary');
  await pl.waitForSelector('#game-name:has-text("Cripta")');

  // il master assegna un token ad Arianna
  await gm.waitForSelector('.people i[title^="Arianna"]:not(.off)');
  await addToken(2, 2, 'Arianna');
  await gm.click('#tabs [data-tab=scene]');
  await gm.click('[data-a="edittok"] >> nth=2');
  await gm.selectOption('.dialog select[name=owner]', { label: 'Arianna' });
  await gm.fill('.dialog input[name=hp]', '18');
  await gm.fill('.dialog input[name=hpMax]', '22');
  await gm.click('.dialog button.primary');
  await gm.waitForSelector('.dialog', { state: 'detached' });

  // il giocatore vede Goblin e Arianna ma non l'Ogre
  await pl.waitForFunction(() => document.querySelectorAll('.token').length === 2);
  const plTokens = await pl.$$eval('.token title', ts => ts.map(t => t.textContent));
  console.log('player sees', plTokens);

  // il giocatore muove il proprio token
  const box = await pl.locator('#l-grid').boundingBox();
  const z = box.width / 700, c = 70 * z;
  await pl.mouse.move(box.x + 2.5 * c, box.y + 2.5 * c);
  await pl.mouse.down();
  await pl.mouse.move(box.x + 3.5 * c, box.y + 4.5 * c, { steps: 8 });
  await pl.mouse.up();
  await gm.waitForFunction(() => [...document.querySelectorAll('.token')].some(g => g.querySelector('title').textContent === 'Arianna' && /translate\(210,280\)/.test(g.getAttribute('transform'))));
  console.log('move synced to GM');

  // il giocatore non può muovere il goblin
  await pl.mouse.move(box.x + 5.5 * c, box.y + 2.5 * c);
  await pl.mouse.down(); await pl.mouse.move(box.x + 8.5 * c, box.y + 5.5 * c, { steps: 5 }); await pl.mouse.up();

  // chat e dadi
  await pl.fill('#say-in', 'Controllo la porta');
  await pl.press('#say-in', 'Enter');
  await pl.fill('#say-in', '/r 1d20+4 # Perception');
  await pl.press('#say-in', 'Enter');
  await gm.click('#tabs [data-tab=chat]');
  await gm.click('#dice [data-d="20"]');
  await gm.click('#throw', { modifiers: ['Shift'] });
  await gm.waitForSelector('.roll.secret');
  await gm.waitForSelector('.roll:has-text("Perception")');
  await pl.waitForTimeout(400);
  console.log('player secret rolls visible:', await pl.locator('.roll.secret').count());

  // nebbia: attiva (tutta coperta) e scopri la prima stanza
  await gm.click('#tabs [data-tab=scene]');
  await gm.click('[data-a="fogtoggle"]');
  await gm.keyboard.press('f');
  const gb = await gm.locator('#l-grid').boundingBox();
  const gz = gb.width / 700 * 70;
  await gm.mouse.move(gb.x + 1.5 * gz, gb.y + 1.5 * gz);
  await gm.mouse.down(); await gm.mouse.move(gb.x + 5.5 * gz, gb.y + 4.5 * gz, { steps: 5 }); await gm.mouse.up();
  await pl.waitForFunction(() => document.querySelectorAll('#l-fog rect').length > 0);
  await pl.waitForTimeout(400);
  console.log('player tokens with fog:', await pl.$$eval('.token title', ts => ts.map(t => t.textContent)));

  // ping del giocatore
  await pl.keyboard.press('p');
  await pl.mouse.click(box.x + 3 * c, box.y + 3 * c);
  // righello del master
  await gm.keyboard.press('m');
  await gm.mouse.move(gb.x + 2.5 * gz, gb.y + 2.5 * gz);
  await gm.mouse.down(); await gm.mouse.move(gb.x + 5.5 * gz, gb.y + 3.5 * gz, { steps: 4 });
  await gm.waitForTimeout(300);
    await gm.mouse.up();
  // disegno del giocatore
  await pl.keyboard.press('d');
  await pl.mouse.move(box.x + 2 * c, box.y + 1.5 * c); await pl.mouse.down();
  for (let i = 0; i <= 10; i++) await pl.mouse.move(box.x + (2 + i * .25) * c, box.y + (1.5 + Math.sin(i) * .3) * c);
  await pl.mouse.up();
  await gm.waitForSelector('.drawing');
  await pl.waitForTimeout(500);
  
  // ricarica: tutto persistente e layout ricordato
  await pl.reload();
  await pl.waitForSelector('.token');
  console.log('after reload chat msgs:', await pl.locator('#log > div').count(), 'drawings:', await pl.locator('.drawing').count());

  // pagina del token in scheda rapida (master)
  await gm.keyboard.press('v');
  const gob = gm.locator('.token:has(title:text("Goblin"))');
  await gob.click();
  await gm.waitForSelector('#pop:not([hidden])');
    

  // ---- partita 2: scene, griglia, lingua, rientro del master, espulsione ----
  
  
  const mk2 = async () => {
    const p = await (await b.newContext({ viewport: { width: 1280, height: 720 }, locale: 'it-IT' })).newPage();
    p.on('pageerror', e => errs.push(e.message));
    p.on('dialog', d => { console.log('dialog:', d.message()); d.accept(); });
    return p;
  };
  const gmB = await mk2();
  await gmB.goto(B);
  await gmB.fill('#c-name', 'Test'); await gmB.fill('#c-pw', 'segreta'); await gmB.click('#c-go');
  await gmB.waitForSelector('#game-name:has-text("Test")');
  const codeB = gmB.url().split('/t/')[1];
  const plB = await mk2();
  await plB.goto(B + '/p/' + codeB);
  await plB.fill('#j-name', 'Bruno'); await plB.click('#join button.primary');
  await plB.waitForSelector('#scene-name:has-text("Scena 1")');
  // nuova scena dal menu della barra partita
  await gmB.click('#btn-scene');
  await gmB.click('#menu button:has-text("Nuova scena")');
  await gmB.fill('.dialog input[name=v]', 'Villaggio');
  await gmB.click('.dialog button.primary');
  await plB.waitForSelector('#scene-name:has-text("Villaggio")');
  console.log('player followed scene switch');
  // griglia senza immagine: 12x8
  await gmB.click('#tabs [data-tab=scene]');
  await gmB.click('[data-a="grid"]');
  await gmB.fill('.dialog input[name=cols]', '12'); await gmB.fill('.dialog input[name=rows]', '8');
  await gmB.click('.dialog button.primary');
  await plB.waitForFunction(() => document.querySelector('#map').getAttribute('width') === String(12 * 70));
  console.log('grid resized for player');
  // il giocatore cambia lingua e nome
  await plB.click('#btn-menu'); await plB.click('#menu button:has-text("English")');
  console.log('player tool name:', await plB.textContent('[data-tool=ruler] .tip'));
  await plB.click('#btn-menu'); await plB.click('#menu button:has-text("Change name")');
  await plB.fill('.dialog input[name=name]', 'Bruno il Saggio'); await plB.click('.dialog button.primary');
  await gmB.waitForSelector('#people i[title^="Bruno il Saggio"]');
  // il master rientra da un altro browser con la password
  const gm2 = await mk2();
  await gm2.goto(B);
  await gm2.fill('#j-code', codeB.toLowerCase());
  await gm2.click('#j-as-gm'); await gm2.fill('#j-pw', 'sbagliata'); await gm2.click('#join button.primary');
  console.log('wrong pw:', await gm2.textContent('#j-err'));
  await gm2.fill('#j-pw', 'segreta'); await gm2.click('#join button.primary');
  await gm2.waitForSelector('#scene-name:has-text("Villaggio")');
  console.log('gm rejoined, is gm:', await gm2.evaluate(() => document.body.classList.contains('gm')));
  // home: partite recenti
  await gm2.goto(B);
  console.log('recent:', (await gm2.textContent('#recent')).replace(/\s+/g, ' ').trim());
  // espulsione
  await gmB.click('[data-a="kick"]');
  await plB.waitForURL(B + '/');
  console.log('player kicked, back home; recent:', (await plB.textContent('#recent')).replace(/\s+/g, ' ').trim());
    

  await b.close();
  if (errs.length) { console.error('Errori nella pagina:', errs); process.exit(1); }
  console.log('OK: tutti i passaggi sono riusciti');
})().catch(e => { console.error('FALLITO', e); process.exit(1); });
