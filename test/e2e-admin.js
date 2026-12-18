// Test end-to-end della pagina "Moduli del server" nel browser.
// Come test/e2e.js: avvia un server su 127.0.0.1:8099 (senza password per creare partite),
// con lo store finto di questo test:
//   go run . -addr 127.0.0.1:8099 -data /tmp/lvtt -store-url http://127.0.0.1:8095/index.json
//   node test/e2e-admin.js         (SHOTS=cartella per salvare le immagini)
const { chromium } = require('playwright');
const fs = require('fs');
const http = require('http');
const crypto = require('crypto');
const path = require('path');
const B = process.env.LVTT_URL || 'http://127.0.0.1:8099';
const SHOTS = process.env.SHOTS;

// ---- uno .zip minimo (file non compressi), senza librerie ----
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = b => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(files) { // files: { 'percorso': Buffer }
  const parts = [], central = [];
  let off = 0;
  for (const [name, data] of Object.entries(files)) {
    const n = Buffer.from(name), crc = crc32(data);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt32LE(crc, 14);
    h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42);
    parts.push(h, n, data);
    central.push(c, n);
    off += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, end]);
}
function dirFiles(dir, prefix = '') {
  const out = {};
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) Object.assign(out, dirFiles(p, prefix + e.name + '/'));
    else out[prefix + e.name] = fs.readFileSync(p);
  }
  return out;
}

