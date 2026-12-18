package main

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

// ---------- Esportare e importare una partita ----------
//
// Il file .zip contiene game.json (la partita senza password né chiavi dei
// giocatori) e la cartella img/ con le immagini usate da mappe e token.

const exportVersion = 1

type exportFile struct {
	LVTT    int   `json:"lvtt"` // versione del formato
	Game    *Game `json:"game"`
	HasChat bool  `json:"hasChat"`
}

// export invia la partita come .zip. Solo il master. ?chat=0 la esporta senza chat.
func (s *Server) export(w http.ResponseWriter, r *http.Request) {
	room, p, err := s.auth(r)
	if err != nil {
		fail(w, err)
		return
	}
	if !p.GM {
		fail(w, ErrForbidden)
		return
	}
	withChat := r.URL.Query().Get("chat") != "0"
	var b []byte
	var code string
	images := map[string]bool{}
	room.With(func(g *Game) {
		code = g.Code
		cp := *g
		cp.PassHash, cp.PassSalt = "", ""
		cp.Players = make([]*Player, len(g.Players))
		for i, pl := range g.Players {
			c := *pl
			c.Secret = ""
			cp.Players[i] = &c
		}
		if !withChat {
			cp.Chat = nil
		}
		for _, sc := range g.Scenes {
			if sc.Map.Image != "" {
				images[sc.Map.Image] = true
			}
			for _, t := range sc.Tokens {
				if t.Image != "" {
					images[t.Image] = true
				}
			}
		}
		b, err = json.MarshalIndent(exportFile{LVTT: exportVersion, Game: &cp, HasChat: withChat}, "", " ")
	})
	if err != nil {
		fail(w, err)
		return
	}
	w.Header().Set("Content-Type", "application/zip")
	w.Header().Set("Content-Disposition", `attachment; filename="lightwebvtt-`+code+`.zip"`)
	w.Header().Set("Cache-Control", "no-store")
	z := zip.NewWriter(w)
	f, _ := z.CreateHeader(&zip.FileHeader{Name: "game.json", Method: zip.Deflate, Modified: time.Now()})
	f.Write(b)
	for name := range images {
		data, err := os.ReadFile(filepath.Join(s.store.ImgDir(), name))
		if err != nil {
			continue // immagine sparita dal disco: la partita si apre lo stesso
		}
		// le immagini sono già compresse: si salvano senza ricomprimerle
		f, _ := z.CreateHeader(&zip.FileHeader{Name: "img/" + name, Method: zip.Store, Modified: time.Now()})
		f.Write(data)
	}
	z.Close()
}

