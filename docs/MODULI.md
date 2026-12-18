# Moduli: progettazione

> Stato: **approvata e sviluppata**. La versione 0.2 contiene il motore dei
> moduli, le schede e il modulo SRD 5.2 con le schede di personaggio e
> mostro; la 0.3 aggiunge il compendio; la 0.4 la pagina dei moduli del
> server (installazione da `.zip` e dallo store, aggiornamento, rimozione),
> lo store ([LightWebVTT-modules](https://github.com/froll0/LightWebVTT-modules)),
> le classi e la traduzione italiana dell'SRD 5.2; la 0.5 le condizioni, la
> barra delle azioni e il bonus d'iniziativa dichiarati dal modulo.
> Il riferimento di quello che funziona oggi, per chi crea un
> modulo, è [SVILUPPARE-MODULI.md](SVILUPPARE-MODULI.md): dove questa
> pagina e quella differiscono, vale quella.
>
> Le schermate sono nel mockup: `mockup/tavolo.html` (finestre Scheda e
> Compendio), `mockup/compendio.html` (classi e testo italiano),
> `mockup/home.html` (scelta del sistema), `mockup/admin.html`
> (moduli del server), `mockup/store.html` (sito dello store).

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
| Barra degli strumenti | Due pulsanti: **Schede** (tasto K) e **Compendio** (tasto L). Schede apre l'elenco delle schede che puoi vedere. |
| Finestre Scheda | **Una finestra per scheda**: se ne tengono aperte quante si vuole (il master ha sotto mano i PNG di uno scontro). Finestra ampia (circa 680 px, su due colonne) con un pulsante per **ingrandirla** a tutto schermo. Ogni valore con un dado è cliccabile e tira in chat con l'etichetta. |
| Finestra Compendio | Ricerca, categorie, scheda della voce. Formule di dado cliccabili. Il master mette un mostro sulla mappa (diventa un token con la sua scheda); i giocatori aggiungono incantesimi e oggetti alla scheda. |
| Popup del token | Pulsante **Scheda**. |
| `/admin` ("Moduli del server", link in fondo alla home) | Moduli installati, aggiornamenti, store, installazione da file. |
| Sito dello store | Sito pubblico e gratuito per sfogliare, installare e pubblicare moduli. |

Chi può fare cosa:

- **Master**: vede e modifica tutte le schede; mette mostri dal compendio;
  decide i **permessi di ogni scheda**, con un selettore nella scheda:
  - *Privata*: la vedono e modificano solo il proprietario e il master
    (predefinito);
  - *Visibile a tutti*: gli altri giocatori la leggono, senza modificarla
    né tirare dadi da lì;
  - *Modificabile da tutti*: utile per una scheda di gruppo, un PNG alleato,
    il bottino.
- **Giocatore**: vede le proprie schede e quelle che il master ha reso
  visibili; modifica le proprie e quelle modificabili da tutti.
- **Chi gestisce i moduli**: chi conosce la **password per creare partite**
  del server (`-create-password`, che esiste già). Se il server non ne ha
  una, chiunque lo apra, esattamente come per creare partite. Nessuna
  password in più.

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

> Questa è la proposta iniziale. Nello sviluppo alcuni nomi sono cambiati
> (per esempio `resource` è diventato un campo `number` per il valore più
> uno per il massimo, i pallini da segnare sono il tipo di campo `track`,
> le competenze il tipo `prof`): la sintassi definitiva è in
> [SVILUPPARE-MODULI.md](SVILUPPARE-MODULI.md).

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
- **Blocchi** di disposizione già pronti: `fields` (riga di campi con
  etichetta), `stats` (riquadri con un valore grande), `abilities`
  (caratteristica con il suo tiro salvezza e le sue abilità sotto), `rows`
  (righe con pallino di competenza, valore e tiro), `table` (tabella con
  colonne a scelta, es. armi o incantesimi), `track` (pallini da segnare:
  tiri contro la morte, esaurimento, slot, usi di un privilegio),
  `conditions`, `list`, `text`. Un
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
  `[[1d20+4]]` diventa un tiro cliccabile, `[[1d20+4|+4]]` lo stesso tiro
  mostrato come `+4`; `[[@spells/fireball|Fireball]]` un collegamento a
  un'altra voce dello stesso modulo.
- `data` riempie la scheda quando la voce diventa un token (mostri) o
  viene aggiunta a una scheda (incantesimi, oggetti). La raccolta dice a
  quale tipo di scheda (`sheet`) e, per le righe, a quale lista (`list`).
- Il server indicizza il compendio all'avvio: il browser chiede
  `GET /api/modules/srd52/search?q=gob&c=monsters` e riceve solo nomi e
  riassunti (al massimo 400); poi la singola voce con
  `GET /api/modules/srd52/entries/monsters/goblin-warrior`. Un compendio di
  migliaia di voci non pesa sul browser.
- Un mostro va sulla mappa con l'azione `comp.place` (solo il master): il
  server crea il token e la scheda collegata dai dati della voce, così il
  browser non deve fidarsi di sé stesso.
- I file grandi possono essere compressi (`.json.gz`).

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
                      "access": "private",
                      "values": { "name": "Arianna", "dex": 17, "level": 3 } } }
  ```
  `access`: `private` | `read` | `edit`. Il server manda a ogni giocatore
  solo le schede che può vedere, come fa già con i token nascosti.
- La partita ricorda `system: "srd52@1.0.0"`. Se il modulo viene
  aggiornato, la partita usa la nuova versione; se viene rimosso, la
  partita si apre lo stesso, senza schede, e i dati restano lì.

## 5. Moduli del server

Pagina `/admin`, con il link "Moduli del server" in fondo alla home.
Chiunque la può aprire per vedere quali sistemi ci sono; per cambiare
qualcosa serve la **password per creare partite** (se il server ne ha una).
Si può:

- vedere i moduli installati, con versione, autore, licenza e quante
  partite li usano;
- aggiornarli e rimuoverli;
- installarli dallo store, o caricando un `.zip`;
- in alternativa, senza browser: copiare la cartella del modulo in
  `data/modules/` e riavviare.

Controlli all'installazione: dimensione massima (32 MB lo zip, 4 MB a
file), solo file `.json` e `.json.gz`, immagini `png`, `jpg`, `webp`, testi
e `LICENSE` (niente `svg`, che può contenere script); percorsi dentro la
cartella del modulo; manifesto, schede, formule e compendio validi;
compatibilità con la versione di LightWebVTT. Il modulo viene scritto in
una cartella temporanea, ricaricato dal disco e solo allora sostituisce il
precedente: un'installazione fallita non cambia nulla. Le partite aperte
con quel modulo si ricollegano subito e i loro client si ricaricano.

Fatto nella 0.4 (`admin.go`, `web/admin.html`).

## 6. Lo store gratuito

Un **sito statico**, gratuito per sempre e senza server da mantenere:

- **Dove**: un repository pubblico su GitHub (`LightWebVTT-modules`) con
  una cartella per modulo (solo i dati dell'elenco, non i moduli). Da lì
  GitHub Actions genera il sito (GitHub Pages) e un `index.json` con, per
  ogni modulo, id, nome, descrizione, autori, licenza, lingue, versioni,
  link al `.zip` e la sua impronta **sha256**.
- **Sfogliare**: sul sito si cerca, si filtra per lingua, si apre la pagina
  del modulo (descrizione, immagini, versioni, licenza, attribuzione).
- **Installare**: il sito non può toccare il server di nessuno. "Apri e
  installa" ricorda l'indirizzo del tuo LightWebVTT e apre
  `https://tuo-server/admin?installa=<id>`: lì si conferma con la password
  per creare partite. Lo stesso elenco compare anche nella scheda Store di
  `/admin`, che scarica `index.json` solo quando la apri. Ogni zip scaricato
  viene verificato con l'impronta.