(async () => {
  const example = dirFiles(path.join(__dirname, '..', 'docs', 'esempio-modulo'), 'esempio-modulo/');
  const b = await chromium.launch();
  const errs = [];
  const ok = (cond, msg) => { if (!cond) throw new Error('FALLITO: ' + msg); console.log('ok -', msg); };
  const mk = async () => {
    const ctx = await b.newContext({ viewport: { width: 1100, height: 760 }, locale: 'it-IT' });
    const p = await ctx.newPage();
    p.on('pageerror', e => errs.push('pageerror: ' + e.message));
    p.on('console', m => m.type() === 'error' && !/status of 400/.test(m.text()) && errs.push('console: ' + m.text()));
    p.on('dialog', d => d.accept());
    return p;
  };
  const upload = (p, name, buf) => p.setInputFiles('#file', { name, mimeType: 'application/zip', buffer: buf });

  // ---- dalla home alla pagina dei moduli ----
  const adm = await mk();
  await adm.goto(B);
  await adm.click('a[href="/admin"]');
  await adm.waitForSelector('.mod[data-id="srd52"]');
  ok(await adm.$eval('#gate', g => g.hidden), 'server senza password: niente richiesta di password');
  ok(!(await adm.$('.mod[data-id="srd52"] [data-remove]')), 'il modulo incluso non si rimuove');

  // ---- un modulo non valido viene spiegato ----
  await upload(adm, 'rotto.zip', zip({ ...example, 'esempio-modulo/run.js': Buffer.from('alert(1)') }));
  await adm.waitForSelector('#mod-err:not([hidden]) code');
  ok((await adm.textContent('#mod-err code')).includes('run.js'), "l'errore dice quale file non va");

  // ---- installazione ----
  await upload(adm, 'esempio.zip', zip(example));
  await adm.waitForSelector('.mod[data-id="esempio"]');
  ok(await adm.isHidden('#mod-err'), "dopo un'installazione riuscita l'errore sparisce");
  ok((await adm.textContent('#count')).includes('2'), 'due moduli installati');
  ok((await adm.textContent('.mod[data-id="esempio"] .meta')).includes('3 voci'), 'schede e voci del compendio');
  await adm.waitForSelector('.toast:has-text("Esempio 1.0.0 installato")');
  if (SHOTS) await adm.screenshot({ path: `${SHOTS}/moduli.png` });

  // ---- il modulo si usa subito, senza riavviare ----
  const gm = await mk();
  await gm.goto(B);
  await gm.waitForSelector('#c-sys option[value="esempio"]', { state: 'attached' });
  await gm.selectOption('#c-sys', 'esempio');
  await gm.fill('#c-name', 'Prova moduli');
  await gm.fill('#c-pw', 'segreta');
  await gm.click('#c-go');
  await gm.waitForURL(/\/t\//);
  await gm.waitForSelector('#tabs [data-tab=comp]');
  await gm.keyboard.press('l');
  await gm.waitForSelector('#comp-cat button:text-is("Armi")');
  ok(true, 'partita con il modulo appena installato, compendio compreso');

  // ---- aggiornamento: la partita aperta si ricarica da sola ----
  const manifest = example['esempio-modulo/module.json'].toString().replace('"1.0.0"', '"1.1.0"');
  await upload(adm, 'esempio-1.1.zip', zip({ ...example, 'esempio-modulo/module.json': Buffer.from(manifest) }));
  await adm.waitForSelector('.toast:has-text("1.0.0 → 1.1.0")');
  await gm.waitForSelector('.toast:has-text("Il sistema di gioco è stato aggiornato")');
  await gm.waitForEvent('load');
  await gm.waitForSelector('#tabs [data-tab=comp]');
  ok(true, 'aggiornato: la partita aperta si ricarica con la nuova versione');

  // ---- rimozione: la partita resta, senza schede ----
  await adm.click('.mod[data-id="esempio"] [data-remove]');
  await adm.waitForSelector('.mod[data-id="esempio"]', { state: 'detached' });
  await gm.waitForEvent('load');
  await gm.waitForSelector('#tabs [data-tab=chat]');
  await gm.waitForTimeout(500);
  ok(!(await gm.$('#tabs [data-tab=sheets]')) && !(await gm.$('#tabs [data-tab=comp]')), 'rimosso: la partita si apre senza schede né compendio');

  // ---- store: un indice finto, servito da questo test ----
  const z = zip(example), sha = crypto.createHash('sha256').update(z).digest('hex');
  const index = { format: 1, updated: '2026-12-16', modules: [
    { id: 'esempio', name: { it: 'Esempio', en: 'Example' }, description: { it: 'Un modulo minimo da copiare' }, authors: ['Comunità'], license: 'CC0-1.0', languages: ['it', 'en'], category: 'generico',
      versions: [{ version: '1.0.0', lvtt: '>=0.3.0', url: 'http://127.0.0.1:8095/esempio.zip', sha256: sha, size: z.length, date: '2026-12-16' }] },
    { id: 'srd52', name: { en: 'SRD 5.2' }, license: 'CC-BY-4.0', versions: [{ version: '0.3.0', url: 'http://127.0.0.1:8095/x.zip', sha256: sha }] },
  ] };
  const fake = http.createServer((req, res) => {
    if (req.url === '/index.json') { res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify(index)); }
    if (req.url === '/esempio.zip') return res.end(z);
    res.statusCode = 404; res.end();
  }).listen(8095);
  await adm.click('#tab-store');
  await adm.waitForSelector('#store .mod[data-id="esempio"] [data-get]');
  ok(await adm.textContent('#store .mod[data-id="srd52"] button') === 'Incluso', 'nello store il modulo incluso è segnato come tale');
  await adm.click('#store .mod[data-id="esempio"] [data-get]');
  await adm.waitForSelector('#store .mod[data-id="esempio"] button:text-is("Installato")');
  await adm.waitForSelector('#mods .mod[data-id="esempio"]', { state: 'attached' });
  ok(true, "installato dallo store, con l'impronta verificata");

  // ---- il link del sito dello store apre la pagina sul modulo ----
  await adm.goto(B + '/admin?installa=esempio');
  await adm.waitForSelector('#store .mod.want[data-id="esempio"]');
  ok(!(await adm.isHidden('section[data-t="store"]')), '?installa= apre lo store sul modulo');
  if (SHOTS) await adm.screenshot({ path: `${SHOTS}/store.png` });
  fake.close();

  if (errs.length) { console.log(errs.join('\n')); process.exit(1); }
  console.log('OK: tutti i passaggi sui moduli del server sono riusciti');
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
