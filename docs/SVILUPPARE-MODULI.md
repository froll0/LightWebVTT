# Sviluppare un modulo

Questa guida spiega come creare un **modulo** per LightWebVTT: l'integrazione
di un sistema di gioco di ruolo, con le sue schede. Non serve saper
programmare: un modulo è una cartella di file JSON, senza codice.

Per il progetto generale dei moduli (store, compendio, pagina di
amministrazione) vedi [MODULI.md](MODULI.md). Questa pagina è il
riferimento di quello che funziona oggi, nella versione 0.2.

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
11. [Limiti e controlli](#11-limiti-e-controlli)
12. [Licenza dei contenuti](#12-licenza-dei-contenuti)

---

## 1. Il primo modulo in cinque minuti

Nella cartella [`esempio-modulo`](esempio-modulo) trovi un modulo completo
e piccolo, da copiare e modificare:

```
esempio-modulo/
├── module.json        chi è il modulo e che licenza ha
├── sheets/
│   └── eroe.json      la scheda "Eroe"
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
  "lvtt": ">=0.2.0",
  "authors": ["Il tuo nome"],
  "license": "CC0-1.0",
  "attribution": "",
  "languages": ["it", "en"],
  "homepage": "https://…",
  "sheets": { "eroe": "sheets/eroe.json" }
}
```

| Chiave | Obbligatoria | Significato |
|---|:-:|---|
| `id` | sì | Minuscole, cifre e trattini, fino a 40 caratteri. Identifica il modulo e non deve cambiare mai: le partite lo ricordano. |
| `name` | sì | Il nome mostrato, per lingua. |
| `description` | | Una riga di descrizione, per lingua. |
| `version` | sì | Nel formato `1.2.3` ([semver](https://semver.org/lang/it/)). |
| `lvtt` | | Le versioni di LightWebVTT con cui funziona, nella forma `>=0.2.0`. Su una versione più vecchia il modulo non viene caricato. |
| `authors` | | Elenco di nomi. |
| `license` | sì | La licenza dei contenuti, con il suo identificativo [SPDX](https://spdx.org/licenses/): `CC-BY-4.0`, `CC0-1.0`, `MIT`… |
| `attribution` | | Il testo di attribuzione, se la licenza lo richiede (le CC-BY lo richiedono). |
| `languages` | sì | Le lingue dei testi, la prima è quella di riserva. |
| `homepage` | | Dove trovare il modulo. |
| `sheets` | sì | I tipi di scheda: nome del tipo → file. Da 1 a 20. Il nome del tipo segue le regole dei nomi dei campi. |

Chiavi sconosciute sono un errore: così un errore di battitura non passa
inosservato.

## 4. Le schede

Un file di scheda descrive un **tipo di scheda** (personaggio, mostro,
veicolo…):

| Chiave | Significato |
|---|---|
| `label` | Il nome del tipo, mostrato nel menu: "Nuova scheda: Eroe". |
| `title` | Il campo che dà il nome alla scheda (di solito il nome del personaggio). |
| `players` | `true` se i giocatori possono crearne. Altrimenti solo il master. |
| `token` | Il collegamento con i token sulla mappa: vedi [Schede e token](#10-schede-e-token). |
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
"token": { "name": "name", "hp": "hp", "hpMax": "hpMax" }
```

Quando una scheda è collegata a un token (dalla finestra del token, o con
**Crea scheda** nel popup di un token), LightWebVTT tiene allineati:

- il nome del token con il campo `name`;
- i punti ferita del token con i campi `hp` e `hpMax`, nei due sensi: un
  danno scritto sul token cambia la scheda, e viceversa.

I campi `hp` e `hpMax` devono essere di tipo `number`. Tutte e tre le
chiavi sono facoltative. Se un tipo di scheda non ha `token`, le sue
schede non si collegano.

## 11. Limiti e controlli

All'avvio il server controlla tutto il modulo e lo rifiuta, spiegando
perché nel terminale, se:

- un file non è JSON valido o contiene chiavi sconosciute;
- un campo, una formula o un tiro nomina un campo che non esiste;
- una formula non è valida o un campo calcolato dipende da se stesso;
- un tipo di campo o di colonna è sconosciuto;
- mancano `id`, `name`, `version`, `license` o `languages`;
- la versione di LightWebVTT è più vecchia di quella richiesta in `lvtt`.

Altri limiti:

| Cosa | Limite |
|---|---|
| File del modulo | 4 MB l'uno |
| Tipi di scheda | 20 |
| Campi per scheda | 1000 |
| Righe di una lista | `maxRows`, normale 100 |
| Formula | 500 caratteri |
| Schede in una partita | 300 |
| Dati di una scheda | 64 KB |
| Schede di un giocatore (create da lui) | 10 |

Il server controlla anche ogni valore scritto dai giocatori: un numero
fuori da `min`/`max` viene riportato nei limiti, un testo troppo lungo
viene tagliato, un valore che non è fra le `options` viene rifiutato.

## 12. Licenza dei contenuti

`license` è obbligatoria: chi installa un modulo deve sapere se può
usarlo e condividerlo. Pubblica solo contenuti che hai il diritto di
distribuire: le tue creazioni, o materiale con una licenza aperta come
l'SRD 5.2.1 (CC-BY-4.0). Se la licenza chiede un'attribuzione, scrivila
in `attribution` e metti il testo della licenza in un file `LICENSE`
nella cartella del modulo. Non usare marchi registrati nel nome del
modulo: per questo il modulo incluso si chiama "SRD 5.2".
