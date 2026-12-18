# Guida d'uso di LightWebVTT

Questa guida spiega passo passo come preparare e giocare una partita. Se LightWebVTT non è ancora acceso, parti dalla [guida all'installazione](INSTALLAZIONE.md).

**Indice**

1. [Le due schermate](#1-le-due-schermate)
2. [Per il master: creare la partita e invitare i giocatori](#2-per-il-master-creare-la-partita-e-invitare-i-giocatori)
3. [Per il master: preparare una scena](#3-per-il-master-preparare-una-scena)
4. [Per i giocatori: entrare e giocare](#4-per-i-giocatori-entrare-e-giocare)
5. [Gli strumenti](#5-gli-strumenti)
6. [Chat e dadi](#6-chat-e-dadi)
7. [Il combattimento](#7-il-combattimento)
8. [Le schede dei personaggi](#8-le-schede-dei-personaggi)
9. [Il compendio](#9-il-compendio)
10. [Sistemare l'interfaccia](#10-sistemare-linterfaccia)
11. [Scorciatoie da tastiera](#11-scorciatoie-da-tastiera)
12. [Salvare una copia e spostare la partita](#12-salvare-una-copia-e-spostare-la-partita)
13. [Domande frequenti](#13-domande-frequenti)

---

## 1. Le due schermate

LightWebVTT ha solo due schermate:

- **Home**: per creare una partita o entrare in una esistente.
- **Tavolo**: la mappa a tutto schermo, con sopra poche barre e, a destra, il **pannello** con cinque linguette: **Chat**, **Combattimento**, **Schede**, **Compendio** e **Scena** (quest'ultima solo per il master).

![La schermata Home](img/home.png)

Non ci sono account. Il browser si ricorda le partite in cui sei entrato: le trovi in **Le tue partite recenti** e rientri con **Riprendi**.

## 2. Per il master: creare la partita e invitare i giocatori

1. Nella Home, nel riquadro **Crea una partita**, scrivi il **nome della partita** e una **password del master** (almeno 4 caratteri).
   La password serve solo a riprendere il ruolo di master da un altro PC o browser: annotala.
2. In **Sistema di gioco** scegli il regolamento: **SRD 5.2** porta al tavolo le schede dei personaggi e dei mostri della quinta edizione 2024; **Nessuno** lascia solo mappa, token e dadi, per qualsiasi gioco. Si sceglie una volta sola, alla creazione.
3. Clicca **Crea partita**. Sei al tavolo, come master. La scena è ancora vuota: un riquadro al centro propone di **caricare una mappa** o di usare la **griglia vuota**, e mostra il codice della partita.
4. Apri il **menu** (in alto a sinistra) e scegli **Copia link d'invito**.
5. Manda il link ai giocatori (chat, e-mail, messaggio…). In alternativa basta il **codice della partita**, per esempio `BAKO-4821`: lo vedi nel link e nelle partite recenti.

> Perché il link funzioni, i giocatori devono poter raggiungere il server: vedi [Far entrare i giocatori](INSTALLAZIONE.md#4-far-entrare-i-giocatori).

**Riprendere il ruolo di master da un altro PC**: nella Home, nel riquadro **Entra in una partita**, scrivi il codice, clicca **Sei il master? Entra con la password**, scrivi la password e clicca **Entra**.

## 3. Per il master: preparare una scena

Una partita può avere più **scene**, per esempio "Villaggio", "Cripta", "Bosco". Tutti vedono la stessa scena: quando il master la cambia, cambia anche per i giocatori.

Apri la linguetta **Scena** nel pannello a destra (o premi il tasto `S`).

![Il tavolo del master con la linguetta Scena](img/tavolo-master.png)

### 3.1 Creare e cambiare scena

- **+ Nuova scena**: scrivi il nome e conferma. La nuova scena diventa subito quella attiva.
- Per passare a un'altra scena: clicca il suo nome nella linguetta Scena, oppure clicca il nome della scena nella barra in alto e sceglila dall'elenco.
- **la matita** rinomina la scena, **×** la elimina con tutti i suoi token e disegni.

### 3.2 Caricare la mappa e allineare la griglia

1. Nella linguetta Scena, sezione **Mappa**, clicca **Carica immagine** e scegli un file PNG, JPEG, WebP o GIF (al massimo 25 MB, salvo [diversa impostazione](INSTALLAZIONE.md#5-opzioni)).
2. Si apre il pannello **Mappa e griglia**. Mentre cambi i valori vedi subito il risultato sulla mappa, e puoi ancora spostarla e ingrandirla per controllare.
   - **Lato casella (px)**: quanti pixel misura una casella sull'immagine. Molte mappe sono fatte a 50, 70 o 100 pixel per casella. Cambia il numero finché la griglia di LightWebVTT coincide con quella disegnata.
   - **Sposta griglia X / Y**: se le righe sono della misura giusta ma spostate, correggi di qualche pixel.
   - **1 casella =** e **Unità**: quanto vale una casella per il righello, per esempio `1,5` `m` oppure `5` `ft`.
3. Clicca **Salva**.

![Il pannello Mappa e griglia](img/griglia.png)

Senza immagine la mappa è una griglia vuota: con **Griglia…** scegli quante colonne e righe.

### 3.3 Aggiungere i token

1. Scegli lo strumento **Aggiungi token** (il cerchio con il +, tasto `T`) e clicca sulla mappa dove metterlo.
2. Compila i campi:
   - **Nome** e **Colore**;
   - **Dimensione**: 1 casella, oppure 2×2, 3×3, 4×4 per le creature grandi;
   - **PF** e **PF massimi**: se li lasci a 0 il token non mostra la barra dei punti ferita;
   - **Chi può muoverlo**: scegli un giocatore per il suo personaggio, oppure **Solo il master** per i PNG;
   - **Immagine**: carica un ritratto; senza immagine il token mostra le iniziali;
   - **Nascosto ai giocatori**: il token c'è ma i giocatori non lo vedono, finché non lo mostri;
   - **Scheda collegata** (solo se la partita ha un sistema di gioco): la scheda del personaggio o del mostro che il token rappresenta. Vedi [Le schede dei personaggi](#8-le-schede-dei-personaggi).
3. Clicca **Salva**.

![La finestra di un token](img/token.png)

Il token è una moneta: il colore o il ritratto al centro, intorno l'**anello dei punti ferita** (verde, poi giallo, poi rosso man mano che scendono). I token dei giocatori mostrano l'anello a tutti; quelli del master solo al master.

Durante il gioco:

- **click su un token** apre il suo riquadro: punti ferita, **condizioni**, **Al combattimento**, **Scheda** (se c'è un sistema di gioco) e, per il master, **Modifica**, **Nascondi/Mostra**, **Elimina**;
- nel campo dei PF scrivi un numero e premi Invio: `12` imposta 12, `-5` toglie 5, `+3` aggiunge 3;
- **Elimina** toglie subito il token e mostra in basso un avviso con **Annulla**, per rimediare a un click sbagliato;
- nella linguetta Scena, sezione **Token**, clicca un nome per centrare la vista su quel token; l'**occhio** lo nasconde o lo mostra.

**Condizioni**: nel riquadro del token, **+ Condizione** apre l'elenco delle condizioni del sistema di gioco (con SRD 5.2: Accecato, Prono, Avvelenato…). Prima di sceglierne una puoi scrivere in **round** quanto dura: alla fine del combattimento di quel numero di round si toglie da sola e la chat lo dice. Nella casella **Altra condizione…** ne scrivi una tua, con Invio. Le condizioni compaiono sul token come tondini con due lettere; **×** accanto al nome le toglie.

**Più token insieme**: tieni premuto **Shift** e clicca i token, oppure tieni premuto Shift e trascina un rettangolo sulla mappa. In basso compare la barra della selezione: **Al combattimento**, **Condizione**, **Nascondi**, **Elimina**. Trascinando uno dei token selezionati si spostano tutti. **Esc** toglie la selezione.

### 3.4 La nebbia di guerra

1. Scegli lo strumento **Nebbia** (tasto `F`). Se la nebbia è spenta, nella barra in basso clicca **Attiva la nebbia**: copre tutta la mappa. (Si accende anche dalla linguetta Scena.)
2. **Trascina un rettangolo** sulla mappa per scoprire quell'area. Nella barra in basso scegli **Copri** per ricoprire invece di scoprire; tenere premuto **Shift** mentre trascini fa l'opposto della scelta.
3. **Copri tutto** e **Scopri tutto** agiscono sull'intera mappa, con **Annulla** nell'avviso.

Il master vede la nebbia come un velo tratteggiato e continua a vedere la mappa sotto; i giocatori vedono solo le aree scoperte. I token che stanno interamente sotto la nebbia **non vengono nemmeno inviati** ai giocatori, tranne i loro personaggi.

### 3.5 I giocatori

Nella linguetta Scena, sezione **Giocatori**, vedi chi è connesso (le iniziali dei giocatori compaiono anche in alto a destra, sbiadite se non sono connessi). **×** toglie un giocatore dalla partita: i token che controllava tornano al master.

## 4. Per i giocatori: entrare e giocare

1. Apri il link che ti ha mandato il master (oppure vai nella Home e scrivi il **codice partita**).
2. Scrivi **il tuo nome** e clicca **Entra**.
3. Sei al tavolo. Il master ti assegna il tuo personaggio: da quel momento puoi trascinarne il token.

![Il tavolo visto da un giocatore](img/tavolo-giocatore.png)

Il giocatore vede la scena attiva, la nebbia, i token visibili, i disegni e la chat. Può muovere i propri token, aggiornarne i PF e le condizioni, misurare, disegnare, fare ping, tirare i dadi e, in combattimento, tirare l'iniziativa e finire il proprio turno.

Per cambiare nome o colore: **menu → Cambia nome e colore**. Il colore è quello dei tuoi disegni, dei ping e del tuo nome in chat.

## 5. Gli strumenti

Gli strumenti sono nella barra verticale a sinistra; passando con il mouse su un pulsante compaiono il nome e il tasto. Quello attivo è evidenziato. Gli strumenti con delle opzioni (Disegna, Nebbia…) le mostrano in una barra in basso al centro.

| Strumento | Tasto | Come si usa |
|---|:-:|---|
| **Seleziona e muovi** | `V` | Trascina un token per spostarlo (si aggancia alla griglia). Trascina lo sfondo per spostare la vista. Click su un token per il riquadro rapido. |
| **Misura** | `M` | Trascina dalla casella di partenza a quella di arrivo: vedi la distanza in caselle e in metri (o nell'unità scelta). Ogni passo, anche in diagonale, vale una casella. Mentre misuri, gli altri vedono il tuo righello con il tuo nome. |
| **Disegna** | `D` | Disegna a mano libera con il tuo colore. I disegni restano finché non vengono cancellati. |
| **Ping** | `P` | Clicca un punto: tutti lo vedono lampeggiare con il tuo nome. |
| **Cancella disegno** | `E` | Clicca un disegno per cancellarlo. I giocatori cancellano solo i propri, il master tutti. Dal menu si possono cancellare tutti insieme. |
| **Nebbia** (master) | `F` | Trascina per scoprire un'area; **Copri** nella barra in basso per coprirla. |
| **Aggiungi token** (master) | `T` | Clicca sulla mappa dove mettere un nuovo token. |

**Annulla e ripeti**: i pulsanti con le frecce in alto a destra (o `Ctrl+Z` e `Ctrl+Shift+Z`) annullano e rifanno le tue ultime 30 azioni sulla mappa: spostamenti, punti ferita, condizioni, token aggiunti o eliminati, nebbia.

In qualsiasi strumento puoi **spostare la vista** trascinando con il tasto destro o centrale del mouse, oppure tenendo premuta la **barra spaziatrice**. **Rotella** del mouse: zoom. La barra dello zoom in basso a sinistra ha anche il pulsante con i quattro angoli per adattare la mappa allo schermo.

## 6. Chat e dadi

La **Chat** è la prima linguetta del pannello (tasto `C`). Quando non la stai guardando, i nuovi messaggi compaiono come un numero rosso sulla linguetta.

- Scrivi un messaggio e premi **Invio**. Il tasto Invio sulla mappa porta subito il cursore nella chat.
- **Il vassoio dei dadi**, sotto la chat: clicca un dado (**d4 … d100**) per metterlo nel tiro, più volte per più dadi; il clic destro ne toglie uno. Poi clicca **Lancia** (per esempio **Lancia 2d6+1d8**). Il master può tenere premuto **Shift** su Lancia per un tiro segreto.
- **Svantaggio / Normale / Vantaggio**: con vantaggio un d20 diventa `2d20kh1` (tiene il più alto), con svantaggio `2d20kl1`.

Il risultato compare dentro la sagoma del dado tirato. Un **20 naturale** colora il dado di giallo, un **1 naturale** di rosso.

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

## 7. Il combattimento

La linguetta **Combattimento** (tasto `I`) tiene l'ordine dei turni.

![Il combattimento: il nastro dei turni in alto e l'elenco nel pannello](img/combattimento.png)

1. **Chi combatte**: seleziona i token (Shift+click o Shift+trascina) e clicca **Al combattimento** nella barra in basso, oppure apri un token e clicca **Al combattimento**. Il master può anche aggiungere **Tutti i token della scena** dalla linguetta vuota.
2. **Iniziativa**:
   - il master clicca **Iniziativa PNG**: il server tira per tutti i token senza giocatore, in segreto;
   - ogni giocatore clicca **Tira la mia iniziativa**: se il token ha una scheda collegata, al d20 si aggiunge il bonus d'iniziativa della scheda;
   - accanto a ogni nome c'è un **d20** per tirare quello solo, oppure una casella dove scrivere il numero a mano (Invio per confermare).
3. Il master clicca **Inizia**. In alto sopra la mappa compare il **nastro dei turni**: chi ha il turno è evidenziato, e il suo token ha un doppio anello giallo. Al giocatore di turno compare **Tocca a te!**
4. **Turno successivo** (master) o **Fine turno** (il giocatore di turno), anche con il tasto `N`. Il pulsante **‹** nel pannello torna al turno precedente. A ogni giro nuovo la chat scrive il round, e le condizioni con una durata scendono di uno.
5. **Fine** chiude il combattimento.

Un click su una riga dell'elenco o su una tessera del nastro centra la vista su quel token. **×** in fondo alla riga lo toglie dal combattimento.

### 7.1 Attaccare dalla barra delle azioni

Quando un token con una scheda è selezionato, oppure è il turno di un tuo personaggio, in basso compare la **barra delle azioni**: gli **attacchi** presi dalle armi della scheda, poi **prove** e **tiri salvezza** con il loro bonus. Un click su una prova o un tiro salvezza tira il d20 con il bonus giusto.

Un click su un attacco tira insieme il colpo e i danni, e in chat compare la **carta d'attacco**: a sinistra il tiro per colpire, a destra i danni e il loro tipo. Con un **20 naturale** è un critico: i dadi dei danni sono raddoppiati.

![La carta d'attacco con Applica danni](img/attacco.png)

Il master, sotto la carta, ha **Applica danni** e **Metà**: sceglie il bersaglio da un elenco (prima i token selezionati, poi chi combatte) e i punti ferita scendono. Anche questo si annulla con **Annulla**.

## 8. Le schede dei personaggi

Le schede ci sono se la partita è stata creata con un **sistema di gioco** (per esempio SRD 5.2). La linguetta **Schede** (tasto `K`) mostra l'elenco delle schede che puoi vedere; in alto, i pulsanti **+ Personaggio** e **+ Mostro** ne creano una nuova.

![La scheda di un personaggio SRD 5.2](img/scheda.png)

### 8.1 Creare una scheda

- **Giocatore**: linguetta Schede → **+ Personaggio**, scrivi il nome e clicca **Salva**. La scheda è tua.
- **Master**: allo stesso modo può creare personaggi e mostri. Le schede del master non hanno proprietario finché non le assegna a un giocatore.
- **Da un token**: clicca il token e scegli **Crea scheda: …**. La scheda nasce collegata al token, con il suo nome e i suoi punti ferita. Il master può farlo con qualsiasi token, un giocatore con i propri.

### 8.2 Usare la scheda

- Scrivi nei campi: il valore si salva quando esci dal campo (o premi Invio). I valori calcolati si aggiornano da soli: con DES 17 il modificatore diventa +3, e con lui Acrobazia, Furtività e iniziativa.
- I **pallini** si cliccano. Quelli delle competenze hanno tre stati: vuoto, competenza, maestria (doppio).
- **Clicca un valore** (una caratteristica, un tiro salvezza, un'abilità, l'iniziativa) per tirare il dado: il tiro va in chat con il modificatore giusto e il nome del tiro.
- Nelle tabelle (armi, incantesimi, equipaggiamento) **+ Aggiungi riga** aggiunge una riga e **×** la toglie. Nelle colonne con il dado puoi scrivere un valore o una formula, per esempio `@dexMod+@pb` per l'attacco e `1d8+@dexMod` per i danni: il dado accanto tira quella formula.
- Le linguette sotto l'intestazione (Caratteristiche, Armi e azioni, Incantesimi…) mostrano una parte della scheda per volta.

La scheda si apre dentro il pannello; **‹ Schede** torna all'elenco. Il pulsante con i due riquadri la **stacca** in una finestra a parte, che si sposta e si ridimensiona: così puoi tenerne aperte più di una, o guardare la scheda mentre usi la chat. Nella finestra, il pulsante con il pannello la rimette a posto.

### 8.3 Chi vede una scheda

Il master vede e modifica tutte le schede. In cima a ogni scheda decide:

- **Proprietario**: il giocatore a cui appartiene. Il proprietario la vede e la modifica sempre.
- **Chi la vede**: **Privata** (solo proprietario e master), **Visibile a tutti, sola lettura**, oppure **Modificabile da tutti**.

Una scheda che un giocatore non può vedere non arriva nemmeno al suo browser. **Elimina scheda** la cancella: lo può fare il proprietario o il master.

### 8.4 Schede e token

Quando una scheda è collegata a un token, il token prende il **nome** e i **punti ferita** della scheda e li tiene allineati: un danno scritto sul token (`-5` nel riquadro rapido) cambia i PF della scheda, e un cambio nella scheda cambia la barra del token. Per collegare una scheda esistente: **Modifica** sul token → **Scheda collegata**.

Altri sistemi di gioco si aggiungono con i **moduli**: vedi [Installare un modulo](INSTALLAZIONE.md#installare-un-modulo) e, per crearne uno, [Sviluppare un modulo](SVILUPPARE-MODULI.md).

## 9. Il compendio

Se il sistema di gioco ha un compendio (SRD 5.2 sì), nel pannello c'è la linguetta **Compendio** (tasto `L`): mostri, incantesimi, oggetti magici, equipaggiamento, classi, talenti, specie e background, regole e condizioni, in italiano e in inglese.

![Il compendio: un mostro aperto e messo sulla mappa](img/compendio.png)

### 9.1 Cercare e leggere

1. Scrivi nella casella in alto una parte del nome (`palla`, `goblin`, `pozione`): i risultati compaiono sotto mentre scrivi. Si trova anche per parola chiave: `level-3`, `dragon`, `cr-5`, `condition`.
2. Le **categorie** sotto la casella restringono la ricerca a una raccolta (Mostri, Incantesimi…); **Tutto** cerca ovunque. Con la casella vuota vedi l'elenco della categoria.
3. Clicca un risultato (o premi Invio per il primo): compare la voce completa. **‹ Risultati** torna all'elenco.

Nel testo, le parti **sottolineate a puntini** si cliccano:

- i **tiri** (`+4`, `1d6 + 2`, `8d6`): il dado va in chat con il nome della voce e dell'azione, per esempio `Goblin Warrior · Scimitar`;
- i **collegamenti** a un'altra voce (un incantesimo citato da un mostro, per esempio): la aprono;
- in una classe, **Incantesimi del …** (per esempio *Incantesimi del ranger*): mostra solo gli incantesimi di quella classe. La **×** sulla striscia gialla in cima all'elenco toglie il filtro.

Le **classi** hanno i tratti base, la tabella dei livelli (con evidenziata la riga del livello del tuo personaggio) e i privilegi livello per livello. Nella stessa categoria ci sono le sottoclassi e le opzioni da scegliere una per una, come la Metamagia e le Suppliche occulte.

### 9.2 Usare le voci

- **Metti sulla mappa** (master, mostri): nasce un token al centro della vista, della taglia giusta (un drago adulto occupa 3×3 caselle), con la sua **scheda del mostro** già compilata e collegata. I punti ferita del token sono quelli della scheda. Il token è visibile a tutti: nascondilo dal suo riquadro se serve.
- **Aggiungi alla scheda** (incantesimi, oggetti, equipaggiamento): la voce diventa una riga della tua scheda, nella tabella giusta (le armi tra le armi, con i danni pronti da tirare). Se puoi modificare più schede, scegli a quale dal menu.
- **Aggiungi alla scheda** su una classe o una sottoclasse: prima chiede conferma, con le caselle di quello che scrive. La classe scrive nella scheda la classe e il dado vita, e aggiunge ai **Privilegi di classe** una riga per ogni privilegio fino al livello del personaggio (per esempio `Liv. 1 · Nemico prescelto: …`). Quando il personaggio sale di livello, cambia il livello nella scheda e ripeti: aggiunge solo i privilegi nuovi.

  ![Aggiungere il ranger alla scheda: la conferma con le caselle](img/classe.png)
- **Mostra in chat**: in chat compare il nome della voce, e chiunque lo clicchi la apre nel proprio compendio. Utile per dire a tutti "ecco la regola" o "ho lanciato questo".

## 10. Sistemare l'interfaccia

- **Le barre** sopra la mappa (partita, strumenti, zoom, persone, nastro dei turni, barra delle azioni) si spostano: passando con il mouse compare una **maniglia**; trascinala e la barra resta dove la lasci. Un **doppio click sulla maniglia** la rimette al suo posto.
- **Il pannello** a destra si chiude con la freccia sul suo bordo sinistro (e si riapre con quella sul bordo dello schermo, o con il tasto di una linguetta). Premere il tasto della linguetta già aperta lo chiude: `C` apre e chiude la chat.
- Il pulsante in fondo alle linguette **stacca il pannello** in una finestra che si sposta dalla maniglia in alto e si ridimensiona dall'angolo; lo stesso pulsante lo rimette a destra.

La disposizione resta salvata nel tuo browser. Per rimettere tutto al proprio posto: **menu → Rimetti barre e finestre al loro posto**.

Dal **menu** puoi anche cambiare la **lingua** (italiano o inglese) e uscire dal tavolo.

**Sul telefono** la mappa occupa tutto lo schermo e le linguette stanno in basso: un tocco su una linguetta apre il pannello, un altro tocco lo richiude. La barra degli strumenti è nascosta: si muovono i token e si sposta la vista con un dito.

## 11. Scorciatoie da tastiera

| Tasto | Azione |
|:-:|---|
| `V` | Seleziona e muovi |
| `M` | Misura |
| `D` | Disegna |
| `P` | Ping |
| `E` | Cancella disegno |
| `F` | Nebbia (master) |
| `T` | Aggiungi token (master) |
| `C` | Chat |
| `I` | Combattimento |
| `K` | Schede (se la partita ha un sistema di gioco) |
| `L` | Compendio (se il sistema di gioco ne ha uno) |
| `S` | Scena (master) |
| `N` | Turno successivo (master, o il giocatore di turno) |
| `Ctrl+Z` / `Ctrl+Shift+Z` | Annulla / ripeti |
| `Canc` | Elimina i token selezionati (master) |
| `Invio` | Scrivi in chat |
| `Spazio` + trascina | Sposta la vista |
| `Shift` + click o trascina | Seleziona più token |
| `Esc` | Chiude il riquadro del token e i menu, toglie la selezione |

I tasti delle linguette aprono la linguetta; se è già aperta, chiudono il pannello. Le scorciatoie non si attivano mentre scrivi in un campo di testo: clicca sulla mappa per tornare a usarle.

## 12. Salvare una copia e spostare la partita

Il master può scaricare tutta la partita in un file: **menu → Esporta la partita…**, poi **Scarica**. Il file `.zip` contiene scene, token, nebbia, disegni, schede, le immagini e, se lasci la casella spuntata, la chat. Non contiene le password né i codici dei giocatori.

Per ripartire da quel file, su questo server o su un altro:

1. Nella Home, nel riquadro **Crea una partita**, scrivi la **password del master** (sarà quella della copia) e, se il server la chiede, la **password del server**.
2. Clicca **oppure importa una partita da un file .zip** e scegli il file.
3. Sei al tavolo della copia, come master. La copia ha un **codice nuovo**: manda il nuovo link d'invito ai giocatori, che rientrano con il loro nome.

Se il server non ha il sistema di gioco della partita (per esempio SRD 5.2), l'importazione si ferma e dice quale manca: installalo da **Moduli del server** e riprova.

## 13. Domande frequenti

**Le partite restano salvate se spengo il server?**
Sì. Ogni modifica viene scritta su disco entro un secondo e, allo spegnimento, il server salva tutto prima di uscire.

**Posso giocare da tablet?**
Sì, il tavolo funziona con il tocco: un dito sposta token e vista, i pulsanti + e − cambiano lo zoom. Anche da telefono: vedi [Sistemare l'interfaccia](#10-sistemare-linterfaccia).

**Ho cambiato PC o browser: come rientro?**
Giocatore: entra con il codice della partita e lo stesso nome di prima. Master: usa **Sei il master? Entra con la password**.

**Un giocatore può vedere i token nascosti guardando il codice della pagina?**
No. Il server non invia ai giocatori i token nascosti, quelli sotto la nebbia e i tiri segreti.

**LightWebVTT gestisce le regole del mio gioco?**
In parte. Senza sistema di gioco è un tavolo per qualsiasi gioco di ruolo, e i dadi coprono i casi più comuni. Con un modulo, come SRD 5.2, le schede calcolano modificatori e bonus e tirano i dadi giusti; il combattimento tiene l'ordine dei turni e la durata delle condizioni; le decisioni (colpito o mancato, effetti) restano al tavolo.

**Posso usare le schede di un altro gioco?**
Sì, con un modulo per quel gioco: chiunque può crearne uno seguendo [Sviluppare un modulo](SVILUPPARE-MODULI.md).