- **Pubblicare**: dal sito, "Pubblica un modulo": si incolla il link allo
  zip (per esempio un rilascio su GitHub del proprio progetto). Il sito
  legge id, versione e impronta dallo zip, se chi lo ospita lo permette al
  browser (altrimenti si scrivono a mano, dall'uscita di `lightwebvtt
  -check-module`), e prepara il file `modules/<id>.json` aprendo GitHub per
  la **pull request** (serve solo un account GitHub). La verifica automatica
  (`tools/build.py` con GitHub Actions) scarica lo zip, controlla impronta,
  id, versione e il modulo con `-check-module`; un revisore della comunità
  controlla licenza e contenuti e approva. Il modulo compare sul sito e in
  tutti i server. Aggiornare = stessa cosa con la nuova versione.
- Chi ospita LightWebVTT può indicare un altro indice (`-store-url`) o
  nessuno.

Formato di `index.json` (versione 1), come lo legge LightWebVTT
(`catalog.go`):

```json
{
  "format": 1,
  "updated": "2026-12-16T10:00:00Z",
  "modules": [
    {
      "id": "esempio",
      "name": { "it": "Esempio", "en": "Example" },
      "description": { "it": "…", "en": "…" },
      "authors": ["…"], "license": "CC0-1.0", "languages": ["it", "en"],
      "homepage": "https://…", "category": "generic",
      "versions": [
        { "version": "1.0.0", "lvtt": ">=0.3.0", "url": "https://…/esempio-1.0.0.zip",
          "sha256": "16b7632d…", "size": 3827, "date": "2026-12-16" }
      ]
    }
  ]
}
```

`category` è uno fra `fantasy`, `scifi`, `horror`, `historical`,
`modern`, `generic`, `other`.

Il server sceglie la versione più recente compatibile con sé (`lvtt`),
scarica lo zip (al massimo 32 MB), controlla l'impronta e che lo zip
contenga davvero quell'`id` e quella versione, poi lo installa come uno
zip caricato a mano. L'indice resta in memoria 10 minuti (**Aggiorna
elenco** lo rilegge).

Nessun account dello store, nessun pagamento, nessun tracciamento. Il
numero di installazioni è facoltativo (si può contare dai download dei
rilasci su GitHub).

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
- **Scheda del personaggio**, con tutti i campi della scheda ufficiale
  2024:
  - *identità*: nome, classe, sottoclasse, livello, specie, background,
    punti esperienza, ispirazione eroica;
  - *combattimento*: classe armatura (con scudo), punti ferita attuali,
    massimi e temporanei, dadi vita (usati e totali), tiri contro la morte
    (3 successi, 3 fallimenti), iniziativa, velocità, taglia, percezione
    passiva, bonus di competenza, esaurimento (6 livelli), condizioni;
  - *caratteristiche*: le sei caratteristiche, ognuna con punteggio,
    modificatore, tiro salvezza e le sue abilità sotto (competenza o
    maestria);
  - *addestramento e competenze*: armature (leggere, medie, pesanti,
    scudi), armi, strumenti, lingue;
  - *armi e trucchetti offensivi*: nome, attacco o CD, danni e tipo, note
    (proprietà e maestria dell'arma);
  - *privilegi di classe, tratti di specie, talenti*, con i pallini degli
    usi;
  - *incantesimi*: caratteristica da incantatore, modificatore, CD del tiro
    salvezza, bonus di attacco, slot dal 1° al 9° livello, elenco di
    trucchetti e incantesimi preparati (livello, tempo di lancio, gittata,
    concentrazione, rituale, componente materiale, note);
  - *equipaggiamento*: oggetti, monete (MR, MA, ME, MO, MP), sintonia con
    al massimo 3 oggetti magici;
  - *personaggio*: allineamento, aspetto, storia e personalità, note.
- **Scheda del mostro** nel formato del blocco statistiche: CA, iniziativa,
  PF (con la formula), velocità, caratteristiche con modificatore e tiro
  salvezza, abilità, sensi, lingue, grado di sfida e PE, tratti, azioni,
  note del master.
- **Compendio** (dalla 0.3), generato dal PDF ufficiale con
  `tools/srd52-extract.py`: 330 mostri, 339 incantesimi, 258 oggetti
  magici, 157 voci di equipaggiamento (armi, armature, strumenti, oggetti
  d'avventura), 17 talenti, specie e background, 155 voci di regole e
  condizioni (il glossario).
- **Classi** (0.4, fatto; progetto approvato sul mockup
  `mockup/compendio.html`): una nuova raccolta *Classi*, 62 voci, con
  - le 12 classi: tratti base, tabella dei livelli (con evidenziata la
    riga del livello del personaggio), poi i privilegi livello per livello;
  - le 12 sottoclassi, voci a sé collegate alla loro classe;
  - le opzioni da scegliere una per una (Suppliche occulte, Metamagia),
    voci a sé come i talenti.
  Le liste degli incantesimi di classe non sono voci: il pulsante
  "Incantesimi del …" filtra gli incantesimi per classe.
  **Aggiungi alla mia scheda** su una classe chiede conferma, con caselle,
  e poi scrive classe e dado vita e aggiunge a *Privilegi di classe* il
  testo dei privilegi fino al livello del personaggio; ripetuto dopo un
  passaggio di livello, aggiunge solo quelli nuovi. Su una sottoclasse fa
  lo stesso con i suoi privilegi. Il formato resta generico, utile a ogni
  modulo: vedi SVILUPPARE-MODULI.md.
- **Italiano** (0.4, fatto): ogni voce ha nome, riassunto e
  testo in inglese e in italiano (il formato `{ "en": …, "it": … }` che il
  compendio già legge). Il compendio segue la lingua dell'interfaccia; una
  voce non ancora tradotta resta in inglese con il segno «in inglese». La
  ricerca trova i nomi in entrambe le lingue, e nella voce italiana il
  nome originale compare accanto al titolo.
  - *Terminologia e testo di partenza*: la traduzione italiana ufficiale
    dell'**SRD 5.1** ([PDF](https://media.wizards.com/2023/downloads/dnd/SRD_CC_v5.1_IT.pdf),
    anch'essa CC-BY-4.0). Dove il testo 5.2.1 coincide con il 5.1 si parte
    da quello, adattato alle regole 2024; i termini nuovi del 2024 si
    traducono nello stesso stile. L'attribuzione cita entrambi i documenti
    e dice che il testo è tradotto e modificato.
  - *Unità*: metri, come nei manuali italiani (1,5 m ogni 5 piedi: 30 piedi
    = 9 m, un quadretto = 1,5 m); libbre in chilogrammi a metà (1 lb =
    0,5 kg); miglia in chilometri (1 miglio = 1,5 km).
  - *Ordine*: regole e condizioni, classi, incantesimi, origini e talenti,
    equipaggiamento, oggetti magici, mostri. Ogni parte è un commit a sé.
  - *Dove*: `tools/srd52-it/`, un file per raccolta, con le regole di stile e
    il glossario in `GLOSSARIO.md`; `tools/srd52-extract.py` unisce la
    traduzione al testo inglese.
  - *Stato*: regole e condizioni (155 voci) e classi (62 voci: classi,
    sottoclassi, suppliche occulte e opzioni di metamagia, con i privilegi
    di "Aggiungi alla scheda"), incantesimi (339 voci), origini (13 voci:
    background e specie), talenti (17 voci), equipaggiamento (157 voci,
    con pesi in chilogrammi e monete italiane), oggetti magici (258 voci)
    e mostri (330 voci, con il blocco statistiche in italiano e le distanze
    in metri) tradotti per intero: tutto l'SRD 5.2.1 è disponibile in
    italiano.

## 8. Documentazione per chi sviluppa moduli

Scritta insieme al codice: [SVILUPPARE-MODULI.md](SVILUPPARE-MODULI.md),
con un modulo di esempio in [`esempio-modulo`](esempio-modulo). Oggi copre
i punti 1, 2 (schede e compendio) e 5; la pubblicazione nello store e
l'opzione `-dev-module` arriveranno con le versioni successive. Contenuto
previsto:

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

1. ~~**v0.2**~~ (fatto) Motore dei moduli: manifesto, schede dichiarative, formule,
   finestra Scheda, schede collegate ai token, campo "Sistema di gioco".
2. ~~**v0.3**~~ (fatto) Compendio: indice e ricerca lato server, finestra
   Compendio, mostri sulla mappa, voci aggiunte alle schede. Modulo SRD 5.2
   incluso, in inglese, senza le classi.
3. ~~**v0.4**~~ (fatto) "Moduli del server", installazione da zip, store
   gratuito (repository, sito, pubblicazione), guida per sviluppare moduli.
   Classi nel compendio e "aggiungi alla scheda" per le classi; traduzione
   italiana dell'SRD 5.2.1.
4. ~~**v0.5**~~ (fatto) Condizioni, barra delle azioni e bonus d'iniziativa
   dichiarati dal modulo (vedi SVILUPPARE-MODULI.md).
