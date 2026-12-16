package main

import (
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha512"
	"crypto/subtle"
	"encoding/hex"
	"errors"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// ---------- Modello dei dati (salvato così com'è nel file JSON della partita) ----------

type Game struct {
	Code        string     `json:"code"`
	Name        string     `json:"name"`
	PassHash    string     `json:"passHash"`
	PassSalt    string     `json:"passSalt"`
	ActiveScene string     `json:"activeScene"`
	Players     []*Player  `json:"players"`
	Scenes      []*Scene   `json:"scenes"`
	Chat        []*Message `json:"chat"`
	NextID      int        `json:"nextId"`
	Created     int64      `json:"created"`
	Updated     int64      `json:"updated"`
}

type Player struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Color  string `json:"color"`
	GM     bool   `json:"gm"`
	Secret string `json:"secret"` // mai inviato agli altri client
}

type Scene struct {
	ID       string     `json:"id"`
	Name     string     `json:"name"`
	Map      MapInfo    `json:"map"`
	Tokens   []*Token   `json:"tokens"`
	Fog      Fog        `json:"fog"`
	Drawings []*Drawing `json:"drawings"`
}

// MapInfo descrive l'immagine di sfondo e la griglia. Tutte le coordinate
// di token, nebbia e disegni sono in caselle, non in pixel.
type MapInfo struct {
	Image string  `json:"image"` // nome del file in /img/, vuoto = nessuna immagine
	ImgW  int     `json:"imgW"`  // dimensioni dell'immagine in pixel
	ImgH  int     `json:"imgH"`
	Cell  int     `json:"cell"` // lato della casella in pixel dell'immagine
	OffX  int     `json:"offX"` // spostamento della griglia rispetto all'immagine (px)
	OffY  int     `json:"offY"`
	Cols  int     `json:"cols"` // dimensioni della mappa in caselle
	Rows  int     `json:"rows"`
	Scale float64 `json:"scale"` // distanza rappresentata da una casella
	Unit  string  `json:"unit"`  // unità di misura, es. "m" o "ft"
}

type Token struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Color  string `json:"color"`
	Image  string `json:"image,omitempty"`
	X      int    `json:"x"`
	Y      int    `json:"y"`
	Size   int    `json:"size"`
	HP     int    `json:"hp"`
	HPMax  int    `json:"hpMax"`
	Owner  string `json:"owner,omitempty"` // id del giocatore che può muoverlo
	Hidden bool   `json:"hidden"`
}

// Fog è la nebbia di guerra: una stringa di '0'/'1' lunga Cols*Rows ('1' = coperto).
type Fog struct {
	On    bool   `json:"on"`
	Cells string `json:"cells"`
}

type Drawing struct {
	ID     string       `json:"id"`
	Author string       `json:"author"`
	Color  string       `json:"color"`
	Width  float64      `json:"width"`
	Points [][2]float64 `json:"points"`
}

type Message struct {
	ID       string `json:"id"`
	Time     int64  `json:"time"`
	AuthorID string `json:"authorId"`
	Author   string `json:"author"`
	Color    string `json:"color"`
	Text     string `json:"text,omitempty"`
	Roll     *Roll  `json:"roll,omitempty"`
	Secret   bool   `json:"secret,omitempty"` // visibile solo al master e all'autore
}

// ---------- Limiti ----------

const (
	maxNameLen     = 60
	maxTextLen     = 1000
	maxChat        = 300
	maxPlayers     = 40
	maxScenes      = 50
	maxTokens      = 500
	maxDrawings    = 500
	maxPoints      = 2000
	maxCols        = 300
	defaultCols    = 30
	defaultRows    = 20
	defaultCell    = 70
	chatHistoryOut = 100
)

var (
	ErrForbidden = errors.New("forbidden")
	ErrNotFound  = errors.New("not found")
	ErrBadInput  = errors.New("bad input")
	ErrNameInUse = errors.New("name in use")
	ErrFull      = errors.New("limit reached")
)

var colorRe = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)
var imageRe = regexp.MustCompile(`^[0-9a-f]{64}\.(png|jpg|webp|gif)$`)

