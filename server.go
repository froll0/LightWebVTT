package main

import (
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

type Server struct {
	store          *Store
	modules        *Registry
	catalog        *Catalog // store dei moduli (nil o senza URL: disattivato)
	web            fs.FS
	createPassword string // se non vuota, serve per creare nuove partite
	maxUpload      int64
}

func (s *Server) Routes() http.Handler {
	mux := http.NewServeMux()
	files := http.FileServerFS(s.web)

	page := func(name string) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Cache-Control", "no-cache")
			http.ServeFileFS(w, r, s.web, name)
		}
	}
	mux.Handle("GET /{$}", gzipped(page("index.html")))
	mux.Handle("GET /p/{code}", gzipped(page("index.html")))
	mux.Handle("GET /t/{code}", gzipped(page("table.html")))
	mux.Handle("GET /css/", gzipped(noCache(files)))
	mux.Handle("GET /js/", gzipped(noCache(files)))
	mux.Handle("GET /favicon.svg", gzipped(files))
	mux.HandleFunc("GET /img/{file}", s.image)
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) { io.WriteString(w, "ok") })

	mux.HandleFunc("GET /api/info", s.info)
	mux.Handle("GET /api/modules", gzipped(http.HandlerFunc(s.moduleList)))
	mux.Handle("GET /api/modules/{id}", gzipped(http.HandlerFunc(s.module)))
	mux.Handle("GET /api/modules/{id}/search", gzipped(http.HandlerFunc(s.compSearch)))
	mux.Handle("GET /api/modules/{id}/entries/{c}/{entry}", gzipped(http.HandlerFunc(s.compEntry)))
	mux.Handle("GET /admin", gzipped(page("admin.html")))
	mux.Handle("GET /api/admin/modules", gzipped(http.HandlerFunc(s.adminModules)))
	mux.HandleFunc("POST /api/admin/unlock", s.adminUnlock)
	mux.HandleFunc("POST /api/admin/modules", s.adminInstall)
	mux.HandleFunc("DELETE /api/admin/modules/{id}", s.adminRemove)
	mux.Handle("GET /api/admin/store", gzipped(http.HandlerFunc(s.adminStore)))
	mux.HandleFunc("POST /api/admin/store/install", s.adminStoreInstall)
	mux.HandleFunc("POST /api/games", s.create)
	mux.HandleFunc("GET /api/games/{code}", s.gameInfo)
	mux.HandleFunc("POST /api/games/{code}/join", s.join)
	mux.HandleFunc("GET /api/games/{code}/me", s.me)
	mux.HandleFunc("GET /api/games/{code}/events", s.events)
	mux.HandleFunc("POST /api/games/{code}/act", s.act)
	mux.HandleFunc("POST /api/games/{code}/upload", s.upload)
	mux.HandleFunc("GET /api/games/{code}/export", s.export)
	mux.HandleFunc("POST /api/import", s.importGame)
	return securityHeaders(mux)
}

func noCache(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-cache")
		h.ServeHTTP(w, r)
	})
}

// gzipped comprime le risposte per i browser che lo accettano: il codice del
// client e le schede dei moduli scendono a circa un quarto.
func gzipped(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Add("Vary", "Accept-Encoding")
		if !strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") {
			h.ServeHTTP(w, r)
			return
		}
		r.Header.Del("Range") // le parti di un file compresso non avrebbero senso
		g := &gzipWriter{ResponseWriter: w}
		defer g.close()
		h.ServeHTTP(g, r)
	})
}

var gzipPool = sync.Pool{New: func() any { w, _ := gzip.NewWriterLevel(io.Discard, gzip.BestCompression); return w }}

type gzipWriter struct {
	http.ResponseWriter
	gz          *gzip.Writer
	wroteHeader bool
}

func (g *gzipWriter) WriteHeader(code int) {
	if g.wroteHeader {
		return
	}
	g.wroteHeader = true
	h := g.Header()
	// solo le risposte con un corpo: non i 304 né gli errori brevi
	if code == http.StatusOK && h.Get("Content-Encoding") == "" {
		h.Set("Content-Encoding", "gzip")
		h.Del("Content-Length")
		g.gz = gzipPool.Get().(*gzip.Writer)
		g.gz.Reset(g.ResponseWriter)
	}
	g.ResponseWriter.WriteHeader(code)
}

