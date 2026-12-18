# LightWebVTT — Documento di progettazione

> Stato: **versione 0.5 sviluppata**. Mockup approvati (cartella `mockup/`), decisioni prese (sezione 7).
> Questo documento descrive come è fatto LightWebVTT, per chi vuole capirlo o contribuire.

## 1. Principi

| Principio | Cosa significa in pratica |
|---|---|
| **Leggerezza** | Client in HTML/CSS/JS puro, senza framework e senza passaggi di build. Obiettivo: < 100 KB di codice scaricato (mappe escluse), funzionante su browser di 5-6 anni fa e su PC con 4 GB di RAM. |
| **Intuitività** | Due schermate in tutto (Home e Tavolo). Interfaccia minima e flat: mappa a tutto schermo, barre e finestre flottanti che ognuno sistema dove vuole, apre e chiude. Ogni strumento ha una scorciatoia da tastiera. Nessun account. |
| **Persistenza** | Ogni modifica viene salvata sul server subito. Chiudere il browser, riavviare il server o cambiare PC non fa perdere nulla. |
| **Self-hosted** | Un solo programma da avviare, nessun database esterno da installare. I dati sono una cartella da copiare per fare backup. |
| **Documentazione** | Guida passo passo per l'installazione e per l'uso, aggiornata a ogni rilascio. |
| **Niente emoji** | Né nell'interfaccia né nella documentazione: icone SVG disegnate a linee, oppure testo. |

## 2. Schermate (vedi mockup)

Aprire `mockup/index.html` nel browser. Il pulsante **Note** nella barra dei mockup mostra le note di progettazione numerate.

### 2.1 Home (`mockup/home.html`)
- **Entra in una partita**: codice partita + nome. Il link d'invito precompila il codice.
- **Crea una partita**: nome + password del master (serve solo a riprendere il ruolo di master da un altro dispositivo).
- **Partite recenti**: ricordate dal browser; un click per rientrare.

### 2.2 Tavolo (`mockup/tavolo.html?ruolo=master` e `?ruolo=giocatore`)
Una sola schermata per master e giocatori; il giocatore vede meno comandi.
**La mappa occupa tutto lo schermo** e tutta l'interfaccia galleggia sopra di lei, in stile flat (superfici a tinta unita, senza bordi, ombre o sfumature).