var palette = []string{"#5cb85c", "#5b9bd5", "#e5534b", "#9b7fc4", "#e58a3a", "#3bb3a8", "#d16ba5", "#c9bc9c", "#8fa33a", "#6d8ec7"}

const gmColor = "#f0b429"

func now() int64 { return time.Now().Unix() }

func randomHex(n int) string {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	return hex.EncodeToString(b)
}

func hashPassword(pw, salt string) string {
	k, err := pbkdf2.Key(sha512.New, pw, []byte(salt), 210_000, 32)
	if err != nil {
		panic(err)
	}
	return hex.EncodeToString(k)
}

func cleanName(s string) string {
	s = strings.Join(strings.Fields(s), " ")
	return truncate(s, maxNameLen)
}

// NewGame crea una partita con una prima scena vuota e il master come primo giocatore.
func NewGame(code, name, password, gmName string) (*Game, *Player) {
	g := &Game{Code: code, Name: cleanName(name), Created: now(), Updated: now()}
	if g.Name == "" {
		g.Name = code
	}
	g.PassSalt = randomHex(16)
	g.PassHash = hashPassword(password, g.PassSalt)
	gm := &Player{ID: g.newID("p"), Name: cleanName(gmName), Color: gmColor, GM: true, Secret: randomHex(24)}
	if gm.Name == "" {
		gm.Name = "Master"
	}
	g.Players = append(g.Players, gm)
	s := g.newScene("1")
	g.Scenes = append(g.Scenes, s)
	g.ActiveScene = s.ID
	return g, gm
}

func (g *Game) newID(prefix string) string {
	g.NextID++
	return prefix + strconv.Itoa(g.NextID)
}

func (g *Game) newScene(name string) *Scene {
	s := &Scene{ID: g.newID("s"), Name: cleanName(name), Tokens: []*Token{}, Drawings: []*Drawing{}}
	s.Map = MapInfo{Cell: defaultCell, Cols: defaultCols, Rows: defaultRows, Scale: 1.5, Unit: "m"}
	s.Fog.Cells = strings.Repeat("1", defaultCols*defaultRows)
	return s
}

func (g *Game) CheckPassword(pw string) bool {
	return subtle.ConstantTimeCompare([]byte(hashPassword(pw, g.PassSalt)), []byte(g.PassHash)) == 1
}

func (g *Game) Player(id string) *Player {
	for _, p := range g.Players {
		if p.ID == id {
			return p
		}
	}
	return nil
}

// Auth restituisce il giocatore se id e segreto corrispondono.
func (g *Game) Auth(id, secret string) *Player {
	p := g.Player(id)
	if p == nil || subtle.ConstantTimeCompare([]byte(p.Secret), []byte(secret)) != 1 {
		return nil
	}
	return p
}

func (g *Game) Scene(id string) *Scene {
	for _, s := range g.Scenes {
		if s.ID == id {
			return s
		}
	}
	return nil
}

func (g *Game) Active() *Scene {
	if s := g.Scene(g.ActiveScene); s != nil {
		return s
	}
	return g.Scenes[0]
}

func (g *Game) GM() *Player {
	for _, p := range g.Players {
		if p.GM {
			return p
		}
	}
	return nil
}

// Join fa entrare un giocatore. Se esiste già un giocatore con quel nome e non è
// connesso, il nuovo browser ne prende il posto (utile per cambiare PC).
// Con la password del master si entra come master.
func (g *Game) Join(name, password string, online func(id string) bool) (*Player, error) {
	if password != "" {
		if !g.CheckPassword(password) {
			return nil, ErrForbidden
		}
		return g.GM(), nil
	}
	name = cleanName(name)
	if name == "" {
		return nil, ErrBadInput
	}
	for _, p := range g.Players {
		if strings.EqualFold(p.Name, name) {
			if p.GM || online(p.ID) {
				return nil, ErrNameInUse
			}
			return p, nil
		}
	}
	if len(g.Players) >= maxPlayers {
		return nil, ErrFull
	}
	used := map[string]bool{}
	for _, p := range g.Players {
		used[p.Color] = true
	}
	color := palette[len(g.Players)%len(palette)]
	for _, c := range palette {
		if !used[c] {
			color = c
			break
		}
	}
	p := &Player{ID: g.newID("p"), Name: name, Color: color, Secret: randomHex(24)}
	g.Players = append(g.Players, p)
	return p, nil
}