func (g *gzipWriter) Write(b []byte) (int, error) {
	if !g.wroteHeader {
		g.WriteHeader(http.StatusOK)
	}
	if g.gz != nil {
		return g.gz.Write(b)
	}
	return g.ResponseWriter.Write(b)
}

func (g *gzipWriter) close() {
	if g.gz != nil {
		g.gz.Close()
		gzipPool.Put(g.gz)
	}
}

func securityHeaders(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Security-Policy", "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'self'")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "same-origin")
		h.ServeHTTP(w, r)
	})
}

// ---------- utilità ----------

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(v)
}

// fail risponde con un codice d'errore che il client traduce nella lingua dell'utente.
func fail(w http.ResponseWriter, err error) {
	code, status := "error", http.StatusInternalServerError
	switch {
	case errors.Is(err, ErrNotFound):
		code, status = "not_found", http.StatusNotFound
	case errors.Is(err, ErrForbidden):
		code, status = "forbidden", http.StatusForbidden
	case errors.Is(err, ErrNameInUse):
		code, status = "name_in_use", http.StatusConflict
	case errors.Is(err, ErrFull):
		code, status = "limit", http.StatusConflict
	case errors.Is(err, errBadRoll):
		code, status = "bad_roll", http.StatusBadRequest
	case errors.Is(err, ErrBadInput):
		code, status = "bad_input", http.StatusBadRequest
	default:
		log.Printf("error: %v", err)
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(map[string]string{"error": code})
}

func readJSON(r *http.Request, v any) error {
	r.Body = http.MaxBytesReader(nil, r.Body, 1<<20)
	if err := json.NewDecoder(r.Body).Decode(v); err != nil {
		return ErrBadInput
	}
	return nil
}

// auth trova il giocatore dalle credenziali della richiesta.
func (s *Server) auth(r *http.Request) (*Room, *Player, error) {
	room, err := s.store.Get(r.PathValue("code"))
	if err != nil {
		return nil, nil, err
	}
	id, secret := r.Header.Get("X-Player"), r.Header.Get("X-Secret")
	if id == "" {
		id, secret = r.URL.Query().Get("pid"), r.URL.Query().Get("secret")
	}
	var p *Player
	room.With(func(g *Game) { p = g.Auth(id, secret) })
	if p == nil {
		return nil, nil, ErrForbidden
	}
	return room, p, nil
}

// ---------- API ----------

func (s *Server) info(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, map[string]any{"version": version, "createLocked": s.createPassword != ""})
}

// moduleList elenca i sistemi di gioco installati (per la creazione di una partita).
func (s *Server) moduleList(w http.ResponseWriter, r *http.Request) {
	out := []map[string]any{}
	for _, m := range s.modules.List() {
		out = append(out, map[string]any{"id": m.ID, "name": m.Name, "description": m.Description,
			"version": m.Version, "license": m.License, "authors": m.Authors, "languages": m.Languages, "builtin": m.Builtin})
	}
	writeJSON(w, out)
}

