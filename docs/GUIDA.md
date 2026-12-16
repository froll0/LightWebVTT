# Guida d'uso di LightWebVTT

Questa guida spiega passo passo come preparare e giocare una partita. Se LightWebVTT non è ancora acceso, parti dalla [guida all'installazione](INSTALLAZIONE.md).

**Indice**

1. [Le due schermate](#1-le-due-schermate)
2. [Per il master: creare la partita e invitare i giocatori](#2-per-il-master-creare-la-partita-e-invitare-i-giocatori)
3. [Per il master: preparare una scena](#3-per-il-master-preparare-una-scena)
4. [Per i giocatori: entrare e giocare](#4-per-i-giocatori-entrare-e-giocare)
5. [Gli strumenti](#5-gli-strumenti)
6. [Chat e dadi](#6-chat-e-dadi)
7. [Sistemare l'interfaccia](#7-sistemare-linterfaccia)
8. [Scorciatoie da tastiera](#8-scorciatoie-da-tastiera)
9. [Domande frequenti](#9-domande-frequenti)

---

## 1. Le due schermate

LightWebVTT ha solo due schermate:

- **Home**: per creare una partita o entrare in una esistente.
- **Tavolo**: la mappa a tutto schermo, con sopra le barre e le finestre che servono per giocare.

![La schermata Home](img/home.png)

Non ci sono account. Il browser si ricorda le partite in cui sei entrato: le trovi in **Le tue partite recenti** e rientri con **Riprendi**.

## 2. Per il master: creare la partita e invitare i giocatori

1. Nella Home, nel riquadro **Crea una partita**, scrivi il **nome della partita** e una **password del master** (almeno 4 caratteri).
   La password serve solo a riprendere il ruolo di master da un altro PC o browser: annotala.
2. Clicca **Crea partita**. Sei al tavolo, come master.
3. Apri il **menu** (in alto a sinistra) e scegli **Copia link d'invito**.
4. Manda il link ai giocatori (chat, e-mail, messaggio…). In alternativa basta il **codice della partita**, per esempio `BAKO-4821`: lo vedi nel link e nelle partite recenti.

> Perché il link funzioni, i giocatori devono poter raggiungere il server: vedi [Far entrare i giocatori](INSTALLAZIONE.md#4-far-entrare-i-giocatori).

**Riprendere il ruolo di master da un altro PC**: nella Home, nel riquadro **Entra in una partita**, scrivi il codice, clicca **Sei il master? Entra con la password**, scrivi la password e clicca **Entra**.

## 3. Per il master: preparare una scena

Una partita può avere più **scene**, per esempio "Villaggio", "Cripta", "Bosco". Tutti vedono la stessa scena: quando il master la cambia, cambia anche per i giocatori.

Apri la finestra **Scena** con il pulsante a forma di mappa nella barra degli strumenti (o il tasto `S`).

![Il tavolo del master con la finestra Scena](img/tavolo-master.png)

### 3.1 Creare e cambiare scena

- **+ Nuova scena**: scrivi il nome e conferma. La nuova scena diventa subito quella attiva.
- Per passare a un'altra scena: clicca il suo nome nella finestra Scena, oppure clicca il nome della scena nella barra in alto e sceglila dall'elenco.
- **la matita** rinomina la scena, **×** la elimina con tutti i suoi token e disegni.

### 3.2 Caricare la mappa e allineare la griglia

1. Nella finestra Scena, sezione **Mappa**, clicca **Carica immagine** e scegli un file PNG, JPEG, WebP o GIF (al massimo 25 MB, salvo [diversa impostazione](INSTALLAZIONE.md#5-opzioni)).
2. Si apre il pannello **Mappa e griglia**. Mentre cambi i valori vedi subito il risultato sulla mappa, e puoi ancora spostarla e ingrandirla per controllare.
   - **Lato casella (px)**: quanti pixel misura una casella sull'immagine. Molte mappe sono fatte a 50, 70 o 100 pixel per casella. Cambia il numero finché la griglia di LightWebVTT coincide con quella disegnata.
   - **Sposta griglia X / Y**: se le righe sono della misura giusta ma spostate, correggi di qualche pixel.
   - **1 casella =** e **Unità**: quanto vale una casella per il righello, per esempio `1,5` `m` oppure `5` `ft`.
3. Clicca **Salva**.

![Il pannello Mappa e griglia](img/griglia.png)

Senza immagine la mappa è una griglia vuota: con **Griglia…** scegli quante colonne e righe.

### 3.3 Aggiungere i token

1. Scegli lo strumento **Aggiungi token** (il cerchio con il +, tasto `T`) e clicca sulla mappa dove metterlo.
2. Compila la scheda:
   - **Nome** e **Colore**;
   - **Dimensione**: 1 casella, oppure 2×2, 3×3, 4×4 per le creature grandi;
   - **PF** e **PF massimi**: se li lasci a 0 il token non mostra la barra dei punti ferita;
   - **Chi può muoverlo**: scegli un giocatore per il suo personaggio, oppure **Solo il master** per i PNG;
   - **Immagine**: carica un ritratto; senza immagine il token mostra le iniziali;
   - **Nascosto ai giocatori**: il token c'è ma i giocatori non lo vedono, finché non lo mostri.
3. Clicca **Salva**.

![La scheda di un token](img/token.png)

Durante il gioco:

- **click su un token** apre la sua scheda rapida: punti ferita, **Modifica**, **Nascondi/Mostra**, **Elimina**;
- nel campo dei PF scrivi un numero e premi Invio: `12` imposta 12, `-5` toglie 5, `+3` aggiunge 3;
- nella finestra Scena, sezione **Token**, clicca un nome per centrare la vista su quel token; l'**occhio** lo nasconde o lo mostra.

I token dei giocatori mostrano la barra dei PF a tutti; quelli del master la mostrano solo al master.

### 3.4 La nebbia di guerra

1. Nella finestra Scena, sezione **Nebbia di guerra**, clicca **Spenta** per accenderla: diventa **Attiva** e copre tutta la mappa.
2. Scegli lo strumento **Nebbia** (tasto `F`) e **trascina un rettangolo** sulla mappa per scoprire quell'area. Tieni premuto **Shift** mentre trascini per ricoprirla.
3. **Copri tutto** e **Scopri tutto** agiscono sull'intera mappa.

Il master vede la nebbia come un velo tratteggiato e continua a vedere la mappa sotto; i giocatori vedono solo le aree scoperte. I token che stanno interamente sotto la nebbia **non vengono nemmeno inviati** ai giocatori, tranne i loro personaggi.

### 3.5 I giocatori

Nella finestra Scena, sezione **Giocatori**, vedi chi è connesso. **×** toglie un giocatore dalla partita: i token che controllava tornano al master.

## 4. Per i giocatori: entrare e giocare

1. Apri il link che ti ha mandato il master (oppure vai nella Home e scrivi il **codice partita**).
2. Scrivi **il tuo nome** e clicca **Entra**.
3. Sei al tavolo. Il master ti assegna il tuo personaggio: da quel momento puoi trascinarne il token.

![Il tavolo visto da un giocatore](img/tavolo-giocatore.png)

Il giocatore vede la scena attiva, la nebbia, i token visibili, i disegni e la chat. Può muovere i propri token, aggiornarne i PF, misurare, disegnare, fare ping e tirare i dadi.

Per cambiare nome o colore: **menu → Cambia nome e colore**. Il colore è quello dei tuoi disegni, dei ping e del tuo nome in chat.

## 5. Gli strumenti

Gli strumenti sono nella barra verticale a sinistra. Quello attivo è evidenziato e in alto compare un breve suggerimento.

| Strumento | Tasto | Come si usa |
|---|:-:|---|
| **Seleziona e muovi** | `V` | Trascina un token per spostarlo (si aggancia alla griglia). Trascina lo sfondo per spostare la vista. Click su un token per la scheda rapida. |
| **Misura** | `M` | Trascina dalla casella di partenza a quella di arrivo: vedi la distanza in caselle e in metri (o nell'unità scelta). Ogni passo, anche in diagonale, vale una casella. |
| **Disegna** | `D` | Disegna a mano libera con il tuo colore. I disegni restano finché non vengono cancellati. |
| **Ping** | `P` | Clicca un punto: tutti lo vedono lampeggiare con il tuo nome. |
| **Cancella disegno** | `E` | Clicca un disegno per cancellarlo. I giocatori cancellano solo i propri, il master tutti. Dal menu si possono cancellare tutti insieme. |
| **Nebbia** (master) | `F` | Trascina per scoprire un'area, con Shift per coprirla. |
| **Aggiungi token** (master) | `T` | Clicca sulla mappa dove mettere un nuovo token. |

In qualsiasi strumento puoi **spostare la vista** trascinando con il tasto destro o centrale del mouse, oppure tenendo premuta la **barra spaziatrice**. **Rotella** del mouse: zoom. La barra dello zoom in basso a sinistra ha anche **⤢** per adattare la mappa allo schermo.

## 6. Chat e dadi

La finestra **Chat e dadi** si apre e si chiude con il pulsante a fumetto (tasto `C`). Quando è chiusa, i nuovi messaggi compaiono come un numero rosso sul pulsante.

- Scrivi un messaggio e premi **Invio**. Il tasto Invio sulla mappa porta subito il cursore nella chat.
- Clicca un dado (**d4 … d100**) per tirarlo. Il master può tenere premuto **Shift** mentre clicca per un tiro segreto.

I tiri sono calcolati **dal server**: nessuno può falsarli. Comandi:

| Scrivi | Significato |
|---|---|
| `/r 1d20+4` | Un dado da 20 più 4. |
| `/r 2d6+1d4-1` | Si possono sommare più dadi e numeri. |
| `/r 1d20+4 # Percezione` | Dopo `#` un'etichetta che spiega il tiro. |
| `/r 2d20kh1` | Tira 2d20 e tiene il più alto (vantaggio). |
| `/r 2d20kl1` | Tira 2d20 e tiene il più basso (svantaggio). |
| `/r 4d6kh3` | Tira 4d6 e tiene i 3 più alti. |
| `/r d%` | Un dado da 100. |
| `/gr 1d20` | Tiro **segreto**: lo vedono solo il master e chi tira. |

Nel risultato vedi ogni dado; quelli scartati da `kh`/`kl` sono barrati.

## 7. Sistemare l'interfaccia

Tutto quello che sta sopra la mappa si può spostare:

- **Barre** (partita in alto, strumenti, zoom): trascinale dai **puntini ⋮** all'estremità. Con un **doppio click sui puntini** una barra passa da verticale a orizzontale e viceversa.
- **Finestre** (Chat, Scena): trascinale dal titolo e ridimensionale dall'angolo in basso a destra. **—** le riduce a una sola riga (anche con un doppio click sul titolo), **×** le chiude.

La disposizione resta salvata nel tuo browser. Per rimettere tutto al proprio posto: **menu → Rimetti barre e finestre al loro posto**.

Dal **menu** puoi anche cambiare la **lingua** (italiano o inglese) e uscire dal tavolo.

## 8. Scorciatoie da tastiera

| Tasto | Azione |
|:-:|---|
| `V` | Seleziona e muovi |
| `M` | Misura |
| `D` | Disegna |
| `P` | Ping |
| `E` | Cancella disegno |
| `F` | Nebbia (master) |
| `T` | Aggiungi token (master) |
| `C` | Apri o chiudi la chat |
| `S` | Apri o chiudi la finestra Scena (master) |
| `Invio` | Scrivi in chat |
| `Spazio` + trascina | Sposta la vista |
| `Esc` | Chiude la scheda del token, i menu e i dialoghi |

Le scorciatoie non si attivano mentre scrivi in un campo di testo: clicca sulla mappa per tornare a usarle.

## 9. Domande frequenti

**Le partite restano salvate se spengo il server?**
Sì. Ogni modifica viene scritta su disco entro un secondo e, allo spegnimento, il server salva tutto prima di uscire.

**Posso giocare da tablet?**
Sì, il tavolo funziona con il tocco: un dito sposta token e vista, i pulsanti + e − cambiano lo zoom. Su schermi piccoli conviene ridurre le finestre con **—**.

**Ho cambiato PC o browser: come rientro?**
Giocatore: entra con il codice della partita e lo stesso nome di prima. Master: usa **Sei il master? Entra con la password**.

**Un giocatore può vedere i token nascosti guardando il codice della pagina?**
No. Il server non invia ai giocatori i token nascosti, quelli sotto la nebbia e i tiri segreti.

**LightWebVTT gestisce le regole del mio gioco?**
No, di proposito: è un tavolo, non un regolamento. Va bene per qualsiasi gioco di ruolo; i dadi coprono i casi più comuni.