// ---------- Azioni ----------

// Action è un comando inviato da un client. Solo i campi pertinenti al tipo sono usati.
type Action struct {
	Type   string       `json:"type"`
	ID     string       `json:"id"`
	Name   *string      `json:"name"`
	Text   string       `json:"text"`
	Color  *string      `json:"color"`
	Image  *string      `json:"image"`
	X      *int         `json:"x"`
	Y      *int         `json:"y"`
	W      int          `json:"w"`
	H      int          `json:"h"`
	Size   *int         `json:"size"`
	HP     *int         `json:"hp"`
	HPMax  *int         `json:"hpMax"`
	Owner  *string      `json:"owner"`
	Hidden *bool        `json:"hidden"`
	Cover  bool         `json:"cover"`
	On     *bool        `json:"on"`
	Points [][2]float64 `json:"points"`
	Width  float64      `json:"width"`
	Map    *MapInfo     `json:"map"`
	PX     float64      `json:"px"`
	PY     float64      `json:"py"`
}

// Result dice al server cosa inviare ai client dopo un'azione.
type Result struct {
	State bool     // lo stato è cambiato: rinviarlo a tutti
	Chat  *Message // nuovo messaggio in chat
	Ping  *Ping    // segnale effimero
}

type Ping struct {
	X     float64 `json:"x"`
	Y     float64 `json:"y"`
	Color string  `json:"color"`
	Name  string  `json:"name"`
}

