# Sviluppare un modulo

Questa guida spiega come creare un **modulo** per LightWebVTT: l'integrazione
di un sistema di gioco di ruolo, con le sue schede e il suo compendio. Non serve saper
programmare: un modulo è una cartella di file JSON, senza codice.

Per il progetto generale dei moduli (store, compendio, pagina di
amministrazione) vedi [MODULI.md](MODULI.md). Questa pagina è il
riferimento di quello che funziona oggi, nella versione 0.5.

**Indice**

1. [Il primo modulo in cinque minuti](#1-il-primo-modulo-in-cinque-minuti)
2. [Come provarlo](#2-come-provarlo)
3. [Il manifesto `module.json`](#3-il-manifesto-modulejson)
4. [Le schede](#4-le-schede)
5. [I campi](#5-i-campi)
6. [Le formule](#6-le-formule)
7. [I tiri di dado](#7-i-tiri-di-dado)
8. [La disposizione: blocchi e tab](#8-la-disposizione-blocchi-e-tab)
9. [Le lingue](#9-le-lingue)
10. [Schede e token](#10-schede-e-token)
11. [Il compendio](#11-il-compendio)
12. [Limiti e controlli](#12-limiti-e-controlli)
13. [Licenza dei contenuti](#13-licenza-dei-contenuti)
14. [Pubblicare nello store](#14-pubblicare-nello-store)

---

## 1. Il primo modulo in cinque minuti

Nella cartella [`esempio-modulo`](esempio-modulo) trovi un modulo completo
e piccolo, da copiare e modificare:

```
esempio-modulo/
├── module.json        chi è il modulo e che licenza ha
├── sheets/
│   └── eroe.json      la scheda "Eroe"
├── compendium/
│   ├── armi.json      le armi, da aggiungere alla scheda
│   └── regole.json    una regola, da leggere
└── lang/
    ├── it.json        i testi in italiano
    └── en.json        i testi in inglese
```

La scheda `eroe.json`, in breve:

```json
{
  "label": "k.eroe",
  "title": "nome",
  "players": true,
  "token": { "name": "nome", "hp": "pf", "hpMax": "pfMax" },
  "fields": {
    "nome":    { "type": "text", "label": "f.nome" },
    "forza":   { "type": "number", "label": "f.forza", "default": 2, "min": 0, "max": 6 },
    "esperto": { "type": "prof", "label": "f.esperto" },
    "bonus":   { "calc": "@forza + @esperto * 2", "signed": true }
  },
  "header": [
    { "type": "stats", "items": [
      { "label": "s.bonus", "value": "@bonus", "signed": true, "roll": "2d6+@bonus" }
    ] }
  ],
  "tabs": [
    { "label": "t.scheda", "blocks": [ { "type": "fields", "items": ["nome", "forza"] } ] }
  ]
}
```

Si legge così: la scheda ha un nome, una Forza da 0 a 6 (parte da 2), un
pallino "Esperto" e un **Bonus calcolato** (Forza, più 2 se esperto). In
alto c'è un riquadro con il Bonus: cliccandolo si tira `2d6` più il Bonus
e il risultato va in chat.

## 2. Come provarlo

Ci sono due modi. Mentre lo scrivi conviene il primo; per darlo ad altri,
il secondo.

**Dalla cartella `data/modules/`**

1. Copia la cartella del modulo dentro `data/modules/`, accanto alle
   partite. Il nome della cartella non conta: conta l'`id` nel manifesto.
   ```
   data/
   ├── games/
   └── modules/
       └── esempio/
           └── module.json …
   ```
2. Riavvia LightWebVTT. Nel terminale compare una riga per ogni modulo:
   ```
   modulo esempio 1.0.0 (CC0-1.0)
   ```
   Se il modulo ha un errore, la riga lo spiega e il modulo viene saltato:
   ```
   modulo "esempio" non caricato: sheets/eroe.json: campo bonus: formula "@forza + @espert": il campo espert non esiste
   ```
3. Nella Home, in **Crea una partita**, scegli il tuo modulo in **Sistema
   di gioco** e crea la partita.
4. Al tavolo, il pulsante con la figura (tasto `K`) apre il menu delle
   schede: **Nuova scheda** crea una scheda del tipo che scegli.

**Come file `.zip`, dalla pagina Moduli del server**

Comprimi la cartella del modulo in un file `.zip` (con `module.json` nella
radice dello zip, oppure dentro un'unica cartella: vanno bene entrambi) e
caricalo da **Moduli del server**, il link in fondo alla Home (vedi
[Installare un modulo](INSTALLAZIONE.md#installare-un-modulo)). Il server
controlla tutto prima di installarlo: se c'è un errore lo mostra nella
pagina e lascia il modulo di prima com'era. Caricare un nuovo `.zip` con lo
stesso `id` aggiorna il modulo, senza riavviare.

Per controllare uno `.zip` senza installarlo, dalla riga di comando:

```bash
./lightwebvtt -check-module mio-modulo.zip
```
```
OK: modulo esempio 1.0.0 (CC0-1.0), 1 tipi di scheda, 3 voci nel compendio
sha256 16b7632d…
per lo store: {"version":"1.0.0","lvtt":">=0.3.0","url":"https://…/mio-modulo.zip","sha256":"16b7632d…","size":3827}
```

Se c'è un errore la riga inizia con `ERRORE:` e il comando esce con il
codice 1. L'ultima riga serve per pubblicare il modulo nello store (vedi
[Pubblicare nello store](#14-pubblicare-nello-store)).

Nello `.zip` sono ammessi solo file `.json`, `.json.gz`, immagini `.png`,
`.jpg` e `.webp`, testi `.md` e `.txt` e i file `LICENSE`, `NOTICE`,
`README`, `AUTHORS`; nessun programma. Le cartelle nascoste e quelle che
alcuni programmi di compressione aggiungono da soli (`__MACOSX`,
`.DS_Store`) vengono ignorate.

Dopo ogni modifica ai file riavvia il server e ricarica la pagina. Le
partite esistenti restano: i valori già scritti nelle schede sono
conservati, anche se nel frattempo hai aggiunto o tolto campi.

> Il modulo **SRD 5.2** incluso in LightWebVTT è un esempio completo e
> grande: lo trovi in [`modules/srd52`](../modules/srd52) nel codice
> sorgente.

## 3. Il manifesto `module.json`

```json
{
  "id": "esempio",
  "name": { "it": "Esempio", "en": "Example" },
  "description": { "it": "Un modulo minimo da copiare", "en": "A minimal module to copy" },
  "version": "1.0.0",
  "lvtt": ">=0.3.0",
  "authors": ["Il tuo nome"],
  "license": "CC0-1.0",
  "attribution": "",
  "languages": ["it", "en"],
  "homepage": "https://…",
  "sheets": { "eroe": "sheets/eroe.json" },
  "compendium": [
    { "id": "mostri", "file": "compendium/mostri.json" }
  ],
  "conditions": [
    { "id": "prono", "label": "cond.prono", "abbr": "cond.prono.abbr", "entry": "regole/prono" }
  ]
}
```

| Chiave | Obbligatoria | Significato |
|---|:-:|---|
| `id` | sì | Minuscole, cifre e trattini, fino a 40 caratteri. Identifica il modulo e non deve cambiare mai: le partite lo ricordano. |
| `name` | sì | Il nome mostrato, per lingua. |
| `description` | | Una riga di descrizione, per lingua. |
| `version` | sì | Nel formato `1.2.3` ([semver](https://semver.org/lang/it/)). |
| `lvtt` | | Le versioni di LightWebVTT con cui funziona, nella forma `>=0.3.0`. Un modulo con il compendio richiede almeno la 0.3.0. Su una versione più vecchia il modulo non viene caricato. |
| `authors` | | Elenco di nomi. |
| `license` | sì | La licenza dei contenuti, con il suo identificativo [SPDX](https://spdx.org/licenses/): `CC-BY-4.0`, `CC0-1.0`, `MIT`… |
| `attribution` | | Il testo di attribuzione, se la licenza lo richiede (le CC-BY lo richiedono). |
| `languages` | sì | Le lingue dei testi, la prima è quella di riserva. |
| `homepage` | | Dove trovare il modulo. |
| `sheets` | sì | I tipi di scheda: nome del tipo → file. Da 1 a 20. Il nome del tipo segue le regole dei nomi dei campi. |
| `compendium` | | Le raccolte del compendio, nell'ordine in cui compaiono: `id` (come i nomi dei campi) e `file`. Fino a 30. Vedi [Il compendio](#11-il-compendio). |
| `conditions` | | Le condizioni del gioco, proposte nel riquadro dei token. Fino a 60. Vedi sotto. |

Chiavi sconosciute sono un errore: così un errore di battitura non passa
inosservato.

### Le condizioni

Dalla versione 0.5 di LightWebVTT, nel riquadro di un token il pulsante
**+ Condizione** propone le condizioni del modulo (si può sempre scriverne
una a mano). Ogni condizione ha:

| Chiave | Obbligatoria | Significato |
|---|:-:|---|
| `id` | sì | Come i nomi dei campi. È il valore salvato sul token: non cambiarlo. |
| `label` | sì | Il nome, come chiave dei testi (vedi [Le lingue](#9-le-lingue)). |
| `abbr` | | La sigla di due lettere disegnata sul token, come chiave dei testi. Se manca, le prime due lettere del nome. |
| `entry` | | La voce del compendio con la regola, nella forma `raccolta/voce`: un click sul nome della condizione la apre. |

Un modulo che usa `conditions` richiede `"lvtt": ">=0.5.0"`.

## 4. Le schede

Un file di scheda descrive un **tipo di scheda** (personaggio, mostro,
veicolo…):

| Chiave | Significato |
|---|---|
| `label` | Il nome del tipo, mostrato nel menu: "Nuova scheda: Eroe". |
| `title` | Il campo che dà il nome alla scheda (di solito il nome del personaggio). |
| `players` | `true` se i giocatori possono crearne. Altrimenti solo il master. |
| `token` | Il collegamento con i token sulla mappa: vedi [Schede e token](#10-schede-e-token). |
| `actions` | Gli attacchi e i tiri della barra delle azioni: vedi [La barra delle azioni](#la-barra-delle-azioni). |
| `fields` | I campi: vedi [I campi](#5-i-campi). |
| `header` | I blocchi sempre visibili in cima alla scheda. |
| `tabs` | Le sezioni della scheda, ognuna con i suoi blocchi. |

Una scheda della partita conserva **solo i valori scritti** dai
giocatori. I campi calcolati, le etichette e la disposizione vengono dal
modulo: se correggi una formula, tutte le schede esistenti la usano.

## 5. I campi

`fields` è un oggetto: nome del campo → definizione. Il nome inizia con
una lettera e contiene lettere, cifre e `_` (fino a 40 caratteri); è
quello che le formule usano con `@`. Una scheda ha al massimo 1000 campi.

Ogni campo ha `type` e, di solito, `label` (vedi [Le lingue](#9-le-lingue)).
Ogni campo può avere un `default`, il valore di una scheda nuova.

| `type` | Che cos'è | Opzioni | Valore nelle formule |
|---|---|---|---|
| `number` | Un numero. | `min`, `max` (numeri). | Il numero. |
| `text` | Una riga di testo. | `maxLen` (normale 200). | 0 |
| `textarea` | Un testo lungo, su più righe. | `maxLen` (normale 5000). | 0 |
| `check` | Una casella sì/no, disegnata come un pallino. | | 1 o 0 |
| `prof` | Un pallino a tre stati: vuoto, pieno, doppio. Ogni click passa al successivo. Pensato per le competenze. | | 0, 1 o 2 |
| `choice` | Un menu a tendina. | `options`: elenco di `{ "value": …, "label": "…" }`. Il valore può essere un numero o un testo. | Il valore, se è un numero; altrimenti 0. |
| `track` | Una fila di pallini da segnare: tiri contro la morte, slot, usi di un privilegio. | `max`: un numero o una [formula](#6-le-formule), per esempio `"@level"`. Si vedono al massimo 30 pallini. | Quanti pallini sono segnati. |
| `list` | Una tabella con righe aggiunte dai giocatori: armi, incantesimi, oggetti. | `columns` (vedi sotto), `maxRows` (normale 100). | 0 |

Un **campo calcolato** non ha `type` ma `calc`, una formula. Non si può
scrivere: si aggiorna da solo quando cambiano i campi da cui dipende.
Con `"signed": true` viene mostrato con il segno: `+3`, `−1`.

```json
"dexMod": { "calc": "floor((@dex - 10) / 2)", "signed": true }
```

Le **colonne** di una lista:

| Chiave | Significato |
|---|---|
| `key` | Il nome della colonna (stesse regole dei campi). |
| `label` | L'intestazione. |
| `type` | `text` (normale), `number` o `check`. |
| `roll` | Un tiro: accanto alla cella compare un dado. Dentro il tiro `{}` è il contenuto della cella: vedi [I tiri di dado](#7-i-tiri-di-dado). |
| `width` | La larghezza relativa (normale 1). |

## 6. Le formule

Le formule servono ai campi calcolati (`calc`), ai valori dei blocchi
(`value`) e ai massimi dei `track`. Possono usare:

- numeri: `2`, `0.5`;
- i campi della scheda: `@dex`, `@level`;
- `+ - * /` e le parentesi;
- le funzioni `floor` (arrotonda per difetto), `ceil` (per eccesso),
  `round`, `abs`, `min(a, b, …)`, `max(a, b, …)` e `pick(i, a, b, c, …)`,
  che sceglie l'elemento numero `i` (contando da 0) dell'elenco.

Esempi dall'SRD 5.2:

```json
"dexMod":    { "calc": "floor((@dex - 10) / 2)" },
"pb":        { "calc": "2 + floor((@level - 1) / 4)" },
"stealth":   { "calc": "@dexMod + @pb * @stealthProf" },
"spellMod":  { "calc": "pick(@castAb, @strMod, @dexMod, @conMod, @intMod, @wisMod, @chaMod)" }
```

Nell'ultimo esempio `castAb` è un `choice` con valori da 0 a 5: la
caratteristica da incantatore.

Non ci sono variabili, cicli o testi: una formula dà sempre un numero. Un
campo calcolato non può dipendere da se stesso, nemmeno passando per
altri campi: il server lo controlla e rifiuta il modulo. Una divisione
per zero dà 0.

## 7. I tiri di dado

Dove un blocco ha `roll`, il suo valore diventa cliccabile e il tiro va in
chat, calcolato dal server come gli altri tiri (`/r`). Il tiro usa la
sintassi dei dadi di LightWebVTT (`1d20+3`, `2d20kh1`, `4d6kh3`) con in
più:

| Scrivi | Diventa |
|---|---|
| `@campo` | Il valore numerico del campo, anche calcolato: `1d20+@stealth` → `1d20+7`. |
| `{campo}` | Il **testo** del campo, così com'è: utile quando la scheda contiene una formula di dadi scritta dal giocatore, per esempio i dadi vita di un mostro `{hpRoll}` → `2d8+2`. |
| `{}` | Solo nelle colonne delle liste: il contenuto della cella. Se il giocatore ha scritto `1d8+@dexMod`, anche i `@campo` della cella vengono sostituiti. |

I segni doppi si sistemano da soli: `1d20+@mod` con un modificatore
negativo diventa `1d20-1`, non `1d20+-1`.

`rollLabel` (dove esiste) è l'etichetta del tiro in chat; se manca si usa
`label`. Quando un giocatore tira dalla scheda di un altro, o il master da
una scheda di un PNG, all'etichetta si aggiunge il nome della scheda.

## 8. La disposizione: blocchi e tab

`header` è un elenco di blocchi sempre visibili. `tabs` è un elenco di
sezioni `{ "label": "…", "blocks": [ … ] }`: la scheda mostra una riga di
linguette e una sezione per volta.

Un modulo non scrive HTML: sceglie fra questi blocchi. Ogni blocco può
avere un `title`, un piccolo titolo sopra.

### `fields`: campi con l'etichetta

```json
{ "type": "fields", "items": ["name", "class", { "field": "level", "w": 0.5 }] }
```

Una riga di campi, ognuno con la sua etichetta sopra; va a capo da sola.
`w` è la larghezza relativa (normale 1). Testi lunghi e liste occupano
tutta la riga.

### `stats`: riquadri con un valore grande

```json
{ "type": "stats", "items": [
  { "label": "f.ac", "fields": ["ac", "shield"] },
  { "label": "f.hp", "fields": ["hp", { "field": "hpMax", "prefix": "/" }, "hpTemp"], "w": 2 },
  { "label": "s.death", "fields": ["deathOk", "deathKo"], "stack": true },
  { "label": "s.init", "value": "@init", "signed": true, "roll": "1d20+@init" }
] }
```

Ogni riquadro ha un'etichetta e **o** un valore calcolato (`value`, una
formula, con `signed` e `roll` facoltativi) **o** dei campi da scrivere
(`fields`). I campi dopo il primo mostrano la loro etichetta piccola;
`prefix` la sostituisce con un testo (per esempio `/` fra PF e PF
massimi). `stack: true` mette i campi uno sotto l'altro, ognuno con la sua
etichetta. Con `fields` e `roll` accanto ai campi compare un dado. `w` è
la larghezza relativa.

### `abilities`: caratteristiche con tiri collegati

```json
{ "type": "abilities", "items": [
  { "label": "abil.dex", "score": "dex", "mod": "dexMod",
    "roll": "1d20+@dexMod", "rollLabel": "roll.check.dex",
    "rows": [
      { "label": "row.save", "prof": "dexSaveProf", "value": "@dexSave", "roll": "1d20+@dexSave" },
      { "label": "skill.stealth", "prof": "stealthProf", "value": "@stealth", "roll": "1d20+@stealth" }
    ] }
] }
```

Un riquadro per caratteristica: nome e modificatore (`mod`, cliccabile se
c'è `roll`), il punteggio da scrivere (`score`) e sotto le righe collegate,
come nel blocco `rows`. Con `"compact": true` i riquadri sono più stretti.

### `rows`: righe con competenza, valore e tiro

```json
{ "type": "rows", "title": "f.forza", "rows": [
  { "label": "r.prova", "prof": "esperto", "value": "@bonus", "roll": "2d6+@bonus" }
] }
```

Ogni riga: un pallino facoltativo (`prof`, un campo `prof` o `check`),
l'etichetta e il valore (`value`, una formula), cliccabile se c'è `roll`.

### `list`: una tabella

```json
{ "type": "list", "field": "weapons" }
```

Mostra un campo `list`, con il pulsante per aggiungere righe e la × per
toglierle. Il titolo è l'etichetta del campo, o `title`.

### `grid` e `column`: affiancare blocchi

```json
{ "type": "grid", "min": 260, "blocks": [
  { "type": "column", "blocks": [ { "type": "fields", "items": ["appearance"] } ] },
  { "type": "fields", "items": ["languages"] }
] }
```

`grid` mette i suoi blocchi in colonne larghe almeno `min` pixel (normale
220): su uno schermo stretto vanno uno sotto l'altro. `column` raggruppa
più blocchi in una colonna sola.

### `note`: un testo fisso

```json
{ "type": "note", "text": "n.aiuto" }
```

Una riga di spiegazione in grigio.

## 9. Le lingue

Le etichette (`label`, `title`, `text`, le opzioni dei `choice`) sono
**chiavi**: il testo vero sta in `lang/<lingua>.json`, uno per lingua
dichiarata in `languages`.

```json
{
  "f.forza": "Forza",
  "s.bonus": "Bonus"
}
```

Si usa la lingua dell'interfaccia; se lì manca una chiave, la prima lingua
di `languages`; se manca anche lì, la chiave stessa. Quindi un modulo in
una lingua sola può anche scrivere i testi direttamente al posto delle
chiavi.

Anche un `default` di testo è una chiave: `"default": "size.medium"` fa
partire una scheda nuova con "Media" in italiano e "Medium" in inglese.

I codici di lingua sono di due lettere minuscole (`it`, `en`, `de`…).
LightWebVTT oggi ha l'interfaccia in italiano e in inglese.

## 10. Schede e token

```json
"token": { "name": "name", "hp": "hp", "hpMax": "hpMax", "init": "init" }
```

Quando una scheda è collegata a un token (dalla finestra del token, o con
**Crea scheda** nel popup di un token), LightWebVTT tiene allineati:

- il nome del token con il campo `name`;
- i punti ferita del token con i campi `hp` e `hpMax`, nei due sensi: un
  danno scritto sul token cambia la scheda, e viceversa.

I campi `hp` e `hpMax` devono essere di tipo `number`. `init` è il campo
(anche calcolato) con il **bonus d'iniziativa**: quando un giocatore tira
l'iniziativa del suo token nella linguetta Combattimento, al d20 si
aggiunge questo valore. Tutte le chiavi sono facoltative. Se un tipo di
scheda non ha `token`, le sue schede non si collegano.

### La barra delle azioni

Quando un token collegato a una scheda è selezionato, o è il suo turno,
in basso compare la barra delle azioni. `actions` dice che cosa mostrare:
una lista di gruppi, ognuno con un'etichetta. Un gruppo è di due tipi.

**Gli attacchi da una lista** (per esempio le armi): una riga della lista
diventa un pulsante, e il click tira insieme il colpo e i danni.

```json
{ "label": "act.attacks", "list": "weapons", "name": "name", "atk": "atk", "dmg": "dmg", "type": "type", "note": "notes" }
```

`list` è il campo lista; `name`, `atk`, `dmg`, `type` e `note` sono i
`key` delle sue colonne. `atk` e `dmg` devono essere colonne con un
`roll` (vedi [I tiri di dado](#7-i-tiri-di-dado)): la barra usa lo stesso
tiro del dado accanto alla cella. Le righe senza colpo né danni non
compaiono. Con un 20 naturale il server raddoppia i dadi dei danni.

**Tiri fissi** (prove, tiri salvezza):

```json
{ "label": "act.saves", "rolls": [ { "label": "abil.str", "roll": "1d20+@strSave" } ] }
```

Ogni tiro ha un'etichetta (chiave dei testi) e un'espressione con le
regole dei tiri di dado. Da 1 a 40 tiri per gruppo, al massimo 20 gruppi.
Un modulo che usa `actions` o `token.init` richiede `"lvtt": ">=0.5.0"`.

## 11. Il compendio

Il compendio è la raccolta di tutto il contenuto del gioco: mostri,
incantesimi, oggetti, regole. Nel tavolo si apre con il pulsante
**Compendio** (tasto `L`), che compare solo se il modulo ne ha uno. Il
browser non scarica mai tutto il compendio: chiede al server i risultati
di una ricerca e poi la sola voce che si apre.

Ogni **raccolta** è un file JSON elencato in `compendium` nel manifesto:

```json
{
  "label": "comp.mostri",
  "sheet": "mostro",
  "entries": [
    {
      "id": "goblin",
      "name": { "it": "Goblin", "en": "Goblin" },
      "summary": "Umanoide piccolo · GS 1/4",
      "tags": ["gs-1-4", "umanoide"],
      "size": 1,
      "data": { "name": "Goblin", "ca": 15, "pf": 7, "pfMax": 7 },
      "text": "**CA** 15 · **PF** 7 ([[2d6]])\n\n#### Azioni\n\n**Scimitarra.** [[1d20+4|+4]] per colpire, [[1d6+2]] taglienti."
    }
  ]
}
```

Le chiavi della raccolta:

| Chiave | Obbligatoria | Significato |
|---|:-:|---|
| `label` | | Il nome della raccolta, mostrato come categoria. Può essere una chiave dei file di lingua (vedi [Le lingue](#9-le-lingue)). Se manca, l'`id`. |
| `sheet` | | Il tipo di scheda a cui vanno i `data` delle voci. |
| `list` | | Un campo `list` della scheda `sheet`: se c'è, le voci diventano righe di quella lista. |
| `entries` | sì | Le voci, fino a 5000 per raccolta. |

Le chiavi di una voce:

| Chiave | Obbligatoria | Significato |
|---|:-:|---|
| `id` | sì | Minuscole, cifre e trattini, fino a 80 caratteri, unico nella raccolta. Non deve cambiare: i collegamenti lo usano. |
| `name` | sì | Il nome, testo o oggetto lingua → testo. La ricerca guarda i nomi in tutte le lingue. |
| `summary` | | Una riga sotto il nome: tipo, livello, rarità. |
| `tags` | | Parole chiave (minuscole): la ricerca trova anche quelle. |
| `text` | | Il testo completo, nel formato descritto sotto. Testo o oggetto lingua → testo, fino a 200 KB. |
| `data` | | I valori da copiare nella scheda (vedi sotto). |
| `list` | | Per questa voce, una lista diversa da quella della raccolta (es. le armi in una raccolta di equipaggiamento). |
| `size` | | Le caselle occupate dal token, da 1 a 4 (mostri grandi). |

### Che cosa si può fare con una voce

Dipende da `sheet` e `list`:

- **`sheet` senza `list`** (es. i mostri): il master vede **Metti sulla
  mappa**. Nasce un token al centro della vista, grande `size` caselle,
  con una scheda nuova di tipo `sheet` collegata e già compilata con
  `data`.
- **`sheet` con `list`** (es. incantesimi, oggetti): chi ha una scheda di
  tipo `sheet` che può modificare vede **Aggiungi alla scheda**: `data`
  diventa una nuova riga della lista. Le chiavi di `data` sono allora le
  `key` delle colonne.
- **senza `sheet`** (es. regole, talenti): la voce si legge soltanto.
- **con `apply`** (es. le classi), in una raccolta con `sheet`: **Aggiungi
  alla scheda** scrive più campi insieme, dopo una conferma con le caselle
  di quello che cambia. Vedi sotto.

Tutti possono **mostrare in chat** una voce: in chat compare un
collegamento che apre la voce a chi lo clicca.

Al caricamento il server controlla `data` come se fosse scritto da un
giocatore: un campo o una colonna che non esiste, un campo calcolato o un
valore del tipo sbagliato fermano il modulo con un messaggio.

#### `apply`: una classe nella scheda

```json
{
  "id": "ranger",
  "name": { "it": "Ranger", "en": "Ranger" },
  "apply": {
    "set": { "class": { "it": "Ranger", "en": "Ranger" }, "hitDie": "d10" },
    "append": "classFeatures",
    "level": "level",
    "items": [
      { "level": 1, "name": { "it": "Nemico prescelto", "en": "Favored Enemy" },
        "text": { "it": "Hai sempre preparato Marchio del cacciatore.", "en": "You always have Hunter’s Mark prepared." } },
      { "level": 5, "name": { "it": "Attacco extra", "en": "Extra Attack" } }
    ]
  },
  "text": "…"
}
```

- `set`: campi della scheda e il loro valore, uno per tutti o uno per
  lingua. Non si possono scrivere campi calcolati né liste.
- `items`: in `append`, un campo `textarea`, aggiunge una riga per ogni
  elemento con `level` fino al valore del campo `level` della scheda
  (predefinito: `level`), nella forma `Liv. 1 · Nemico prescelto: testo`.
  Un elemento che la scheda ha già non si aggiunge di nuovo: dopo un
  passaggio di livello, ripetere **Aggiungi alla scheda** aggiunge solo i
  nuovi.
- Nel testo della voce, una tabella con una riga per livello (prima colonna
  1, 2, 3…) evidenzia la riga del livello del personaggio.

Anche `apply` si controlla al caricamento: un campo che non esiste o un
valore sbagliato fermano il modulo con un messaggio.

### Il testo delle voci

Il testo usa un Markdown ridotto, sicuro: niente HTML, niente immagini.

| Scrivi | Ottieni |
|---|---|
| `**grassetto**`, `*corsivo*` | **grassetto**, *corsivo* |
| `### Titolo`, `#### Sottotitolo` | un titolo di sezione |
| `- voce` | un elenco puntato |
| una riga vuota | un nuovo paragrafo |
| `\| a \| b \|` su più righe, la seconda `\|---\|---\|` | una tabella |
| `[[1d20+4]]` | un tiro cliccabile, mostrato come `1d20+4` |
| `[[1d20+4\|+4]]` | un tiro cliccabile, mostrato come `+4` |
| `[[@incantesimi/palla-di-fuoco\|Palla di fuoco]]` | un collegamento a un'altra voce (raccolta/voce) |
| `[[#incantesimi/ranger\|Incantesimi del ranger]]` | un collegamento all'elenco delle voci di una raccolta con un'etichetta (raccolta/etichetta) |

Il tiro va in chat con il nome della voce e l'ultimo grassetto che lo
precede (`Goblin · Scimitarra`); in una tabella, con l'intestazione della
colonna e la prima cella della riga.

### File grandi: `.json.gz`

Un file di raccolta può essere compresso con gzip: basta che il nome
finisca in `.json.gz` (es. `compendium/mostri.json.gz`). Il limite di
4 MB vale per il file compresso; decompresso può arrivare a 32 MB. Il
modulo SRD 5.2 incluso fa così: i suoi sette file pesano circa 330 KB.

### Generare un compendio da un documento

Scrivere centinaia di voci a mano è lungo. Il compendio del modulo SRD 5.2
è generato dal PDF ufficiale con lo script
[`tools/srd52-extract.py`](../tools/srd52-extract.py) (Python 3 e
PyMuPDF): può fare da esempio per scriverne uno per un altro documento.

## 12. Limiti e controlli

All'avvio il server controlla tutto il modulo e lo rifiuta, spiegando
perché nel terminale, se:

- un file non è JSON valido o contiene chiavi sconosciute;
- un campo, una formula o un tiro nomina un campo che non esiste;
- una formula non è valida o un campo calcolato dipende da se stesso;
- un tipo di campo o di colonna è sconosciuto;
- mancano `id`, `name`, `version`, `license` o `languages`;
- la versione di LightWebVTT è più vecchia di quella richiesta in `lvtt`;
- una voce del compendio ha un `id` non valido o ripetuto, non ha `name`,
  o ha `data` che la scheda non accetta.

Altri limiti:

| Cosa | Limite |
|---|---|
| File del modulo | 4 MB l'uno (32 MB decompresso, se `.json.gz`) |
| Tipi di scheda | 20 |
| Campi per scheda | 1000 |
| Righe di una lista | `maxRows`, normale 100 |
| Formula | 500 caratteri |
| Schede in una partita | 300 |
| Dati di una scheda | 64 KB |
| Schede di un giocatore (create da lui) | 10 |
| Raccolte del compendio | 30 |
| Voci di una raccolta | 5000 |
| Testo di una voce | 200 KB |
| Risultati di una ricerca | 400 |
| File `.zip` del modulo | 32 MB, 2000 file, 128 MB decompresso |

Il server controlla anche ogni valore scritto dai giocatori: un numero
fuori da `min`/`max` viene riportato nei limiti, un testo troppo lungo
viene tagliato, un valore che non è fra le `options` viene rifiutato.

## 13. Licenza dei contenuti

`license` è obbligatoria: chi installa un modulo deve sapere se può
usarlo e condividerlo. Pubblica solo contenuti che hai il diritto di
distribuire: le tue creazioni, o materiale con una licenza aperta come
l'SRD 5.2.1 (CC-BY-4.0). Se la licenza chiede un'attribuzione, scrivila
in `attribution` e metti il testo della licenza in un file `LICENSE`
nella cartella del modulo. Non usare marchi registrati nel nome del
modulo: per questo il modulo incluso si chiama "SRD 5.2".

## 14. Pubblicare nello store

Lo [store gratuito](https://froll0.github.io/LightWebVTT-modules/) elenca
i moduli della comunità: da lì chi ospita LightWebVTT li installa con un
clic, dalla scheda **Store** di **Moduli del server**. Lo store conserva
solo il link al tuo `.zip` e la sua impronta: il modulo resta tuo. Serve
un account GitHub.

![Il sito dello store](img/store-sito.png)

1. **Controlla** lo `.zip` con `./lightwebvtt -check-module mio-modulo.zip`
   (vedi [Come provarlo](#2-come-provarlo)): deve stampare `OK`.
2. **Mettilo online** a un indirizzo `https://` che non cambierà, per
   esempio come file di un rilascio (Release) di un tuo repository GitHub.
   Ogni versione ha il suo file: non sostituire uno `.zip` già pubblicato,
   perché l'impronta non corrisponderebbe più e i server lo rifiuterebbero.
3. **Compila** la pagina
   [Pubblica un modulo](https://froll0.github.io/LightWebVTT-modules/#/pubblica)
   del sito: incolla il link e premi **Leggi il file**. Se il sito che
   ospita lo `.zip` non lascia leggere il file al browser, scrivi a mano
   id, versione e impronta, presi dall'ultima riga di `-check-module`.
   Scegli il genere e premi **Prepara la richiesta su GitHub**: GitHub si
   apre con il file `modules/<id>.json` già scritto; conferma e crea la
   *pull request*.
4. **Aspetta l'approvazione.** Una verifica automatica scarica lo `.zip`,
   controlla impronta, `id`, versione e il modulo intero (come
   `-check-module`); poi un revisore della comunità controlla licenza e
   contenuti e approva. Il modulo compare sul sito e in ogni server.

Per una **nuova versione** cambia `version` nel `module.json`, metti online
il nuovo `.zip` e ripeti dal punto 3: il sito aggiunge la versione a quelle
già pubblicate. Ogni server installa la versione più recente che può usare
(vedi `lvtt` in [Il manifesto](#3-il-manifesto-modulejson)) e mostra
**Aggiorna a …** a chi ha quella vecchia.

Nome, descrizione, autori, licenza e lingue lo store li legge dal tuo
`module.json`: per cambiarli pubblica una nuova versione. Il formato del
file `modules/<id>.json` e le regole della revisione sono nel
[README dello store](https://github.com/froll0/LightWebVTT-modules#readme).
