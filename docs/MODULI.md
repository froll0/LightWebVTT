# Moduli: progettazione (bozza)

> Stato: **proposta da approvare**. Niente di questo è ancora sviluppato.
> Le schermate sono nel mockup: `mockup/tavolo.html` (finestre Scheda e
> Compendio), `mockup/home.html` (scelta del sistema), `mockup/admin.html`
> (amministrazione e store).

## 1. Che cos'è un modulo

Un **modulo** è l'integrazione di un sistema di gioco di ruolo in
LightWebVTT. Porta al tavolo quello che serve per giocare a quel gioco:

- **schede**: dei personaggi e dei mostri, con calcoli automatici
  (modificatori, bonus) e tiri di dado a un click;
- **compendio**: regole, mostri, incantesimi, oggetti, classi… con ricerca;
- **dadi del sistema**: tiri con nome ("Percezione", "Arco lungo · danni");
- **testi** in una o più lingue.

LightWebVTT senza moduli resta quello di oggi: mappa, token, nebbia, dadi
e chat. Il modulo si sceglie **quando si crea la partita** e non si cambia
dopo (le schede dipendono da lui).

Principi, gli stessi del progetto:

1. **Leggero.** Il browser scarica solo la scheda che apre e la voce di
   compendio che legge. La ricerca nel compendio la fa il server.
2. **Chiunque può scriverne uno.** Un modulo è una cartella di file JSON:
   non serve saper programmare, non serve compilare nulla.
3. **Sicuro.** Un modulo **non contiene codice** (niente JavaScript): solo
   dati e formule semplici che LightWebVTT calcola. Installare un modulo
   sconosciuto non può rubare password o rompere il server.
4. **Le partite restano.** Aggiornare o rimuovere un modulo non cancella i
   dati delle partite.

## 2. Che cosa vede chi gioca

| Dove | Cosa cambia |
|---|---|
| Home, "Crea una partita" | Un campo in più: **Sistema di gioco** (i moduli installati, oppure "Nessuno"). |
| Barra degli strumenti | Due pulsanti: **Scheda** (tasto K) e **Compendio** (tasto L). |
| Finestra Scheda | Il giocatore vede la propria scheda; il master tutte, con un selettore. Ogni valore con un dado è cliccabile e tira in chat con l'etichetta. |
| Finestra Compendio | Ricerca, categorie, scheda della voce. Formule di dado cliccabili. Il master mette un mostro sulla mappa (diventa un token con la sua scheda); i giocatori aggiungono incantesimi e oggetti alla scheda. |
| Popup del token | Pulsante **Scheda**. |
| `/admin` | Pagina dell'amministratore del server: moduli installati, aggiornamenti, store, installazione da file. |

Chi può fare cosa:

- **Master**: vede e modifica tutte le schede; mette mostri dal compendio.
- **Giocatore**: vede e modifica la scheda dei token che controlla.
- **Amministratore del server** (chi ospita LightWebVTT, con la password
  del server): installa, aggiorna e rimuove moduli.

## 3. Com'è fatto un modulo

Una cartella (distribuita come `.zip`):

```
srd52/
├── module.json          manifesto: chi sono, che licenza ho
├── sheets/
│   ├── character.json   scheda del personaggio
│   └── monster.json     scheda del mostro (blocco statistiche)
├── compendium/
│   ├── monsters.json    una raccolta per file
│   ├── spells.json
│   └── items.json
├── lang/
│   ├── it.json          testi dell'interfaccia del modulo
│   └── en.json
├── img/                 icone e immagini (facoltative)
└── LICENSE              testo della licenza del contenuto
```

### 3.1 Manifesto `module.json`

```json
{
  "id": "srd52",
  "name": { "it": "SRD 5.2", "en": "SRD 5.2" },
  "description": { "it": "Quinta edizione 2024", "en": "Fifth edition 2024" },
  "version": "1.0.0",
  "lvtt": ">=0.2.0",
  "authors": ["LightWebVTT"],
  "license": "CC-BY-4.0",
  "attribution": "This work includes material from the System Reference Document 5.2.1 (\"SRD 5.2.1\") by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.",
  "languages": ["it", "en"],
  "homepage": "https://github.com/…",
  "sheets": { "character": "sheets/character.json", "monster": "sheets/monster.json" },
  "compendium": [
    { "id": "monsters", "file": "compendium/monsters.json", "sheet": "monster" },
    { "id": "spells",   "file": "compendium/spells.json" },
    { "id": "items",    "file": "compendium/items.json" }
  ]
}
```

Regole:

- `id`: minuscole, cifre e trattini; unico nello store. Non cambia mai.
- `version`: [semver](https://semver.org/lang/it/). Un aumento della prima
  cifra avvisa l'amministratore che le schede esistenti possono cambiare.
- `lvtt`: le versioni di LightWebVTT con cui funziona. Se non è
  compatibile, il modulo non si installa.
- `license`: **obbligatoria**, identificativo [SPDX](https://spdx.org/licenses/).
  `attribution`: testo mostrato nel compendio e in `/admin` quando la
  licenza lo richiede (CC-BY lo richiede).

### 3.2 Schede

Una scheda è un elenco di **campi** e una **disposizione** in schede
(tab). I campi possono essere valori inseriti a mano o **calcolati** da
una formula.

```json
{
  "fields": {
    "str":  { "type": "number", "default": 10, "label": "abil.str" },
    "dex":  { "type": "number", "default": 10, "label": "abil.dex" },
    "level":{ "type": "number", "default": 1 },
    "prof": { "calc": "2 + floor((@level - 1) / 4)" },
    "dexMod": { "calc": "floor((@dex - 10) / 2)" },
    "hp":   { "type": "resource", "max": "@hpMax" },
    "stealthProf": { "type": "choice", "options": [0, 1, 2] },
    "stealth": { "calc": "@dexMod + @prof * @stealthProf" },
    "spells": { "type": "list", "of": "spells" }
  },
  "header": ["ac", "hp", "init", "speed", "prof"],
  "tabs": [
    { "id": "abilities", "label": "tab.abilities", "blocks": [
      { "type": "abilities", "fields": ["str", "dex", "con", "int", "wis", "cha"],
        "roll": "1d20 + @{field}Mod", "rollLabel": "check.{field}" },
      { "type": "rows", "title": "saves", "rows": [
        { "label": "save.dex", "prof": "dexSaveProf", "value": "dexSave", "roll": "1d20 + @dexSave" }
      ]}
    ]},
    { "id": "spells", "label": "tab.spells", "blocks": [
      { "type": "list", "field": "spells" }
    ]}
  ],
  "token": { "name": "name", "hp": "hp", "ac": "ac" }
}
```

- **Tipi di campo**: `number`, `text`, `textarea`, `choice`, `check`,
  `resource` (valore + massimo, es. punti ferita, slot), `list` (righe che
  rimandano a voci del compendio o scritte a mano).
- **Formule** (`calc`, `roll`): numeri, `+ - * /`, parentesi, `floor`,
  `ceil`, `min`, `max`, `@campo`, e nei tiri la sintassi dei dadi che
  LightWebVTT già conosce (`2d6+3`, `2d20kh1`). Nient'altro: niente
  variabili globali, niente cicli, niente accesso alla pagina.
- **Blocchi** di disposizione già pronti: `abilities` (griglia di
  caratteristiche), `rows` (righe con pallino di competenza, valore e
  tiro), `attacks` (attacco + danni), `resources`, `list`, `text`. Un
  modulo combina i blocchi; non disegna HTML proprio. Così ogni scheda è
  coerente col resto dell'interfaccia, leggera e accessibile.
- `token`: quali campi si collegano al token sulla mappa (i PF della
  scheda sono i PF del token).

### 3.3 Compendio

Una raccolta è un file JSON con un elenco di voci:

```json
{
  "label": "comp.monsters",
  "entries": [
    {
      "id": "goblin-warrior",
      "name": { "it": "Goblin guerriero", "en": "Goblin Warrior" },
      "tags": ["humanoid", "cr-1/4"],
      "summary": { "it": "Umanoide piccolo · GS 1/4", "en": "Small Humanoid · CR 1/4" },
      "data": { "str": 8, "dex": 15, "ac": 15, "hpMax": "3d6" },
      "text": { "it": "**Scimitarra.** Attacco in mischia [[1d20+4]]…", "en": "…" }
    }
  ]
}
```

- `text` è Markdown ridotto (grassetto, corsivo, elenchi, tabelle).
  `[[1d20+4]]` diventa un tiro cliccabile; `[[@srd52/spells/fireball]]`
  un collegamento a un'altra voce.
- `data` riempie la scheda quando la voce diventa un token (mostri) o
  viene aggiunta a una scheda (incantesimi, oggetti).
- Il server indicizza il compendio all'avvio: il browser chiede
  `GET /api/modules/srd52/search?q=gob&c=monsters` e riceve solo i nomi;
  poi la singola voce. Un compendio di migliaia di voci non pesa sul
  browser.

### 3.4 Lingue

`lang/<codice>.json` contiene i testi del modulo (etichette dei campi,
nomi delle schede). I testi del compendio sono dentro le voci. Se manca
una lingua si usa la prima di `languages`.

## 4. Dove vivono i dati

- Moduli installati: `data/modules/<id>/` (una cartella per modulo). Il
  modulo SRD 5.2 è **incluso** nell'eseguibile e non va installato.
- Schede di una partita: dentro il file della partita, accanto ai token,
  come valori dei soli campi non calcolati.
  ```json
  "sheets": { "s1": { "kind": "character", "owner": "p2", "token": "t3",
                      "values": { "name": "Arianna", "dex": 17, "level": 3 } } }
  ```
- La partita ricorda `system: "srd52@1.0.0"`. Se il modulo viene
  aggiornato, la partita usa la nuova versione; se viene rimosso, la
  partita si apre lo stesso, senza schede, e i dati restano lì.

## 5. Amministrazione

Pagina `/admin`, protetta da una **password del server**
(`-admin-password` / `LVTT_ADMIN_PASSWORD`). Senza password impostata la
pagina è disattivata e i moduli si installano copiando la cartella in
`data/modules/` e riavviando.

Si può:

- vedere i moduli installati, con versione, autore, licenza e quante
  partite li usano;
- aggiornarli e rimuoverli;
- installarli dallo store, o caricando un `.zip`.

Controlli all'installazione: dimensione massima, solo file `.json`,
immagini (`png`, `jpg`, `webp`, `svg` senza script) e `LICENSE`; manifesto
valido; formule valide; compatibilità con la versione di LightWebVTT.

## 6. Lo store gratuito

Uno store **semplice e gratuito per sempre**, senza server da mantenere:

- un repository pubblico su GitHub (`LightWebVTT-modules`) con un file
  `index.json`: per ogni modulo id, nome, descrizione, autori, licenza,
  lingue, versioni, link al `.zip` e la sua impronta **sha256**;
- **pubblicare** un modulo = aprire una pull request che aggiunge la
  propria voce. Una verifica automatica controlla che lo zip sia valido,
  che l'impronta corrisponda e che la licenza sia dichiarata;
- il server di ogni master scarica `index.json` solo quando l'amministratore
  apre la scheda Store, e verifica l'impronta di ogni zip che scarica;
- chi ospita LightWebVTT può indicare un altro indice
  (`-store-url`), o nessuno.

Nessun account, nessun pagamento, nessun tracciamento. I numeri di
installazioni del mockup sono un'idea facoltativa (si potrebbero contare
dai download dei rilasci su GitHub).

## 7. Il modulo SRD 5.2 (incluso)

Il modulo di riferimento, ed esempio per chi scrive moduli.

- Contenuto: il **System Reference Document 5.2.1** di Wizards of the
  Coast, le regole base della quinta edizione 2024, rilasciato sotto
  **Creative Commons Attribution 4.0** ([fonte](https://www.dndbeyond.com/srd)).
  La licenza CC-BY-4.0 permette di usarlo, modificarlo e distribuirlo,
  anche tradotto, purché si citi la fonte con la frase di attribuzione
  (nel manifesto, sopra).
- **Nome**: "SRD 5.2", non "D&D 5.5": la licenza copre il testo delle
  regole, non i marchi *Dungeons & Dragons* e *D&D*. Si può scrivere
  "compatibile con la quinta edizione".
- Contiene: scheda del personaggio (caratteristiche, tiri salvezza,
  abilità, attacchi, incantesimi con slot, inventario, note), scheda del
  mostro, compendio di mostri, incantesimi, oggetti magici, equipaggiamento,
  classi, specie, background, talenti, condizioni e regole.
- **Lingue**: l'SRD ufficiale è in inglese. La versione italiana va
  tradotta (la licenza lo consente) o presa da una traduzione ufficiale,
  se esiste sotto la stessa licenza: da verificare.

## 8. Documentazione per chi sviluppa moduli

Da scrivere insieme al codice, in `docs/SVILUPPARE-MODULI.md`:

1. un modulo minimo funzionante in 5 minuti (una scheda con 3 campi);
2. riferimento completo di manifesto, campi, formule, blocchi, compendio;
3. come provarlo in locale (`lightwebvtt -dev-module ./mio-modulo`
   ricarica il modulo a ogni modifica e mostra gli errori in chiaro);
4. come pubblicarlo nello store;
5. il modulo SRD 5.2 come esempio completo.

## 9. Fuori dalla prima versione

- **Script nei moduli** (automazioni, regole complesse). Se un giorno
  servissero, in una sandbox (iframe isolato) e con permessi espliciti.
- Moduli che cambiano la mappa (griglie esagonali, misure diverse).
- Tiri contro una difficoltà o tiri del bersaglio automatici.
- Contenuti a pagamento: lo store resta gratuito.

## 10. Piano di lavoro proposto

1. **v0.2** Motore dei moduli: manifesto, schede dichiarative, formule,
   finestra Scheda, schede collegate ai token, campo "Sistema di gioco".
2. **v0.3** Compendio: indice e ricerca lato server, finestra Compendio,
   mostri sulla mappa, voci aggiunte alle schede. Modulo SRD 5.2 incluso
   (prima in inglese).
3. **v0.4** `/admin`, installazione da zip, store gratuito, guida per
   sviluppare moduli. Traduzione italiana dell'SRD 5.2.