// Apply esegue un'azione del giocatore p sulla partita, controllando i permessi.
func (g *Game) Apply(p *Player, a *Action) (Result, error) {
	gmOnly := func() error {
		if !p.GM {
			return ErrForbidden
		}
		return nil
	}
	s := g.Active()
	var res Result
	switch a.Type {

	case "chat":
		m, err := g.chat(p, a.Text)
		if err != nil {
			return res, err
		}
		return Result{Chat: m}, nil

	case "ping":
		return Result{Ping: &Ping{X: a.PX, Y: a.PY, Color: p.Color, Name: p.Name}}, nil

	case "player.update":
		if a.Name != nil {
			n := cleanName(*a.Name)
			if n == "" {
				return res, ErrBadInput
			}
			for _, o := range g.Players {
				if o != p && strings.EqualFold(o.Name, n) {
					return res, ErrNameInUse
				}
			}
			p.Name = n
		}
		if a.Color != nil {
			if !colorRe.MatchString(*a.Color) {
				return res, ErrBadInput
			}
			p.Color = *a.Color
		}

	case "player.kick":
		if err := gmOnly(); err != nil {
			return res, err
		}
		for i, o := range g.Players {
			if o.ID == a.ID && !o.GM {
				g.Players = append(g.Players[:i], g.Players[i+1:]...)
				for _, sc := range g.Scenes {
					for _, t := range sc.Tokens {
						if t.Owner == o.ID {
							t.Owner = ""
						}
					}
				}
				break
			}
		}

	case "game.rename":
		if err := gmOnly(); err != nil {
			return res, err
		}
		if a.Name == nil || cleanName(*a.Name) == "" {
			return res, ErrBadInput
		}
		g.Name = cleanName(*a.Name)

	// --- scene ---
	case "scene.add":
		if err := gmOnly(); err != nil {
			return res, err
		}
		if len(g.Scenes) >= maxScenes {
			return res, ErrFull
		}
		name := strconv.Itoa(len(g.Scenes) + 1)
		if a.Name != nil && cleanName(*a.Name) != "" {
			name = cleanName(*a.Name)
		}
		ns := g.newScene(name)
		g.Scenes = append(g.Scenes, ns)
		g.ActiveScene = ns.ID
	case "scene.switch":
		if err := gmOnly(); err != nil {
			return res, err
		}
		if g.Scene(a.ID) == nil {
			return res, ErrNotFound
		}
		g.ActiveScene = a.ID
	case "scene.rename":
		if err := gmOnly(); err != nil {
			return res, err
		}
		sc := g.Scene(a.ID)
		if sc == nil || a.Name == nil || cleanName(*a.Name) == "" {
			return res, ErrBadInput
		}
		sc.Name = cleanName(*a.Name)
	case "scene.delete":
		if err := gmOnly(); err != nil {
			return res, err
		}
		if len(g.Scenes) < 2 {
			return res, ErrBadInput
		}
		for i, sc := range g.Scenes {
			if sc.ID == a.ID {
				g.Scenes = append(g.Scenes[:i], g.Scenes[i+1:]...)
				break
			}
		}
		if g.Scene(g.ActiveScene) == nil {
			g.ActiveScene = g.Scenes[0].ID
		}
	case "scene.map":
		if err := gmOnly(); err != nil {
			return res, err
		}
		if a.Map == nil {
			return res, ErrBadInput
		}
		if err := setMap(s, *a.Map); err != nil {
			return res, err
		}

	// --- token ---
	case "token.add":
		if err := gmOnly(); err != nil {
			return res, err
		}
		if len(s.Tokens) >= maxTokens {
			return res, ErrFull
		}
		t := &Token{ID: g.newID("t"), Name: "Token", Color: palette[len(s.Tokens)%len(palette)], Size: 1}
		if err := g.editToken(s, t, a, true); err != nil {
			return res, err
		}
		s.Tokens = append(s.Tokens, t)
	case "token.update":
		t := findToken(s, a.ID)
		if t == nil {
			return res, ErrNotFound
		}
		if !p.GM {
			if t.Owner != p.ID {
				return res, ErrForbidden
			}
			// il giocatore può cambiare solo posizione e punti ferita del proprio token
			a = &Action{X: a.X, Y: a.Y, HP: a.HP}
		}
		if err := g.editToken(s, t, a, p.GM); err != nil {
			return res, err
		}
	case "token.delete":
		if err := gmOnly(); err != nil {
			return res, err
		}
		for i, t := range s.Tokens {
			if t.ID == a.ID {
				s.Tokens = append(s.Tokens[:i], s.Tokens[i+1:]...)
				break
			}
		}

	// --- nebbia ---
	case "fog.rect":
		if err := gmOnly(); err != nil {
			return res, err
		}
		if a.X == nil || a.Y == nil {
			return res, ErrBadInput
		}
		fogRect(s, *a.X, *a.Y, a.W, a.H, a.Cover)
	case "fog.all":
		if err := gmOnly(); err != nil {
			return res, err
		}
		c := "0"
		if a.Cover {
			c = "1"
		}
		s.Fog.Cells = strings.Repeat(c, s.Map.Cols*s.Map.Rows)
	case "fog.toggle":
		if err := gmOnly(); err != nil {
			return res, err
		}
		if a.On == nil {
			return res, ErrBadInput
		}
		s.Fog.On = *a.On

	// --- disegni ---
	case "draw.add":
		if len(s.Drawings) >= maxDrawings {
			return res, ErrFull
		}
		if len(a.Points) < 2 || len(a.Points) > maxPoints {
			return res, ErrBadInput
		}
		w := a.Width
		if w <= 0 || w > 1 {
			w = 0.08
		}
		pts := make([][2]float64, len(a.Points))
		for i, pt := range a.Points {
			pts[i] = [2]float64{round2(pt[0]), round2(pt[1])}
		}
		s.Drawings = append(s.Drawings, &Drawing{ID: g.newID("d"), Author: p.ID, Color: p.Color, Width: w, Points: pts})
	case "draw.delete":
		for i, d := range s.Drawings {
			if d.ID == a.ID {
				if !p.GM && d.Author != p.ID {
					return res, ErrForbidden
				}
				s.Drawings = append(s.Drawings[:i], s.Drawings[i+1:]...)
				break
			}
		}
	case "draw.clear":
		// il master cancella tutto, il giocatore solo i propri disegni
		kept := s.Drawings[:0]
		for _, d := range s.Drawings {
			if !p.GM && d.Author != p.ID {
				kept = append(kept, d)
			}
		}
		s.Drawings = kept

	default:
		return res, ErrBadInput
	}
	g.Updated = now()
	return Result{State: true}, nil
}