**Barre** (si trascinano dai puntini ⋮, doppio click sui puntini per girarle in verticale/orizzontale):
- *Barra partita*: menu (invito, nome e colore, rimetti a posto l'interfaccia, esci), nome della partita e scena attiva (il master ci clicca per cambiarla per tutti), chi è connesso.
- *Barra strumenti*: gli strumenti della tabella qui sotto, più i pulsanti che aprono e chiudono le finestre.
- *Barra zoom*: −, percentuale, +, adatta allo schermo.

**Finestre** (si spostano dal titolo, si ridimensionano dall'angolo, — le riduce a una riga, × le chiude):
- *Chat e dadi* (tutti). A finestra chiusa, i nuovi messaggi diventano un numerino rosso sul pulsante della chat.
- *Scena* (solo master): elenco token con visibilità, immagine della mappa e griglia.

Posizione, orientamento, dimensione e apertura di barre e finestre sono **ricordati dal browser** di ciascuno; il menu li rimette al loro posto.

| Strumento | Tasto | Master | Giocatore |
|---|---|:-:|:-:|
| Seleziona e muovi | V | tutti i token | solo i propri |
| Misura | M | sì | sì |
| Disegna a mano libera | D | sì | sì |
| Ping | P | sì | sì |
| Cancella disegni | E | tutti | solo i propri |
| Nebbia di guerra | F | sì | – |
| Aggiungi token | T | sì | – |
| Apri/chiudi Chat | C | sì | sì |
| Apri/chiudi Scena | S | sì | – |

Click su un token → scheda rapida (nome, PF; per il master anche modifica, nascondi, elimina).

### 2.3 Dadi
Pulsanti rapidi d4…d100, oppure comandi in chat:
- `/r 2d6+3` tiro pubblico
- `/gr 1d20` tiro segreto (solo master)

I tiri sono calcolati **dal server**, così nessuno può falsarli.

## 3. Funzionalità

**Prima versione (MVP)**: partite, scene, mappa con griglia, token con PF, movimento sincronizzato, nebbia di guerra a rettangoli, righello, disegno, ping, chat, dadi, persistenza, link d'invito.

**Moduli** (dalla 0.2): le schede di un sistema di gioco arrivano da un modulo, una cartella di file JSON senza codice; il tavolo resta agnostico. Dalla 0.3 un modulo può avere un **compendio** (mostri, incantesimi, oggetti, regole) da cercare, leggere, mettere sulla mappa o aggiungere alle schede. Vedi [MODULI.md](MODULI.md) e [SVILUPPARE-MODULI.md](SVILUPPARE-MODULI.md).

**Esplicitamente escluso** (per restare leggeri): illuminazione dinamica/linea di vista, audio/video, codice nei moduli, account utente.

**Dalla 0.5**: combattimento e iniziativa, condizioni sui token, selezione multipla, annulla e ripeti, barra delle azioni e carta d'attacco, righello condiviso, esportazione e importazione di una partita (sezioni 9 e 10).

**Possibili aggiunte future**: note condivise, griglia esagonale.

## 4. Architettura

```
 Browser (HTML + CSS + JavaScript puri, mappa in SVG)
        │  GET  pagine, script, immagini
        │  POST /api/games/{codice}/act      azioni (muovi token, chat, nebbia, …)
        │  GET  /api/games/{codice}/events   aggiornamenti in tempo reale (Server-Sent Events)
        ▼
 Server LightWebVTT (Go, solo libreria standard, un eseguibile con l'interfaccia incorporata)
        │
        ▼
 cartella dati/
   games/<CODICE>.json    stato completo di una partita
   img/<sha256>.<ext>     mappe e immagini dei token
```

### File del progetto

| File | Contenuto |
|---|---|
| `main.go` | Avvio, opzioni, spegnimento ordinato. |
| `server.go` | Indirizzi HTTP, autenticazione, upload delle immagini, flusso di eventi. |
| `game.go` | Modello dei dati, azioni con i controlli dei permessi, vista filtrata per ogni giocatore. |
| `fight.go` | Combattimento: ordine di iniziativa, turni e round, durata delle condizioni, attacchi. |
| `transfer.go` | Esportare una partita in `.zip` e importarla in una partita nuova. |
| `store.go` | Partite in memoria, salvataggio su disco, invio degli aggiornamenti ai client. |
| `dice.go` | Interprete e lancio dei dadi. |
| `module.go` | Caricamento e controllo dei moduli: manifesto, schede, formule, tiri, valori. |
| `admin.go` | Pagina "Moduli del server": installazione da `.zip` con i controlli, aggiornamento e rimozione a server acceso. |
| `catalog.go` | Store dei moduli: lettura di `index.json`, scelta della versione compatibile, download con verifica sha256. |
| `compendium.go` | Compendio dei moduli: caricamento e controllo delle raccolte, indice, ricerca. |
| `modules/srd52/` | Il modulo SRD 5.2, incluso nell'eseguibile (il compendio in `compendium/*.json.gz`). |
| `tools/srd52-extract.py` | Genera il compendio SRD 5.2 dal PDF ufficiale (Python 3 e PyMuPDF; serve solo a chi lo rigenera). |
| `web/` | Interfaccia: `index.html` (Home), `table.html` (Tavolo), `admin.html` (Moduli del server), `css/app.css` (Home e pagine semplici), `css/table.css` (Tavolo), `js/`. |
| `web/js/i18n.js` | Tutti i testi in italiano e inglese. |
| `web/js/ui.js` | Barre spostabili, pannello a linguette, menu, finestre di dialogo, avvisi. |
| `web/js/table.js` | Il Tavolo: mappa, token, strumenti, combattimento, chat e dadi, annulla e ripeti. |
| `web/js/sheet.js` | Schede (nel pannello o staccate): disegno dei blocchi, formule, tiri. |
| `web/js/comp.js` | Pagina del compendio: ricerca, testo delle voci, tiri, mostri sulla mappa, voci nelle schede. |
| `web/js/admin.js` | Pagina Moduli del server. |
| `lvtt_test.go`, `module_test.go`, `admin_test.go`, `test/e2e*.js` | Test del server e test nel browser. |

### Scelte

- **Tempo reale con Server-Sent Events invece di WebSocket**: i SSE sono HTTP normale, funzionano in ogni browser, attraversano proxy e firewall senza configurazioni speciali e si riconnettono da soli. Le azioni viaggiano come normali richieste POST. Così il server resta senza dipendenze esterne.
- **Stato completo a ogni modifica**: dopo ogni azione il server rimanda a ogni giocatore la sua vista della scena attiva (pochi KB). È semplice e impossibile da desincronizzare; la chat invece viaggia un messaggio alla volta.
- **Visibilità decisa dal server**: ai giocatori non arrivano mai i token nascosti, i token di altri interamente coperti dalla nebbia, i tiri segreti, l'elenco delle scene, le password e i segreti degli altri.
- **Salvataggio**: ogni secondo il server scrive le partite modificate, in modo atomico (file temporaneo + rinomina). Allo spegnimento salva subito.
- **Identità**: nessun account. Chi entra riceve un identificativo e un segreto casuale, conservati nel browser. Il master ha in più la password della partita, salvata come hash PBKDF2-SHA512. Un giocatore che cambia browser rientra con lo stesso nome, se il vecchio non è connesso.
- **Coordinate in caselle**: token, nebbia e disegni sono espressi in caselle, quindi cambiare la risoluzione dell'immagine della mappa non sposta nulla.
- **Immagini**: il nome del file è l'hash del contenuto, quindi la stessa immagine occupa spazio una volta sola e può essere tenuta in cache dal browser per sempre. Il server accetta solo PNG, JPEG, WebP e GIF, riconosciuti dal contenuto.

### Peso

| | |
|---|---|
| Eseguibile del server | ~7 MB, nessuna dipendenza (di cui ~330 KB il compendio SRD 5.2, compresso) |
| Codice scaricato dal browser | ~66 KB compressi (232 KB non compressi) per il Tavolo, nessuna libreria |
| Schede del modulo SRD 5.2 | ~6 KB compressi, solo nelle partite che lo usano |
| Compendio | solo quello che si cerca o si apre: una ricerca pesa poche centinaia di byte, una voce 1-2 KB |
| Memoria del server | circa 20 MB (con il compendio SRD 5.2) più le partite aperte |

## 5. Modello dati

Un file per partita, `dati/games/<CODICE>.json` (campi principali):

```jsonc
{
  "code": "BAKO-4821",
  "name": "La Cripta di Ossidiana",
  "passHash": "…", "passSalt": "…",
  "activeScene": "s2",
  "players": [{ "id": "p1", "name": "Master", "color": "#f0b429", "gm": true, "secret": "…" }],
  "scenes": [{
    "id": "s2", "name": "Scena 1",
    "map": { "image": "<sha256>.png", "imgW": 1500, "imgH": 1000, "cell": 50, "offX": 0, "offY": 0,
             "cols": 30, "rows": 20, "scale": 1.5, "unit": "m" },
    "tokens": [{ "id": "t5", "name": "Arianna", "color": "#5cb85c", "image": "", "x": 4, "y": 4, "size": 1,
                 "hp": 18, "hpMax": 22, "owner": "p3", "hidden": false }],
    "fog": { "on": true, "cells": "1111…0000…" },
    "drawings": [{ "id": "d9", "author": "p4", "color": "#5b9bd5", "width": 0.08, "points": [[13, 9], [13.25, 9.24]] }]
  }],
  "chat": [{ "id": "m7", "time": 1765880000, "authorId": "p3", "author": "Arianna", "color": "#5cb85c",
             "roll": { "expr": "1d20+4", "label": "Percezione", "total": 17, "parts": [] }, "secret": false }],
  "system": "srd52",
  "sheets": [{ "id": "c11", "kind": "character", "name": "Arianna", "owner": "p3", "access": "private",
               "values": { "name": "Arianna", "dex": 17, "level": 3, "stealthProf": 2 } }],
  "nextId": 12
}
```

`fog.cells` è una stringa di `0` e `1` lunga `cols × rows` (`1` = coperto). La chat conserva gli ultimi 300 messaggi.

`system` è l'id del modulo scelto alla creazione (vuoto: nessuno). Una scheda conserva solo i valori scritti, non quelli calcolati. Un token collegato a una scheda ha `"sheet": "c11"`. Se il modulo manca, la partita si apre senza schede e i dati restano nel file.

## 6. Azioni

Ogni azione è un `POST /api/games/{codice}/act` con le intestazioni `X-Player` e `X-Secret` e un corpo JSON `{"type": …}`.

| Tipo | Chi | Campi |
|---|---|---|
| `chat` | tutti | `text` (anche `/r …`, `/gr …`) |
| `ping` | tutti | `px`, `py` (in caselle) |
| `player.update` | sé stessi | `name`, `color` |
| `player.kick` | master | `id` |
| `game.rename` | master | `name` |
| `scene.add` / `scene.switch` / `scene.rename` / `scene.delete` | master | `id`, `name` |
| `scene.map` | master | `map` (vedi modello dati) |
| `token.add` | master | `name`, `color`, `image`, `x`, `y`, `size`, `hp`, `hpMax`, `owner`, `hidden`, `sheet` |
| `token.update` | master; il proprietario solo `x`, `y`, `hp` | `id` più i campi da cambiare |
| `token.delete` | master | `id` |
| `fog.toggle` / `fog.all` / `fog.rect` | master | `on`; `cover`; `x`, `y`, `w`, `h`, `cover` |
| `draw.add` | tutti | `points`, `width` |
| `draw.delete` | autore o master | `id` |
| `draw.clear` | tutti (il master cancella tutto, gli altri i propri) | |
| `sheet.add` | master; i giocatori per i tipi con `players: true` (al massimo 10 schede a testa) | `kind`, `name`, `owner`, `token` |
| `sheet.update` | chi può modificarla | `id`, `values` (campo → valore; `null` torna al predefinito) |
| `sheet.set` | master | `id`, `owner`, `access` (`private`, `read`, `edit`) |
| `sheet.delete` | proprietario o master | `id` |
| `comp.place` | master | `c` (raccolta), `entry` (voce), `x`, `y`, `hidden`: crea un token con la scheda della voce collegata |

Eventi inviati su `/events`: `module` (il modulo della partita è stato installato, aggiornato o rimosso: il client si ricarica), `state` (vista della scena, con l'indice delle schede visibili), `chat-history`, `chat`, `ping`, `kicked`, `sheets` (tutte le schede visibili, all'ingresso), `sheet` (una scheda cambiata), `sheet-gone` (una scheda eliminata o non più visibile).

I moduli si leggono con `GET /api/modules` (elenco) e `GET /api/modules/{id}` (schede, testi ed elenco delle raccolte del compendio, con ETag). La pagina Moduli del server usa `GET /api/admin/modules` (elenco, con il numero di partite), `POST /api/admin/unlock` (controlla la password), `POST /api/admin/modules` (corpo: lo `.zip`) e `DELETE /api/admin/modules/{id}`; per lo store `GET /api/admin/store` (`?fresh=1` rilegge l'indice) e `POST /api/admin/store/install` (`{"id": …}`). Le richieste che cambiano qualcosa vogliono l'intestazione `X-Create-Password` (vuota se il server non ha password). Il compendio con `GET /api/modules/{id}/search?q=&c=&tag=` (nomi e riassunti, al massimo 400) e `GET /api/modules/{id}/entries/{raccolta}/{voce}` (una voce).

## 7. Decisioni prese

1. **Server in Go**: un solo eseguibile per Windows, macOS, Linux e Raspberry Pi.
2. **Interfaccia in italiano e inglese**, con i testi separati dal codice (`web/js/i18n.js`).
3. **Licenza AGPL-3.0 o successiva.**
4. **Solo griglia quadrata** nella prima versione; l'esagonale potrà arrivare dopo.

## 8. Piano di lavoro

1. ~~Mockup e progettazione.~~
2. ~~Server: partite, tempo reale, salvataggio.~~
3. ~~Tavolo: mappa, griglia, token, movimento sincronizzato.~~
4. ~~Chat e dadi.~~
5. ~~Nebbia, righello, disegno, ping.~~
6. ~~Guide di installazione e d'uso.~~
7. ~~Prima versione pubblicata (0.1.0).~~
8. **Moduli** (sistemi di gioco), vedi [MODULI.md](MODULI.md):
   - ~~v0.2 motore dei moduli e schede, modulo SRD 5.2 con le schede di personaggio e mostro;~~
   - ~~v0.3 compendio e contenuti dell'SRD 5.2 (classi escluse, in inglese);~~
   - ~~v0.4 moduli del server (pagina `/admin`, installazione da `.zip` e dallo store), store gratuito, classi e traduzione italiana dell'SRD 5.2.~~
9. ~~**v0.5 Il tavolo**: le funzioni base del gioco al tavolo e il nuovo aspetto, vedi le sezioni 9 e 10.~~

**Idee per dopo**: note e documenti condivisi, griglia esagonale, anteprima di una scena per il master prima di mostrarla, nebbia a pennello.

## 9. v0.5 · Il tavolo

Mockup: `mockup/combattimento.html?ruolo=master` e `?ruolo=giocatore`; l'importazione è in `mockup/home.html`. Le note numerate del mockup (pulsante **Note**) descrivono ogni parte.

1. **Combattimento e iniziativa.** Una finestra Combattimento (tasto `I`) con l'ordine di iniziativa, uguale per tutti e in tempo reale. Si entra dal riquadro di un token o da una selezione («Al combattimento»). L'iniziativa si scrive o si tira; con una scheda collegata il tiro usa il bonus di iniziativa della scheda (il modulo dichiara quale campo è). Il master ha Tira iniziativa (per i suoi token senza valore), turno precedente e successivo (tasto `N`) e Fine; il giocatore di turno ha Fine turno e riceve l'avviso «Tocca a te». Chi è di turno ha un anello giallo sulla mappa; la chat scrive round e turno. I token nascosti restano invisibili ai giocatori anche qui («turno del master»); i giocatori vedono i PF dei soli personaggi.
2. **Condizioni sui token.** Dal riquadro del token. L'elenco arriva dal modulo (SRD 5.2: le 15 condizioni e Concentrazione, ognuna con una sigla e la voce del compendio); senza modulo, segni colorati con un'etichetta libera. Sul token fino a tre sigle più «+N». Durata facoltativa in round, che scende a ogni round con avviso in chat. Il giocatore le mette sui propri token, il master su tutti.
3. **Selezione multipla.** Shift+click aggiunge o toglie, Shift+trascina disegna un riquadro, Esc annulla. I selezionati si muovono insieme; una barra in alto agisce su tutti: Al combattimento, Condizione e, per il master, Nascondi ed Elimina.
4. **Annulla e ripeti.** Ctrl+Z e Ctrl+Shift+Z, e due pulsanti nella barra della partita per chi è su tablet. Ognuno annulla le proprie ultime 30 azioni della sessione (movimenti, condizioni, nebbia, combattimento, token eliminati); le azioni distruttive mostrano un avviso con «Annulla».
5. **Esportare e importare una partita.** Il master esporta dal menu un `.zip` (scene, mappe, token, nebbia, schede, disegni e, a scelta, la chat; mai le password). Dalla home «importa da un file .zip» crea una nuova partita con una nuova password del master; se il sistema di gioco non è installato lo dice prima.
6. **Piccole aggiunte.** Il righello si vede da tutti mentre qualcuno misura, nel suo colore e con il suo nome; nel menu del master «Nebbia: copri tutto» e «scopri tutto».

Restano escluse, come deciso all'inizio: linea di vista, audio e video, account.

## 10. v0.5 · Nuovo aspetto e usabilità

Mockup: `mockup/nuovo.html?ruolo=master` e `?ruolo=giocatore` (contiene anche le funzioni della sezione 9). La barra del mockup apre direttamente scheda, compendio e riquadro del token; **Note** mostra le note numerate.

**Problemi dell'interfaccia di oggi** (dalle schermate dell'app): le finestre si sovrappongono e si coprono a vicenda; le schede sembrano moduli, con ogni valore in un riquadro grigio e la stessa importanza per tutto; alcuni campi si troncano; le icone degli strumenti non hanno nome; le maniglie per spostare le barre sono sempre visibili e affollano lo schermo.

**Vincoli dai principi** (sezione 1), verificati sul mockup: piatto (niente rilievi, texture o sfumature decorative: colori pieni, angoli arrotondati, un solo bordo scuro sottile per staccare le barre dalla mappa); leggero (nessun carattere da scaricare, nessuna immagine: solo CSS e SVG scritti nella pagina; il foglio di stile del mockup pesa 29 kB, 7 kB compresso); barre e finestre spostabili da chi le usa; CSS che funziona sui browser di 5-6 anni fa.

**Idea**: due materiali. Gli strumenti sono *inchiostro notturno*, che non disturba la mappa; i documenti (schede e voci del compendio) sono *carta* chiara, da leggere come una scheda stampata. Tutto ciò che si tira ha lo stesso aspetto: blu, sottolineato a puntini.

**Segno distintivo: i dadi.** Ogni risultato in chat sta nella sagoma piena del suo dado (esagono del d20, rombo del d8, aquilone del d10, pentagono del d12, triangolo del d4, quadrato del d6). Un 20 naturale riempie il dado di color lanterna, un 1 naturale di brace, e la riga del tiro ha un filo dello stesso colore. Il dado del vassoio gira quando lo si aggiunge; il risultato nuovo entra in chat con un piccolo scatto (niente animazioni se il sistema chiede movimento ridotto).

**Colori**: notte `#141822` (fuori dalla mappa), fondo `#1f2431` (strumenti e pannello) con due toni più chiari per campi e bordi, gesso `#f1ece1` (testo), lanterna `#f4b544` (solo per «adesso»: turno, strumento attivo, azione principale, 20 naturale), brace `#e2604f` (danni, 1 naturale, eliminare), muschio `#5cb867` (punti ferita), cielo `#8cc2f2` (bonus da tirare sul fondo scuro), carta `#eceef0` con china `#1d2230` e blu `#245a99` per i valori da tirare.

**Carattere**: quelli già presenti nel sistema, 0 byte da scaricare. Per gli strumenti il carattere dell'interfaccia del sistema (`system-ui`: Segoe UI su Windows, San Francisco su Mac e iPhone, Roboto su Android, Cantarell o Ubuntu su Linux); per i titoli delle schede e il testo del compendio un carattere con grazie del sistema (Charter, Iowan, Cambria, Georgia, Noto Serif o DejaVu Serif), così i documenti si leggono come carta stampata. Cifre a larghezza fissa ovunque, così i numeri in colonna restano allineati. Maiuscoletto solo per le piccole etichette dei gruppi (FOR, DES, AZIONI).

**Disposizione**:

```
+-[Partita / scena]---[ Round 2 (C)(G1)(A)(B)(G2) Avanti ]---[annulla ripeti | persone]-+-[Chat|Combatt.|Schede|Compendio|Scena]-+
|[strumenti]                                                                             |                                          |
|                                    mappa                                              |   una pagina alla volta                  |
|                                                                                       |   (le schede e il compendio su carta)    |
|[zoom]                       [opzioni dello strumento]                                 |   vassoio dei dadi + messaggio           |
+---------------------------------------------------------------------------------------+------------------------------------------+
```

1. **Un pannello con linguette** (Chat, Combattimento, Schede, Compendio, Scena per il master) al posto di tante finestre che si coprono. Di solito è attaccato a destra; si chiude con la linguetta sul bordo e la mappa si allarga. Il pulsante in cima alle linguette lo **stacca**: diventa una finestra che si sposta dalla maniglia in alto e si ridimensiona dall'angolo; lo stesso pulsante lo riattacca. Una scheda si può anche staccare da sola, per averla accanto alla chat.
2. **Posti predefiniti, barre spostabili**: partita in alto a sinistra, strumenti a sinistra, nastro dei turni in alto al centro, annulla e persone in alto a destra, zoom in basso a sinistra, opzioni dello strumento o barra delle azioni in basso al centro. Ogni barra ha una maniglia che compare solo al passaggio del mouse: la si trascina dove si vuole e il posto resta salvato nel browser. Doppio click sulla maniglia: quella barra torna al suo posto; nel menu della partita «Rimetti a posto le barre» le rimette tutte. Sul telefono le barre stanno ferme.
3. **Strumenti con il nome** al passaggio del mouse e pulsanti da 40 px (anche per il tablet). Le opzioni dello strumento attivo (colori e spessore del disegno, nebbia a rettangolo o pennello, forme del righello) stanno in basso al centro; con più token selezionati quella barra diventa la barra della selezione.
4. **Token più leggibili**: gettoni piatti con un bordo scuro che li stacca da qualsiasi mappa; i punti ferita sono un anello attorno al token (verde, giallo, rosso); chi è di turno ha un doppio anello color lanterna; il nome compare per chi è di turno o selezionato; le condizioni sono due lettere in un cerchietto.
5. **Vassoio dei dadi** con la forma di ogni dado, vantaggio e svantaggio, più dadi in un tiro; i tiri in chat mostrano chi, cosa, il dettaglio e il totale dentro la sagoma del dado.
6. **Schede su carta**: nome e punti ferita in grande, i valori principali in riga senza riquadri, i campi sembrano testo e si modificano con un click, PF con − e +.
7. **Barra delle azioni** in basso: le azioni del proprio personaggio prese dalla scheda (attacchi, incantesimi, prove), a un click, senza aprire la scheda. Per il master mostra le azioni del mostro di turno o del token selezionato. Il modulo dichiara quali righe della scheda diventano azioni.
8. **Attacco in una sola carta**: colpire e danni tirati insieme (il critico raddoppia i dadi dei danni). Il master preme «Applica danni» o «Metà», sceglie il token e i punti ferita scendono da soli, con «Annulla». Niente confronto automatico con la CA: decide il master, come al tavolo.
9. **Telefono**: la mappa a tutto schermo, le linguette in basso, il nastro dei turni e la barra delle azioni sopra; una linguetta apre la sua pagina a tutto schermo, toccarla di nuovo torna alla mappa. Al giocatore bastano mappa, turni, azioni, chat e scheda.
10. **Scena vuota**: invece di una griglia muta, il master vede cosa fare (scegliere un'immagine o una griglia vuota) e il codice d'invito da mandare; il giocatore legge che il master sta preparando la scena.

**Da decidere**: se il pannello staccato debba ricordare anche la sua grandezza (oggi solo la posizione); se offrire un tema chiaro per chi gioca di giorno con molta luce (stessi nomi di colore, valori diversi: costa solo qualche riga di CSS).
