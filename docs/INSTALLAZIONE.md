# Installare LightWebVTT

LightWebVTT è un solo programma. Chi lo avvia (di solito il master) fa da **server**; tutti gli altri, master compreso, giocano dal **browser**. Non servono database, account o altri programmi.

**Indice**

1. [Requisiti](#1-requisiti)
2. [Scaricare LightWebVTT](#2-scaricare-lightwebvtt)
3. [Avviarlo](#3-avviarlo)
4. [Far entrare i giocatori](#4-far-entrare-i-giocatori)
5. [Opzioni](#5-opzioni)
6. [Docker](#6-docker)
7. [Avvio automatico su Linux](#7-avvio-automatico-su-linux-systemd)
8. [Backup e aggiornamenti](#8-backup-e-aggiornamenti)
9. [Compilare dal codice sorgente](#9-compilare-dal-codice-sorgente)
10. [Problemi comuni](#10-problemi-comuni)

---

## 1. Requisiti

- **Server**: qualsiasi PC con Windows 10 o successivo, macOS 11 o successivo, oppure Linux (anche Raspberry Pi 3 o successivo). Bastano circa 20 MB di memoria; lo spazio su disco dipende dalle mappe che carichi.
- **Giocatori**: un browser recente: Firefox, Chrome, Edge o Safari, su PC o tablet.

## 2. Scaricare LightWebVTT

Vai alla pagina delle **[versioni pubblicate](https://github.com/froll0/LightWebVTT/releases)** e scarica il file adatto al tuo sistema:

| Sistema | File da scaricare |
|---|---|
| Windows | `lightwebvtt-…-windows-amd64.zip` |
| macOS con chip Apple (M1, M2, …) | `lightwebvtt-…-darwin-arm64.tar.gz` |
| macOS con processore Intel | `lightwebvtt-…-darwin-amd64.tar.gz` |
| Linux su PC | `lightwebvtt-…-linux-amd64.tar.gz` |
| Raspberry Pi con sistema a 64 bit | `lightwebvtt-…-linux-arm64.tar.gz` |
| Raspberry Pi con sistema a 32 bit | `lightwebvtt-…-linux-armv7.tar.gz` |

Estrai l'archivio in una cartella a tua scelta, per esempio `Documenti/LightWebVTT`. Dentro trovi il programma (`lightwebvtt` o `lightwebvtt.exe`), la licenza e il README.

> Se non c'è ancora una versione pubblicata, puoi [compilarlo dal codice sorgente](#9-compilare-dal-codice-sorgente): servono due comandi.

## 3. Avviarlo

### Windows

1. Fai doppio click su `lightwebvtt.exe`.
2. Se compare "Windows ha protetto il PC", clicca **Ulteriori informazioni** e poi **Esegui comunque**. L'avviso compare perché il programma non è firmato digitalmente.
3. Se Windows chiede di consentire l'accesso alla rete, scegli **Reti private** e conferma: serve perché gli amici possano collegarsi.
4. Si apre una finestra nera con la scritta `LightWebVTT … pronto: apri http://localhost:8080 nel browser`. **Lasciala aperta**: chiuderla spegne il server.

### macOS

1. Apri il **Terminale** (lo trovi in Applicazioni → Utility).
2. Scrivi `cd ` (con lo spazio), trascina nel Terminale la cartella di LightWebVTT e premi Invio.
3. La prima volta, togli il blocco di sicurezza di macOS per i programmi scaricati da Internet:

   ```bash
   xattr -d com.apple.quarantine lightwebvtt
   ```

4. Avvia il programma:

   ```bash
   ./lightwebvtt
   ```

5. Lascia aperto il Terminale finché giochi.

### Linux e Raspberry Pi

Apri un terminale nella cartella di LightWebVTT e avvia il programma:

```bash
./lightwebvtt
```

Per farlo partire da solo all'accensione vedi la [sezione 7](#7-avvio-automatico-su-linux-systemd).

### Prima prova

Apri il browser su **http://localhost:8080**: vedi la schermata iniziale di LightWebVTT. Crea una partita e sei al tavolo. Da qui prosegui con la [guida d'uso](GUIDA.md).

Partite e immagini vengono salvate nella cartella `data`, accanto al programma.

Per spegnere il server premi `Ctrl+C` nella finestra (o chiudila): le ultime modifiche vengono salvate prima di uscire.

## 4. Far entrare i giocatori

Al tavolo, il master apre il **menu → Copia link d'invito** e lo manda ai giocatori. Il link funziona solo se i giocatori riescono a raggiungere il PC del server. Ci sono tre casi.

### Tutti nella stessa casa (stessa rete Wi-Fi)

1. Trova l'indirizzo del PC che fa da server:
   - **Windows**: apri il Prompt dei comandi, scrivi `ipconfig` e cerca "Indirizzo IPv4" (per esempio `192.168.1.20`).
   - **macOS**: Impostazioni di Sistema → Rete → Wi-Fi → Dettagli; oppure nel Terminale `ipconfig getifaddr en0`.
   - **Linux**: `hostname -I`.
2. Apri LightWebVTT dal browser usando quell'indirizzo, per esempio **http://192.168.1.20:8080**, ed entra nella partita.
3. Ora il link d'invito contiene l'indirizzo giusto: mandalo ai giocatori.

> Senza HTTPS alcuni browser non permettono di copiare negli appunti: in quel caso LightWebVTT mostra il link in una finestrella da cui copiarlo a mano.

### Giocatori a distanza (via Internet)

Scegli una di queste strade, dalla più semplice alla più completa.

- **Rete privata virtuale** (consigliata per un gruppo di amici): installa sul server e sui PC dei giocatori un servizio come [Tailscale](https://tailscale.com) o [ZeroTier](https://www.zerotier.com). I PC si vedono come se fossero nella stessa casa: usa l'indirizzo che il servizio assegna al server, per esempio `http://100.101.102.103:8080`.
- **Apertura della porta sul router**: nelle impostazioni del router inoltra la porta TCP `8080` verso il PC del server, poi dai ai giocatori il tuo indirizzo IP pubblico (lo trovi cercando "qual è il mio IP"). È semplice, ma il traffico non è cifrato: in questo caso imposta anche una [password del server](#5-opzioni).
- **Un piccolo server in affitto (VPS) con un dominio e HTTPS**: è la soluzione più comoda e sicura per gruppi stabili. Vedi sotto.

### HTTPS con un proxy inverso

Su un server con un dominio (per esempio `vtt.esempio.it`), metti davanti a LightWebVTT un proxy che gestisce i certificati HTTPS.

**Caddy** (ottiene da solo i certificati). File `Caddyfile`:

```
vtt.esempio.it {
	reverse_proxy localhost:8080 {
		flush_interval -1
	}
}
```

**nginx**: LightWebVTT invia gli aggiornamenti in tempo reale su una connessione che resta aperta, quindi va disattivato il buffering:

```
location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_buffering off;
    proxy_read_timeout 1h;
}
```

In questo caso avvia LightWebVTT in ascolto solo sul server stesso: `./lightwebvtt -addr 127.0.0.1:8080`.

## 5. Opzioni

Ogni opzione si può dare come parametro o come variabile d'ambiente.

| Parametro | Variabile d'ambiente | Predefinito | A cosa serve |
|---|---|---|---|
| `-addr` | `LVTT_ADDR` | `:8080` | Indirizzo e porta. `:9000` per usare la porta 9000; `127.0.0.1:8080` per accettare solo connessioni dallo stesso PC. |
| `-data` | `LVTT_DATA` | `data` | Cartella in cui salvare partite, immagini e moduli. |
| `-create-password` | `LVTT_CREATE_PASSWORD` | vuota | Se impostata, solo chi la conosce può **creare** nuove partite e **installare o rimuovere moduli**. Utile su un server raggiungibile da Internet. |
| `-max-upload-mb` | `LVTT_MAX_UPLOAD_MB` | `25` | Dimensione massima di un'immagine caricata, in MB. |
| `-store-url` | `LVTT_STORE_URL` | lo store ufficiale | Indirizzo dell'indice (`index.json`) dello store dei moduli. `off` per non usare nessuno store: i moduli si installano solo da `.zip`. |
| `-version` | | | Mostra la versione ed esce. |
| `-check-module` | | | Controlla un modulo (cartella o file `.zip`), stampa l'esito e l'impronta sha256, ed esce. Per chi crea moduli. |

Esempio:

```bash
./lightwebvtt -addr :9000 -data /srv/lightwebvtt -create-password unaparolasegreta
```

Su Windows, per dare delle opzioni crea nella stessa cartella un file `avvia.bat` con dentro, per esempio, `lightwebvtt.exe -addr :9000`, e avvia quello.

### Installare un modulo

Un **modulo** aggiunge le schede e il compendio di un sistema di gioco. LightWebVTT include già il modulo **SRD 5.2** (la quinta edizione 2024 del gioco di ruolo più diffuso). Gli altri arrivano come file `.zip` e si installano dal browser, senza spegnere il server:

1. nella Home, in fondo, clicca **Moduli del server** (oppure apri `http://indirizzo-del-server/admin`);
2. se il server ha una [password per creare partite](#5-opzioni), scrivila e clicca **Sblocca**;
3. nella scheda **Store gratuito** scegli un modulo e clicca **Installa**; oppure, se hai il file `.zip` del modulo, nella scheda **Moduli installati** trascinalo nel riquadro tratteggiato (o clicca **scegli il file**).

![La pagina Moduli del server](img/moduli.png)

Il modulo compare nell'elenco e si può scegliere subito in **Sistema di gioco** quando si crea una partita. Se qualcosa non va (un file non ammesso, una formula sbagliata), la pagina spiega cosa e non cambia nulla.

- **Lo store** è l'elenco gratuito dei moduli scritti dalla comunità, che puoi sfogliare anche sul [sito dello store](https://froll0.github.io/LightWebVTT-modules/): lì scrivi l'indirizzo del tuo server e premi **Apri e installa** per arrivare alla scheda Store su quel modulo. Il server lo scarica solo quando apri la scheda, e controlla ogni file scaricato con la sua impronta (sha256): se non corrisponde, non installa nulla. Un modulo che richiede una versione più nuova di LightWebVTT è segnato **Richiede LightWebVTT …**: aggiorna prima il programma. Lo store serve al server un collegamento a Internet; senza, si usano gli `.zip`.
- **Aggiornare**: nello store, **Aggiorna a …** compare quando c'è una versione nuova; oppure carica allo stesso modo lo `.zip` della versione nuova. Le partite aperte con quel modulo si ricaricano da sole; le schede conservano i valori.
- **Rimuovere**: **Rimuovi** accanto al modulo. Le partite che lo usavano restano salvate e si aprono senza schede; se reinstalli il modulo tornano complete. Il modulo SRD 5.2 è incluso nel programma e non si rimuove.
- Chiunque può aprire la pagina e vedere quali moduli ci sono; installare e rimuovere chiede la password per creare partite, se il server ne ha una. Senza quella password, come chiunque può creare partite, chiunque può gestire i moduli.

![Il sito dello store, con la pagina di un modulo e il pulsante Apri e installa](img/store-modulo.png)

Senza browser, il modo manuale: spegni il server, copia la cartella del modulo dentro `data/modules/` (per esempio `data/modules/mio-sistema/module.json`) e riaccendi. Nel terminale compare `modulo mio-sistema 1.0.0 (…)`, oppure il motivo per cui non è stato caricato.

Per crearne uno vedi [Sviluppare un modulo](SVILUPPARE-MODULI.md).

## 6. Docker

Con Docker e Docker Compose, dalla cartella del codice sorgente:

```bash
docker compose up -d
```

Partite e immagini finiscono nella cartella `data` accanto a `docker-compose.yml`. Le opzioni si impostano nella sezione `environment` del file, per esempio `LVTT_CREATE_PASSWORD`.

Senza Compose:

```bash
docker build -t lightwebvtt .
```

```bash
docker run -d --name lightwebvtt -p 8080:8080 -v "$PWD/data:/data" --restart unless-stopped lightwebvtt
```

## 7. Avvio automatico su Linux (systemd)

1. Copia il programma in `/usr/local/bin` e crea un utente dedicato con la sua cartella dati:

   ```bash
   sudo cp lightwebvtt /usr/local/bin/
   ```

   ```bash
   sudo useradd --system --home /var/lib/lightwebvtt --create-home lightwebvtt
   ```

2. Crea il file `/etc/systemd/system/lightwebvtt.service`:

   ```ini
   [Unit]
   Description=LightWebVTT
   After=network.target

   [Service]
   User=lightwebvtt
   ExecStart=/usr/local/bin/lightwebvtt -data /var/lib/lightwebvtt
   Restart=on-failure

   [Install]
   WantedBy=multi-user.target
   ```

3. Attivalo:

   ```bash
   sudo systemctl enable --now lightwebvtt
   ```

Per vedere i messaggi del server: `journalctl -u lightwebvtt -f`.

## 8. Backup e aggiornamenti

**Backup**: copia la cartella `data`. Contiene:

- `data/games/` un file `.json` per ogni partita (il nome è il codice della partita);
- `data/img/` le immagini caricate;
- `data/modules/` i moduli dei sistemi di gioco installati a mano (il modulo SRD 5.2 è già dentro il programma e non compare qui).

Si può copiare anche a server acceso: ogni salvataggio scrive prima un file temporaneo e poi lo sostituisce, quindi un file di partita non resta mai scritto a metà.

**Aggiornare**: spegni il server, sostituisci il programma con la nuova versione, riaccendilo. La cartella `data` resta com'è e le partite continuano da dove erano.

**Spostare il server su un altro PC**: copia programma e cartella `data` sul nuovo PC e avvialo lì.

## 9. Compilare dal codice sorgente

Serve [Go](https://go.dev/dl/) versione 1.24 o successiva.

```bash
git clone https://github.com/froll0/LightWebVTT.git
```

```bash
cd LightWebVTT && go build -o lightwebvtt .
```

Ottieni il programma `lightwebvtt` (su Windows `lightwebvtt.exe`), che contiene già tutta l'interfaccia web. Per provarlo senza compilare: `go run .`

Per compilare per un altro sistema, per esempio un Raspberry Pi a 64 bit da un PC:

```bash
GOOS=linux GOARCH=arm64 go build -o lightwebvtt .
```

## 10. Problemi comuni

**"impossibile ascoltare su :8080"**
La porta è già usata da un altro programma, o LightWebVTT è già acceso. Chiudi l'altra copia, oppure usa un'altra porta: `-addr :8081`.

**I giocatori non riescono a collegarsi**
Prova prima dal PC del server con l'indirizzo di rete (es. `http://192.168.1.20:8080`). Se funziona lì ma non dagli altri PC, è il firewall: su Windows consenti `lightwebvtt.exe` in "Windows Defender Firewall → Consenti app"; su Linux apri la porta (es. `sudo ufw allow 8080/tcp`).

**In alto compare "Connessione persa, riprovo…"**
Il browser ha perso il contatto con il server e riprova da solo ogni pochi secondi. Se succede sempre dietro a un proxy, controlla che il buffering sia disattivato (vedi [HTTPS con un proxy inverso](#https-con-un-proxy-inverso)).

**Il master ha dimenticato la password**
Non si può recuperare: è salvata solo in forma cifrata. Il master può comunque continuare a giocare dai browser con cui è già entrato: lì la partita compare tra le "partite recenti".

**Un giocatore ha cambiato PC o browser**
Rientra con il codice della partita e **lo stesso nome**: riprende il suo posto e i suoi token, purché il vecchio browser non sia ancora collegato.