func round2(f float64) float64 {
	return float64(int(f*100+0.5*sign(f))) / 100
}

func sign(f float64) float64 {
	if f < 0 {
		return -1
	}
	return 1
}

func findToken(s *Scene, id string) *Token {
	for _, t := range s.Tokens {
		if t.ID == id {
			return t
		}
	}
	return nil
}

func clamp(v, lo, hi int) int {
	if v < lo {
		return lo
	}
	if v > hi {
		return hi
	}
	return v
}

func (g *Game) editToken(s *Scene, t *Token, a *Action, gm bool) error {
	if a.Name != nil {
		if n := cleanName(*a.Name); n != "" {
			t.Name = n
		}
	}
	if a.Color != nil {
		if !colorRe.MatchString(*a.Color) {
			return ErrBadInput
		}
		t.Color = *a.Color
	}
	if a.Image != nil {
		if *a.Image != "" && !imageRe.MatchString(*a.Image) {
			return ErrBadInput
		}
		t.Image = *a.Image
	}
	if a.Size != nil {
		t.Size = clamp(*a.Size, 1, 10)
	}
	if a.X != nil {
		t.X = clamp(*a.X, 0, max(0, s.Map.Cols-t.Size))
	}
	if a.Y != nil {
		t.Y = clamp(*a.Y, 0, max(0, s.Map.Rows-t.Size))
	}
	if a.HPMax != nil {
		t.HPMax = clamp(*a.HPMax, 0, 999999)
	}
	if a.HP != nil {
		t.HP = clamp(*a.HP, -999999, 999999)
	}
	if a.Owner != nil {
		if *a.Owner != "" && g.Player(*a.Owner) == nil {
			return ErrBadInput
		}
		t.Owner = *a.Owner
	}
	if a.Hidden != nil {
		t.Hidden = *a.Hidden
	}
	return nil
}

func setMap(s *Scene, m MapInfo) error {
	if m.Image != "" && !imageRe.MatchString(m.Image) {
		return ErrBadInput
	}
	if m.Cell < 10 || m.Cell > 1000 || m.ImgW < 0 || m.ImgH < 0 || m.ImgW > 20000 || m.ImgH > 20000 {
		return ErrBadInput
	}
	m.OffX = clamp(m.OffX, -m.Cell, m.Cell)
	m.OffY = clamp(m.OffY, -m.Cell, m.Cell)
	if m.Image != "" && m.ImgW > 0 && m.ImgH > 0 {
		m.Cols = (m.ImgW - m.OffX + m.Cell - 1) / m.Cell
		m.Rows = (m.ImgH - m.OffY + m.Cell - 1) / m.Cell
	}
	if m.Cols < 1 || m.Rows < 1 || m.Cols > maxCols || m.Rows > maxCols {
		return ErrBadInput
	}
	if m.Scale <= 0 || m.Scale > 10000 {
		m.Scale = 1.5
	}
	m.Unit = truncate(strings.TrimSpace(m.Unit), 8)
	if m.Unit == "" {
		m.Unit = "m"
	}
	if m.Cols != s.Map.Cols || m.Rows != s.Map.Rows {
		// cambiano le dimensioni: la nebbia ricomincia tutta coperta
		s.Fog.Cells = strings.Repeat("1", m.Cols*m.Rows)
	}
	s.Map = m
	for _, t := range s.Tokens {
		t.X = clamp(t.X, 0, max(0, m.Cols-t.Size))
		t.Y = clamp(t.Y, 0, max(0, m.Rows-t.Size))
	}
	return nil
}