// importGame crea una nuova partita da un .zip esportato. Il corpo è il file;
// password del master, nome e chiave di creazione arrivano negli header.
func (s *Server) importGame(w http.ResponseWriter, r *http.Request) {
	if s.createPassword != "" && subtle.ConstantTimeCompare([]byte(r.Header.Get("X-Create-Password")), []byte(s.createPassword)) != 1 {
		fail(w, ErrForbidden)
		return
	}
	password := r.Header.Get("X-Password")
	if len(password) < 4 || len(password) > 200 {
		fail(w, ErrBadInput)
		return
	}
	limit := s.maxUpload*20 + 8<<20 // la partita e tutte le sue immagini
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, limit))
	if err != nil {
		w.WriteHeader(http.StatusRequestEntityTooLarge)
		writeJSON(w, map[string]string{"error": "too_large"})
		return
	}
	zr, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		fail(w, ErrBadInput)
		return
	}
	var ex exportFile
	imgs := map[string][]byte{}
	for _, f := range zr.File {
		if f.UncompressedSize64 > uint64(s.maxUpload)+8<<20 {
			fail(w, ErrBadInput)
			return
		}
		rc, err := f.Open()
		if err != nil {
			fail(w, ErrBadInput)
			return
		}
		b, err := io.ReadAll(io.LimitReader(rc, int64(s.maxUpload)+8<<20+1))
		rc.Close()
		if err != nil {
			fail(w, ErrBadInput)
			return
		}
		switch {
		case f.Name == "game.json":
			if json.Unmarshal(b, &ex) != nil || ex.Game == nil {
				fail(w, ErrBadInput)
				return
			}
		case strings.HasPrefix(f.Name, "img/"):
			name := strings.TrimPrefix(f.Name, "img/")
			// il nome è l'hash del contenuto: si controlla, così nessuno può sostituire un'immagine di un'altra partita
			sum := sha256.Sum256(b)
			if !imageRe.MatchString(name) || hex.EncodeToString(sum[:])+"."+imageExt(b) != name {
				continue
			}
			imgs[name] = b
		}
	}
	if ex.Game == nil {
		fail(w, ErrBadInput)
		return
	}
	g := ex.Game
	if g.System != "" && s.modules.Get(g.System) == nil {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusConflict)
		json.NewEncoder(w).Encode(map[string]string{"error": "module_missing", "system": g.System})
		return
	}
	if err := sanitizeGame(g); err != nil {
		fail(w, err)
		return
	}
	for name, b := range imgs {
		path := filepath.Join(s.store.ImgDir(), name)
		if _, err := os.Stat(path); err == nil {
			continue
		}
		if err := os.WriteFile(path+".tmp", b, 0o644); err != nil {
			fail(w, err)
			return
		}
		if err := os.Rename(path+".tmp", path); err != nil {
			fail(w, err)
			return
		}
	}
	room, gm, err := s.store.Import(g, password, r.Header.Get("X-Name"))
	if err != nil {
		fail(w, err)
		return
	}
	var c credentials
	room.With(func(g *Game) { c = credentials{g.Code, g.Name, gm.ID, gm.Secret, true, gm.Name} })
	log.Printf("game %s imported", c.Code)
	writeJSON(w, c)
}