// module invia la definizione completa di un modulo: schede e testi.
func (s *Server) module(w http.ResponseWriter, r *http.Request) {
	m := s.modules.Get(r.PathValue("id"))
	if m == nil {
		fail(w, ErrNotFound)
		return
	}
	w.Header().Set("ETag", m.etag)
	w.Header().Set("Cache-Control", "no-cache")
	if r.Header.Get("If-None-Match") == m.etag {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Write(m.payload)
}

// compSearch cerca nel compendio: ?q=testo&c=raccolta&tag=etichetta. Restituisce solo nomi e riassunti.
func (s *Server) compSearch(w http.ResponseWriter, r *http.Request) {
	m := s.modules.Get(r.PathValue("id"))
	if m == nil {
		fail(w, ErrNotFound)
		return
	}
	q := r.URL.Query()
	if len(q.Get("q")) > 100 {
		fail(w, ErrBadInput)
		return
	}
	res, more := m.Search(q.Get("c"), q.Get("q"), q.Get("tag"), q.Get("lang"))
	if res == nil {
		res = []CompResult{}
	}
	w.Header().Set("Cache-Control", "no-cache")
	writeJSON(w, map[string]any{"results": res, "more": more})
}

// compEntry invia una voce del compendio.
func (s *Server) compEntry(w http.ResponseWriter, r *http.Request) {
	m := s.modules.Get(r.PathValue("id"))
	if m == nil {
		fail(w, ErrNotFound)
		return
	}
	b := m.Entry(r.PathValue("c"), r.PathValue("entry"))
	if b == nil {
		fail(w, ErrNotFound)
		return
	}
	// le voci cambiano solo con il modulo: si possono tenere finché il modulo è lo stesso
	w.Header().Set("ETag", m.etag)
	w.Header().Set("Cache-Control", "no-cache")
	if r.Header.Get("If-None-Match") == m.etag {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Write(b)
}

type credentials struct {
	Code   string `json:"code"`
	Game   string `json:"game"`
	Player string `json:"pid"`
	Secret string `json:"secret"`
	GM     bool   `json:"gm"`
	Name   string `json:"name"`
}

func (s *Server) create(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Name           string `json:"name"`
		Password       string `json:"password"`
		GMName         string `json:"gmName"`
		CreatePassword string `json:"createPassword"`
		Scene          string `json:"scene"`  // nome della prima scena, nella lingua di chi crea
		System         string `json:"system"` // id del modulo, vuoto = nessun sistema
	}
	if err := readJSON(r, &req); err != nil {
		fail(w, err)
		return
	}
	if s.createPassword != "" && req.CreatePassword != s.createPassword {
		fail(w, ErrForbidden)
		return
	}
	if cleanName(req.Name) == "" || len(req.Password) < 4 || len(req.Password) > 200 {
		fail(w, ErrBadInput)
		return
	}
	var mod *Module
	if req.System != "" {
		if mod = s.modules.Get(req.System); mod == nil {
			fail(w, ErrBadInput)
			return
		}
	}
	room, gm, err := s.store.Create(req.Name, req.Password, req.GMName, req.Scene, mod)
	if err != nil {
		fail(w, err)
		return
	}
	var c credentials
	room.With(func(g *Game) {
		c = credentials{g.Code, g.Name, gm.ID, gm.Secret, true, gm.Name}
	})
	log.Printf("game %s created", c.Code)
	writeJSON(w, c)
}

func (s *Server) gameInfo(w http.ResponseWriter, r *http.Request) {
	room, err := s.store.Get(r.PathValue("code"))
	if err != nil {
		fail(w, err)
		return
	}
	var name, code string
	room.With(func(g *Game) { name, code = g.Name, g.Code })
	writeJSON(w, map[string]string{"code": code, "name": name})
}

func (s *Server) join(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Name     string `json:"name"`
		Password string `json:"password"`
	}
	if err := readJSON(r, &req); err != nil {
		fail(w, err)
		return
	}
	room, err := s.store.Get(r.PathValue("code"))
	if err != nil {
		fail(w, err)
		return
	}
	if req.Password != "" {
		time.Sleep(300 * time.Millisecond) // rallenta i tentativi di indovinare la password
	}
	var c credentials
	room.With(func(g *Game) {
		var p *Player
		p, err = g.Join(req.Name, req.Password, room.online)
		if err == nil {
			room.MarkDirty()
			c = credentials{g.Code, g.Name, p.ID, p.Secret, p.GM, p.Name}
		}
	})
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, c)
}

// me verifica che le credenziali siano ancora valide.
func (s *Server) me(w http.ResponseWriter, r *http.Request) {
	_, p, err := s.auth(r)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, map[string]any{"pid": p.ID, "gm": p.GM})
}

