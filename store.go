package main

import (
	"encoding/json"
	"errors"
	"log"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
)

// Store tiene in memoria le partite aperte e le salva su disco.
//
// Struttura della cartella dati:
//
//	dati/games/<CODICE>.json   una partita
//	dati/img/<sha256>.<ext>    immagini caricate (mappe e token)
//	dati/modules/<id>/         moduli installati (sistemi di gioco)
type Store struct {
	dir     string
	modules *Registry
	mu      sync.Mutex
	rooms   map[string]*Room
}

// Room è una partita aperta, con i client connessi in tempo reale.
type Room struct {
	mu      sync.Mutex
	game    *Game
	clients map[*Client]bool
	dirty   bool
}

// Client è una connessione in tempo reale (Server-Sent Events) di un giocatore.
type Client struct {
	player string
	out    chan []byte
}

var codeRe = regexp.MustCompile(`^[A-Z]{4}-[0-9]{4}$`)

func NewStore(dir string, modules *Registry) (*Store, error) {
	for _, d := range []string{"games", "img", "modules"} {
		if err := os.MkdirAll(filepath.Join(dir, d), 0o755); err != nil {
			return nil, err
		}
	}
	return &Store{dir: dir, modules: modules, rooms: map[string]*Room{}}, nil
}

func (st *Store) gamePath(code string) string {
	return filepath.Join(st.dir, "games", code+".json")
}

func (st *Store) ImgDir() string { return filepath.Join(st.dir, "img") }

// NormalizeCode rende maiuscolo il codice e controlla che sia nel formato giusto.
func NormalizeCode(code string) (string, bool) {
	code = strings.ToUpper(strings.TrimSpace(code))
	return code, codeRe.MatchString(code)
}

// Get apre una partita (dalla memoria o dal disco).
func (st *Store) Get(code string) (*Room, error) {
	code, ok := NormalizeCode(code)
	if !ok {
		return nil, ErrNotFound
	}
	st.mu.Lock()
	defer st.mu.Unlock()
	if r := st.rooms[code]; r != nil {
		return r, nil
	}
	b, err := os.ReadFile(st.gamePath(code))
	if errors.Is(err, os.ErrNotExist) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	g := &Game{}
	if err := json.Unmarshal(b, g); err != nil {
		return nil, err
	}
	g.SetModule(st.modules)
	if len(g.Scenes) == 0 {
		g.Scenes = append(g.Scenes, g.newScene("1"))
	}
	r := &Room{game: g, clients: map[*Client]bool{}}
	st.rooms[code] = r
	return r, nil
}

// Create crea una nuova partita con un codice libero.
func (st *Store) Create(name, password, gmName, scene string, mod *Module) (*Room, *Player, error) {
	st.mu.Lock()
	defer st.mu.Unlock()
	for range 100 {
		code := newCode()
		if st.rooms[code] != nil {
			continue
		}
		if _, err := os.Stat(st.gamePath(code)); err == nil {
			continue
		}
		g, gm := NewGame(code, name, password, gmName, mod)
		if n := cleanName(scene); n != "" {
			g.Scenes[0].Name = n
		}
		r := &Room{game: g, clients: map[*Client]bool{}}
		if err := st.write(g); err != nil {
			return nil, nil, err
		}
		st.rooms[code] = r
		return r, gm, nil
	}
	return nil, nil, errors.New("no free code")
}

// Import aggiunge una partita arrivata da un file, con un codice nuovo e la
// nuova password del master. I giocatori ricevono chiavi nuove: rientrano con il loro nome.
func (st *Store) Import(g *Game, password, gmName string) (*Room, *Player, error) {
	st.mu.Lock()
	defer st.mu.Unlock()
	for range 100 {
		code := newCode()
		if st.rooms[code] != nil {
			continue
		}
		if _, err := os.Stat(st.gamePath(code)); err == nil {
			continue
		}
		g.Code = code
		g.PassSalt = randomHex(16)
		g.PassHash = hashPassword(password, g.PassSalt)
		g.Created, g.Updated = now(), now()
		for _, p := range g.Players {
			p.Secret = randomHex(24)
		}
		gm := g.GM()
		if n := cleanName(gmName); n != "" {
			gm.Name = n
		}
		g.SetModule(st.modules)
		r := &Room{game: g, clients: map[*Client]bool{}}
		if err := st.write(g); err != nil {
			return nil, nil, err
		}
		st.rooms[code] = r
		return r, gm, nil
	}
	return nil, nil, errors.New("no free code")
}

// newCode genera un codice tipo "BAKO-4821": facile da dettare a voce.
func newCode() string {
	const cons, vows = "BCDFGHKLMNPRSTVZ", "AEIOU"
	b := []byte{cons[randInt(len(cons))-1], vows[randInt(len(vows))-1], cons[randInt(len(cons))-1], vows[randInt(len(vows))-1], '-'}
	for range 4 {
		b = append(b, byte('0'+randInt(10)-1))
	}
	return string(b)
}