// sanitizeGame controlla una partita arrivata da un file: limiti, nomi, colori,
// immagini, nebbia. Quello che non va si corregge o si toglie.
func sanitizeGame(g *Game) error {
	g.Name = cleanName(g.Name)
	if g.Name == "" {
		g.Name = "?"
	}
	if len(g.Players) > maxPlayers || len(g.Scenes) > maxScenes || len(g.Sheets) > maxSheets {
		return ErrFull
	}
	ids := map[string]bool{}
	var players []*Player
	gmSeen := false
	for _, p := range g.Players {
		if p == nil || p.ID == "" || ids[p.ID] {
			continue
		}
		p.Name = cleanName(p.Name)
		if p.Name == "" {
			continue
		}
		if !colorRe.MatchString(p.Color) {
			p.Color = palette[0]
		}
		if p.GM {
			if gmSeen {
				p.GM = false
			}
			gmSeen = true
		}
		ids[p.ID] = true
		players = append(players, p)
	}
	if !gmSeen {
		return ErrBadInput
	}
	g.Players = players
	var scenes []*Scene
	for _, sc := range g.Scenes {
		if sc == nil || sc.ID == "" {
			continue
		}
		sc.Name = cleanName(sc.Name)
		if sc.Name == "" {
			sc.Name = "?"
		}
		m := sc.Map
		sc.Map = MapInfo{Cols: defaultCols, Rows: defaultRows, Cell: defaultCell}
		if err := setMap(sc, m); err != nil {
			setMap(sc, MapInfo{Cols: defaultCols, Rows: defaultRows, Cell: defaultCell, Scale: 1.5, Unit: "m"})
		}
		if len(sc.Fog.Cells) != sc.Map.Cols*sc.Map.Rows || strings.Trim(sc.Fog.Cells, "01") != "" {
			sc.Fog.Cells = strings.Repeat("1", sc.Map.Cols*sc.Map.Rows)
		}
		if len(sc.Tokens) > maxTokens {
			sc.Tokens = sc.Tokens[:maxTokens]
		}
		var tokens []*Token
		for _, t := range sc.Tokens {
			if t == nil || t.ID == "" {
				continue
			}
			t.Name = cleanName(t.Name)
			if t.Name == "" {
				t.Name = "Token"
			}
			if !colorRe.MatchString(t.Color) {
				t.Color = palette[0]
			}
			if t.Image != "" && !imageRe.MatchString(t.Image) {
				t.Image = ""
			}
			if t.Owner != "" && !ids[t.Owner] {
				t.Owner = ""
			}
			t.Size = clamp(t.Size, 1, 10)
			t.X = clamp(t.X, 0, max(0, sc.Map.Cols-t.Size))
			t.Y = clamp(t.Y, 0, max(0, sc.Map.Rows-t.Size))
			t.HPMax = clamp(t.HPMax, 0, 999999)
			t.HP = clamp(t.HP, -999999, 999999)
			c, err := cleanConds(t.Conds)
			if err != nil {
				c = nil
			}
			t.Conds = c
			if t.Init != nil {
				v := clamp(*t.Init, -99, 999)
				t.Init = &v
			}
			tokens = append(tokens, t)
		}
		if tokens == nil {
			tokens = []*Token{}
		}
		sc.Tokens = tokens
		if len(sc.Drawings) > maxDrawings {
			sc.Drawings = sc.Drawings[:maxDrawings]
		}
		var draws []*Drawing
		for _, d := range sc.Drawings {
			if d == nil || len(d.Points) < 2 || len(d.Points) > maxPoints || !colorRe.MatchString(d.Color) {
				continue
			}
			if d.Width <= 0 || d.Width > 1 {
				d.Width = 0.08
			}
			draws = append(draws, d)
		}
		if draws == nil {
			draws = []*Drawing{}
		}
		sc.Drawings = draws
		if findToken(sc, sc.Fight.Turn) == nil {
			sc.Fight.Turn = ""
		}
		sc.Fight.Round = clamp(sc.Fight.Round, 0, 100000)
		scenes = append(scenes, sc)
	}
	if len(scenes) == 0 {
		return ErrBadInput
	}
	g.Scenes = scenes
	if g.Scene(g.ActiveScene) == nil {
		g.ActiveScene = scenes[0].ID
	}
	var sheets []*Sheet
	for _, sh := range g.Sheets {
		if sh == nil || sh.ID == "" {
			continue
		}
		sh.Name = cleanName(sh.Name)
		if sh.Owner != "" && !ids[sh.Owner] {
			sh.Owner = ""
		}
		switch sh.Access {
		case "private", "read", "edit":
		default:
			sh.Access = "private"
		}
		size := 0
		for k, v := range sh.Values {
			size += len(k) + len(v)
		}
		if size > maxSheetBytes {
			continue
		}
		if sh.Values == nil {
			sh.Values = map[string]json.RawMessage{}
		}
		sheets = append(sheets, sh)
	}
	g.Sheets = sheets
	if len(g.Chat) > maxChat {
		g.Chat = g.Chat[len(g.Chat)-maxChat:]
	}
	var chat []*Message
	for _, m := range g.Chat {
		if m == nil {
			continue
		}
		m.Author = cleanName(m.Author)
		m.Text = truncate(m.Text, maxTextLen)
		if !colorRe.MatchString(m.Color) {
			m.Color = palette[0]
		}
		chat = append(chat, m)
	}
	g.Chat = chat
	// i nuovi id non devono ripetere quelli che ci sono già
	top := 0
	seen := func(id string) {
		i := len(id)
		for i > 0 && id[i-1] >= '0' && id[i-1] <= '9' {
			i--
		}
		if n, err := strconv.Atoi(id[i:]); err == nil && n > top {
			top = n
		}
	}
	for _, p := range g.Players {
		seen(p.ID)
	}
	for _, sc := range g.Scenes {
		seen(sc.ID)
		for _, t := range sc.Tokens {
			seen(t.ID)
		}
		for _, d := range sc.Drawings {
			seen(d.ID)
		}
	}
	for _, sh := range g.Sheets {
		seen(sh.ID)
	}
	for _, m := range g.Chat {
		seen(m.ID)
	}
	if top > 1<<40 {
		return ErrBadInput
	}
	g.NextID = top + 1
	return nil
}