func fogRect(s *Scene, x, y, w, h int, cover bool) {
	cols, rows := s.Map.Cols, s.Map.Rows
	if len(s.Fog.Cells) != cols*rows {
		s.Fog.Cells = strings.Repeat("1", cols*rows)
	}
	b := []byte(s.Fog.Cells)
	c := byte('0')
	if cover {
		c = '1'
	}
	for j := max(0, y); j < min(rows, y+h); j++ {
		for i := max(0, x); i < min(cols, x+w); i++ {
			b[j*cols+i] = c
		}
	}
	s.Fog.Cells = string(b)
}

// fogged dice se tutte le caselle occupate dal token sono coperte dalla nebbia.
func fogged(s *Scene, t *Token) bool {
	if !s.Fog.On || len(s.Fog.Cells) != s.Map.Cols*s.Map.Rows {
		return false
	}
	for j := t.Y; j < t.Y+t.Size && j < s.Map.Rows; j++ {
		for i := t.X; i < t.X+t.Size && i < s.Map.Cols; i++ {
			if s.Fog.Cells[j*s.Map.Cols+i] == '0' {
				return false
			}
		}
	}
	return true
}

func (g *Game) chat(p *Player, text string) (*Message, error) {
	text = strings.TrimSpace(text)
	if text == "" {
		return nil, ErrBadInput
	}
	m := &Message{ID: g.newID("m"), Time: now(), AuthorID: p.ID, Author: p.Name, Color: p.Color}
	cmd, rest, _ := strings.Cut(text, " ")
	switch strings.ToLower(cmd) {
	case "/r", "/roll":
		r, err := ParseRoll(rest)
		if err != nil {
			return nil, err
		}
		m.Roll = r
	case "/gr", "/gmroll":
		r, err := ParseRoll(rest)
		if err != nil {
			return nil, err
		}
		m.Roll = r
		m.Secret = true
	default:
		m.Text = truncate(text, maxTextLen)
	}
	g.Chat = append(g.Chat, m)
	if len(g.Chat) > maxChat {
		g.Chat = append([]*Message(nil), g.Chat[len(g.Chat)-maxChat:]...)
	}
	g.Updated = now()
	return m, nil
}

// CanSee dice se il giocatore p può vedere il messaggio m.
func (m *Message) CanSee(p *Player) bool {
	return !m.Secret || p.GM || m.AuthorID == p.ID
}

// ---------- Vista filtrata per ciascun giocatore ----------

type PlayerView struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Color  string `json:"color"`
	GM     bool   `json:"gm"`
	Online bool   `json:"online"`
}

type SceneRef struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type View struct {
	Code    string       `json:"code"`
	Name    string       `json:"name"`
	Me      string       `json:"me"`
	GM      bool         `json:"gm"`
	Players []PlayerView `json:"players"`
	Scenes  []SceneRef   `json:"scenes,omitempty"` // solo per il master
	Scene   *Scene       `json:"scene"`
}

// ViewFor costruisce lo stato che il giocatore p ha il diritto di vedere:
// i giocatori non ricevono i token nascosti né quelli sotto la nebbia.
func (g *Game) ViewFor(p *Player, online func(string) bool) *View {
	v := &View{Code: g.Code, Name: g.Name, Me: p.ID, GM: p.GM}
	for _, o := range g.Players {
		v.Players = append(v.Players, PlayerView{o.ID, o.Name, o.Color, o.GM, online(o.ID)})
	}
	s := g.Active()
	if p.GM {
		for _, sc := range g.Scenes {
			v.Scenes = append(v.Scenes, SceneRef{sc.ID, sc.Name})
		}
		v.Scene = s
		return v
	}
	cp := *s
	cp.Tokens = make([]*Token, 0, len(s.Tokens))
	for _, t := range s.Tokens {
		if t.Hidden || (t.Owner != p.ID && fogged(s, t)) {
			continue
		}
		cp.Tokens = append(cp.Tokens, t)
	}
	v.Scene = &cp
	return v
}

// ChatFor restituisce gli ultimi messaggi visibili al giocatore.
func (g *Game) ChatFor(p *Player) []*Message {
	out := []*Message{}
	for _, m := range g.Chat {
		if m.CanSee(p) {
			out = append(out, m)
		}
	}
	if len(out) > chatHistoryOut {
		out = out[len(out)-chatHistoryOut:]
	}
	return out
}
