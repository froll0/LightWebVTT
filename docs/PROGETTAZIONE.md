# LightWebVTT — Documento di progettazione

> Stato: **fase 1, mockup e progettazione**. Nessun codice applicativo è ancora stato scritto.
> Questo documento si approva insieme ai mockup in `mockup/`; lo sviluppo parte dopo.

## 1. Principi

| Principio | Cosa significa in pratica |
|---|---|
| **Leggerezza** | Client in HTML/CSS/JS puro, senza framework e senza passaggi di build. Obiettivo: < 100 KB di codice scaricato (mappe escluse), funzionante su browser di 5-6 anni fa e su PC con 4 GB di RAM. |
| **Intuitività** | Due schermate in tutto (Home e Tavolo). Interfaccia minima e flat: mappa a tutto schermo, barre e finestre flottanti che ognuno sistema dove vuole, apre e chiude. Ogni strumento ha una scorciatoia da tastiera. Nessun account. |
| **Persistenza** | Ogni modifica viene salvata sul server subito. Chiudere il browser, riavviare il server o cambiare PC non fa perdere nulla. |
| **Self-hosted** | Un solo programma da avviare, nessun database esterno da installare. I dati sono una cartella da copiare per fare backup. |
| **Documentazione** | Guida passo passo per l'installazione e per l'uso, aggiornata a ogni rilascio. |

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
- *Barra partita*: menu ☰ (invito, nome e colore, rimetti a posto l'interfaccia, esci), nome della partita e scena attiva (il master ci clicca per cambiarla per tutti), chi è connesso.
- *Barra strumenti*: gli strumenti della tabella qui sotto, più i pulsanti che aprono e chiudono le finestre.
- *Barra zoom*: −, percentuale, +, adatta allo schermo.

**Finestre** (si spostano dal titolo, si ridimensionano dall'angolo, — le riduce a una riga, × le chiude):
- *Chat e dadi* (tutti). A finestra chiusa, i nuovi messaggi diventano un numerino rosso sul pulsante della chat.
- *Scena* (solo master): elenco token con visibilità, immagine della mappa e griglia.

Posizione, orientamento, dimensione e apertura di barre e finestre sono **ricordati dal browser** di ciascuno; il menu ☰ li rimette al loro posto.

| Strumento | Tasto | Master | Giocatore |
|---|---|:-:|:-:|
| Seleziona e muovi | V | tutti i token | solo i propri |
| Misura | M | ✓ | ✓ |
| Disegna a mano libera | D | ✓ | ✓ |
| Ping | P | ✓ | ✓ |
| Cancella disegni | E | tutti | solo i propri |
| Nebbia di guerra | F | ✓ | – |
| Aggiungi token | T | ✓ | – |
| Apri/chiudi Chat | C | ✓ | ✓ |
| Apri/chiudi Scena | S | ✓ | – |

Click su un token → scheda rapida (nome, PF; per il master anche modifica, nascondi, elimina).

### 2.3 Dadi
Pulsanti rapidi d4…d100, oppure comandi in chat:
- `/r 2d6+3` tiro pubblico
- `/gr 1d20` tiro segreto (solo master)

I tiri sono calcolati **dal server**, così nessuno può falsarli.

## 3. Funzionalità

**Prima versione (MVP)**: partite, scene, mappa con griglia, token con PF, movimento sincronizzato, nebbia di guerra a rettangoli, righello, disegno, ping, chat, dadi, persistenza, link d'invito.

**Esplicitamente escluso** (per restare leggeri): schede personaggio di un sistema specifico, illuminazione dinamica/linea di vista, audio/video, plugin, account utente. LightWebVTT è agnostico rispetto al sistema di gioco.

**Possibili aggiunte future**: iniziativa/turni, note condivise, esportazione/importazione partita.

## 4. Architettura proposta

```
 Browser (HTML + CSS + JS puro, Canvas 2D)
        │  HTTP: pagine, immagini, upload mappe
        │  WebSocket: eventi in tempo reale
        ▼
 Server LightWebVTT (un solo eseguibile)
        │
        ▼
 cartella dati/
   partite/<codice>.json     stato della partita
   immagini/<hash>.webp|png  mappe e token caricati
```

- **Sincronizzazione**: il client invia azioni (`token.move`, `chat.send`, `dice.roll`, …); il server le valida (permessi master/giocatore), aggiorna lo stato, lo salva e lo inoltra agli altri. Alla connessione il client riceve lo stato completo della scena.
- **Visibilità**: il server non invia mai ai giocatori i token nascosti né i tiri segreti.
- **Salvataggio**: scrittura atomica del file JSON (file temporaneo + rinomina) dopo ogni modifica, raggruppando le modifiche ravvicinate (max 1 scrittura al secondo per partita).
- **Identità**: nessun account. Il giocatore è identificato da un token casuale salvato nel browser; il master dalla password della partita.

### Scelta del linguaggio del server — da decidere

| Opzione | Installazione per l'utente | Pro | Contro |
|---|---|---|---|
| **Go** (consigliata) | scarica un file ed eseguilo (Windows, macOS, Linux, Raspberry Pi) | eseguibile unico ~10 MB, pochi MB di RAM, nessun runtime da installare | meno contributori conoscono Go |
| Node.js senza dipendenze | installa Node, poi `node server.js` | JavaScript ovunque (client e server) | serve installare Node; WebSocket va scritto a mano o con una dipendenza |

In entrambi i casi è previsto anche un'immagine **Docker** opzionale.

## 5. Modello dati (bozza)

```jsonc
{
  "codice": "LUPO-4821",
  "nome": "La Cripta di Ossidiana",
  "passwordMaster": "<hash>",
  "scenaAttiva": "s1",
  "giocatori": [{ "id": "p1", "nome": "Arianna", "colore": "#6fbf73" }],
  "scene": [{
    "id": "s1", "nome": "Ingresso della cripta",
    "mappa": { "immagine": "a1b2c3.webp", "casella": 50, "metriPerCasella": 1.5 },
    "token": [{ "id": "t1", "nome": "Arianna", "x": 5, "y": 4, "dim": 1,
                "colore": "#6fbf73", "immagine": null, "pf": [18, 22],
                "proprietario": "p1", "nascosto": false }],
    "nebbia": [{ "x": 12, "y": 12, "l": 10, "a": 8 }],
    "disegni": [{ "id": "d1", "autore": "p2", "colore": "#6aa6e0", "punti": [[760,470], [800,430]] }]
  }],
  "chat": [{ "autore": "p1", "testo": "…", "tiro": null, "segreto": false, "ora": 1765880000 }]
}
```

## 6. Piano di lavoro

1. **Mockup e progettazione** ← siamo qui. Revisione dei mockup e decisioni aperte.
2. Server minimo: creazione/ingresso partita, WebSocket, salvataggio su file.
3. Tavolo: mappa, griglia, token, movimento sincronizzato.
4. Chat e dadi.
5. Nebbia, righello, disegno, ping.
6. Guida all'installazione e guida d'uso con immagini; rilascio 0.1.

## 7. Domande aperte

1. Linguaggio del server: Go (consigliato) o Node.js?
2. Lingua dell'interfaccia: solo italiano, o italiano + inglese fin dall'inizio?
3. Licenza open-source: MIT, GPL-3.0 o AGPL-3.0 (quest'ultima obbliga chi offre il servizio online a pubblicare le modifiche)?
4. Griglia esagonale necessaria nella prima versione, o solo quadrata?