// write salva la partita in modo atomico: file temporaneo + rinomina,
// così un'interruzione a metà non corrompe mai il salvataggio.
func (st *Store) write(g *Game) error {
	b, err := json.Marshal(g)
	if err != nil {
		return err
	}
	tmp, err := os.CreateTemp(filepath.Join(st.dir, "games"), g.Code+".*.tmp")
	if err != nil {
		return err
	}
	if _, err := tmp.Write(b); err != nil {
		tmp.Close()
		os.Remove(tmp.Name())
		return err
	}
	if err := tmp.Sync(); err != nil {
		tmp.Close()
		os.Remove(tmp.Name())
		return err
	}
	tmp.Close()
	return os.Rename(tmp.Name(), st.gamePath(g.Code))
}

// Flush salva tutte le partite modificate.
func (st *Store) Flush() {
	st.mu.Lock()
	rooms := make([]*Room, 0, len(st.rooms))
	for _, r := range st.rooms {
		rooms = append(rooms, r)
	}
	st.mu.Unlock()
	for _, r := range rooms {
		r.mu.Lock()
		if r.dirty {
			if err := st.write(r.game); err != nil {
				log.Printf("save %s: %v", r.game.Code, err)
			} else {
				r.dirty = false
			}
		}
		r.mu.Unlock()
	}
}

// AutoSave salva le modifiche ogni secondo, finché stop non viene chiuso.
func (st *Store) AutoSave(stop <-chan struct{}) {
	t := time.NewTicker(time.Second)
	defer t.Stop()
	for {
		select {
		case <-t.C:
			st.Flush()
		case <-stop:
			st.Flush()
			return
		}
	}
}

// ---------- Room: accesso concorrente e invio degli aggiornamenti ----------

// online dice se il giocatore ha almeno una connessione aperta. Richiede r.mu.
func (r *Room) online(id string) bool {
	for c := range r.clients {
		if c.player == id {
			return true
		}
	}
	return false
}

func sse(event string, data any) []byte {
	b, err := json.Marshal(data)
	if err != nil {
		panic(err)
	}
	return []byte("event: " + event + "\ndata: " + string(b) + "\n\n")
}

func (c *Client) send(msg []byte) {
	select {
	case c.out <- msg:
	default: // client troppo lento: il messaggio si perde, ma il prossimo stato completo lo riallinea
	}
}

// broadcastSheet manda la scheda a chi la può vedere e la toglie agli altri. Richiede r.mu.
func (r *Room) broadcastSheet(sh *Sheet) {
	full, gone := sse("sheet", sh), sse("sheet-gone", sh.ID)
	for c := range r.clients {
		if p := r.game.Player(c.player); p != nil && sh.CanSee(p) {
			c.send(full)
		} else {
			c.send(gone)
		}
	}
}

// broadcastState invia a ogni client la propria vista filtrata. Richiede r.mu.
func (r *Room) broadcastState() {
	for c := range r.clients {
		if p := r.game.Player(c.player); p != nil {
			c.send(sse("state", r.game.ViewFor(p, r.online)))
		} else {
			c.send(sse("kicked", true))
		}
	}
}

// Do esegue un'azione e avvisa i client.
func (r *Room) Do(p *Player, a *Action) (Result, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	res, err := r.game.Apply(p, a)
	if err != nil {
		return res, err
	}
	if res.State || res.Chat != nil || len(res.More) > 0 || res.Sheet != nil || res.SheetGone != "" {
		r.dirty = true
	}
	if res.State {
		r.broadcastState()
	}
	if res.Sheet != nil {
		r.broadcastSheet(res.Sheet)
	}
	if res.SheetGone != "" {
		msg := sse("sheet-gone", res.SheetGone)
		for c := range r.clients {
			c.send(msg)
		}
	}
	msgs := res.More
	if res.Chat != nil {
		msgs = append([]*Message{res.Chat}, msgs...)
	}
	for _, m := range msgs {
		msg := sse("chat", m)
		for c := range r.clients {
			if pl := r.game.Player(c.player); pl != nil && m.CanSee(pl) {
				c.send(msg)
			}
		}
	}
	if res.Ruler != nil {
		msg := sse("ruler", res.Ruler)
		for c := range r.clients {
			if c.player != res.Ruler.ID {
				c.send(msg)
			}
		}
	}
	if res.Ping != nil {
		msg := sse("ping", res.Ping)
		for c := range r.clients {
			c.send(msg)
		}
	}
	return res, nil
}

// Attach registra una nuova connessione e le invia stato e chat iniziali.
func (r *Room) Attach(p *Player) *Client {
	r.mu.Lock()
	defer r.mu.Unlock()
	c := &Client{player: p.ID, out: make(chan []byte, 64)}
	wasOnline := r.online(p.ID)
	r.clients[c] = true
	c.send(sse("chat-history", r.game.ChatFor(p)))
	c.send(sse("sheets", r.game.VisibleSheets(p)))
	if wasOnline {
		c.send(sse("state", r.game.ViewFor(p, r.online)))
	} else {
		r.broadcastState() // gli altri vedono che è entrato
	}
	return c
}

func (r *Room) Detach(c *Client) {
	r.mu.Lock()
	defer r.mu.Unlock()
	delete(r.clients, c)
	if !r.online(c.player) {
		r.broadcastState()
	}
}

// With esegue f con la partita bloccata.
func (r *Room) With(f func(g *Game)) {
	r.mu.Lock()
	defer r.mu.Unlock()
	f(r.game)
}

// MarkDirty segnala che la partita va salvata. Richiede r.mu (da usare dentro With).
func (r *Room) MarkDirty() { r.dirty = true }