func (s *Server) act(w http.ResponseWriter, r *http.Request) {
	room, p, err := s.auth(r)
	if err != nil {
		fail(w, err)
		return
	}
	var a Action
	if err := readJSON(r, &a); err != nil {
		fail(w, err)
		return
	}
	res, err := room.Do(p, &a)
	if err != nil {
		fail(w, err)
		return
	}
	out := map[string]any{"ok": true}
	if (a.Type == "sheet.add" || a.Type == "comp.place") && res.Sheet != nil {
		out["id"] = res.Sheet.ID
	}
	if a.Type == "token.add" {
		out["id"] = res.TokenID
	}
	writeJSON(w, out)
}

// events tiene aperta una connessione Server-Sent Events con il giocatore.
func (s *Server) events(w http.ResponseWriter, r *http.Request) {
	room, p, err := s.auth(r)
	if err != nil {
		fail(w, err)
		return
	}
	flusher, ok := w.(http.Flusher)
	if !ok {
		fail(w, errors.New("streaming unsupported"))
		return
	}
	h := w.Header()
	h.Set("Content-Type", "text/event-stream")
	h.Set("Cache-Control", "no-cache")
	h.Set("X-Accel-Buffering", "no") // per chi usa nginx davanti
	w.WriteHeader(http.StatusOK)
	io.WriteString(w, "retry: 2000\n\n")
	flusher.Flush()

	c := room.Attach(p)
	defer room.Detach(c)
	heartbeat := time.NewTicker(25 * time.Second)
	defer heartbeat.Stop()
	for {
		select {
		case msg := <-c.out:
			if _, err := w.Write(msg); err != nil {
				return
			}
			flusher.Flush()
			if bytes.HasPrefix(msg, []byte("event: kicked")) {
				return
			}
		case <-heartbeat.C:
			if _, err := io.WriteString(w, ": ping\n\n"); err != nil {
				return
			}
			flusher.Flush()
		case <-r.Context().Done():
			return
		}
	}
}

// upload salva un'immagine (mappa o token). Il nome del file è l'hash del
// contenuto: la stessa immagine caricata due volte occupa spazio una volta sola.
func (s *Server) upload(w http.ResponseWriter, r *http.Request) {
	_, p, err := s.auth(r)
	if err != nil {
		fail(w, err)
		return
	}
	if !p.GM {
		fail(w, ErrForbidden)
		return
	}
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, s.maxUpload))
	if err != nil {
		w.WriteHeader(http.StatusRequestEntityTooLarge)
		writeJSON(w, map[string]string{"error": "too_large"})
		return
	}
	ext := imageExt(data)
	if ext == "" {
		fail(w, ErrBadInput)
		return
	}
	sum := sha256.Sum256(data)
	name := hex.EncodeToString(sum[:]) + "." + ext
	path := filepath.Join(s.store.ImgDir(), name)
	if _, err := os.Stat(path); err != nil {
		tmp := path + ".tmp"
		if err := os.WriteFile(tmp, data, 0o644); err != nil {
			fail(w, err)
			return
		}
		if err := os.Rename(tmp, path); err != nil {
			fail(w, err)
			return
		}
	}
	writeJSON(w, map[string]string{"file": name})
}

func imageExt(b []byte) string {
	switch {
	case bytes.HasPrefix(b, []byte("\x89PNG\r\n\x1a\n")):
		return "png"
	case bytes.HasPrefix(b, []byte("\xff\xd8\xff")):
		return "jpg"
	case bytes.HasPrefix(b, []byte("GIF87a")), bytes.HasPrefix(b, []byte("GIF89a")):
		return "gif"
	case len(b) > 12 && string(b[0:4]) == "RIFF" && string(b[8:12]) == "WEBP":
		return "webp"
	}
	return ""
}

func (s *Server) image(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("file")
	if !imageRe.MatchString(name) {
		http.NotFound(w, r)
		return
	}
	types := map[string]string{"png": "image/png", "jpg": "image/jpeg", "gif": "image/gif", "webp": "image/webp"}
	w.Header().Set("Content-Type", types[name[strings.LastIndexByte(name, '.')+1:]])
	w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	http.ServeFile(w, r, filepath.Join(s.store.ImgDir(), name))
}
