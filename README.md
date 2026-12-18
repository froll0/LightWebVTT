# LightWebVTT

**Tavolo virtuale (Virtual TableTop) per giochi di ruolo: open-source, self-hosted, web e leggerissimo.**

![Il tavolo visto dal master](docs/img/tavolo-master.png)

- **Leggero**: il server è un solo file da ~7 MB, senza database né installazioni. I giocatori usano solo il browser e scaricano circa 66 KB di programma (compresso), schede e compendio inclusi.
- **Essenziale**: la mappa occupa tutto lo schermo. Chat, combattimento, schede, compendio e scena stanno in un pannello a linguette che si chiude, si stacca e si sposta; le barre si mettono dove vuoi. Funziona anche su tablet e telefono.
- **Persistente**: ogni mossa, messaggio e tiro di dado è salvato subito. Spegni il server, riaccendilo: tutto è dove l'avevi lasciato.
- **Senza account**: il master crea la partita e manda un link; i giocatori scrivono il loro nome ed entrano.
- **Agnostico, con i moduli**: va bene per qualsiasi gioco di ruolo, con dadi, vantaggio/svantaggio e tiri segreti del master. Un **modulo** aggiunge le schede e il compendio di un sistema: è incluso **SRD 5.2** (quinta edizione 2024), con centinaia di mostri, incantesimi e oggetti, e chiunque può crearne altri con semplici file JSON. I moduli si installano dal browser, caricando un file `.zip`.
- **Italiano e inglese**.

## Cosa si può fare

| | Master | Giocatori |
|---|:-:|:-:|
| Mappa con griglia (immagine caricata o griglia vuota), più scene | sì | vedono la scena attiva |
| Token con immagine o iniziali, punti ferita, dimensione | crea, modifica, nasconde | muovono i propri |
| Nebbia di guerra | scopre e copre | vedono solo le aree scoperte |
| Combattimento: iniziativa (anche con il bonus della scheda), turni e round, «Tocca a te» | guida i turni | tirano l'iniziativa, finiscono il proprio turno |
| Condizioni sui token, con durata in round | su tutti | sui propri |
| Barra delle azioni: attacchi e prove dalla scheda a un click; carta d'attacco con «Applica danni» | applica i danni | sì |
| Selezione multipla, annulla e ripeti (Ctrl+Z) | sì | sì |
| Righello (visto da tutti), disegno a mano libera, ping | sì | sì |
| Chat e dadi (`/r 1d20+4`, `/r 4d6kh3`, …) | anche tiri segreti (`/gr`) | sì |
| Schede di personaggi e mostri, con calcoli e tiri dalla scheda (con un modulo) | tutte; decide chi vede e chi modifica | le proprie e quelle che il master mostra |
| Esportare la partita in `.zip` e importarla dalla Home | sì | |
| Compendio: ricerca, tiri dal testo, mostri sulla mappa con la loro scheda, incantesimi e oggetti nelle schede (con un modulo) | sì | sì, tranne mettere mostri sulla mappa |

I giocatori non ricevono mai i token nascosti, quelli coperti dalla nebbia, i tiri segreti né le schede private: il filtro è fatto sul server.

## Iniziare

1. **[Installa LightWebVTT](docs/INSTALLAZIONE.md)**: scarica il file per il tuo sistema e avvialo.
2. **[Impara a usarlo](docs/GUIDA.md)**: guida passo passo per master e giocatori.

Avvio rapido da codice sorgente (serve [Go](https://go.dev/dl/) 1.24 o successivo):

```bash
git clone https://github.com/froll0/LightWebVTT.git
```

```bash
cd LightWebVTT && go run .
```

Poi apri http://localhost:8080 nel browser.

## Documentazione

- [Installazione](docs/INSTALLAZIONE.md): avvio su Windows, macOS, Linux, Raspberry Pi e Docker; giocare in rete locale e su Internet; installare moduli; backup e aggiornamenti.
- [Guida d'uso](docs/GUIDA.md): creare una partita, preparare le scene, giocare, usare le schede e il compendio.
- [Sviluppare un modulo](docs/SVILUPPARE-MODULI.md): aggiungere le schede e il compendio di un sistema di gioco, senza programmare.
- [Progettazione](docs/PROGETTAZIONE.md): principi, architettura e modello dei dati, per chi vuole contribuire.

## Contribuire

Il progetto non ha dipendenze esterne: server in Go (sola libreria standard), client in HTML, CSS e JavaScript puri, senza passaggi di build.

```bash
go test ./...
```

I test nel browser (`test/e2e*.js`) usano Playwright: le istruzioni sono in cima ai file.

## Licenza

[GNU Affero General Public License v3.0 o successiva](LICENSE). Puoi usare, modificare e ridistribuire LightWebVTT liberamente; se offri una versione modificata come servizio online, devi rendere disponibile il codice delle modifiche.

---

### In English

LightWebVTT is a lightweight, self-hosted, open-source virtual tabletop for role-playing games. One ~7 MB executable, no database, no accounts; players only need a browser. Game systems come as modules (plain JSON files): the SRD 5.2 module, with character and monster sheets and a searchable compendium (monsters, spells, magic items, equipment, feats, origins, rules; classes not yet included), is built in. The interface is available in English and Italian (switch it from the menu or the home page). The documentation is currently in Italian; the install steps in short: download the release for your system from the [Releases page](https://github.com/froll0/LightWebVTT/releases), run it, open http://localhost:8080, create a game and send the invite link to your players. Licensed under AGPL-3.0-or-later. The SRD 5.2 module includes material from the System Reference Document 5.2.1 by Wizards of the Coast LLC, licensed under CC-BY-4.0.
