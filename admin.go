package main

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"
	"time"
)

// Pagina "Moduli del server": elenco dei moduli, installazione da .zip,
// aggiornamento e rimozione, a server acceso. Per cambiare qualcosa serve la
// password per creare partite (se il server ne ha una).

const (
	maxModuleZip   = 32 << 20  // dimensione del file .zip
	maxZipFiles    = 2000      // file nel .zip
	maxZipUnpacked = 128 << 20 // somma dei file decompressi
)

// ModuleError è un errore dell'autore del modulo: il messaggio va mostrato com'è.
type ModuleError struct{ msg string }

func (e *ModuleError) Error() string { return e.msg }

func moduleErr(format string, a ...any) error { return &ModuleError{fmt.Sprintf(format, a...)} }

// file ammessi in un modulo: dati, immagini, licenza e note
func allowedModuleFile(name string) bool {
	base := strings.ToLower(path.Base(name))
	for _, ext := range []string{".json", ".json.gz", ".png", ".jpg", ".jpeg", ".webp", ".md", ".txt"} {
		if strings.HasSuffix(base, ext) {
			return true
		}
	}
	switch base {
	case "license", "licence", "copying", "notice", "readme", "authors":
		return true
	}
	return false
}

// zipModule è un modulo letto da un .zip e già controllato.
type zipModule struct {
	mod   *Module
	files map[string]*zip.File // percorso nel modulo → file nel .zip
}

// readModuleZip controlla il .zip e il modulo che contiene. Il modulo può stare
// nella radice dello zip o in un'unica cartella (come quando si comprime una cartella).
func readModuleZip(b []byte) (*zipModule, error) {
	zr, err := zip.NewReader(bytes.NewReader(b), int64(len(b)))
	if err != nil {
		return nil, moduleErr("il file non è uno .zip valido")
	}
	if len(zr.File) > maxZipFiles {
		return nil, moduleErr("troppi file nello .zip (al massimo %d)", maxZipFiles)
	}
	// dove sta module.json: nella radice, o in un'unica cartella
	prefix, atRoot, dirs := "", false, []string{}
	for _, f := range zr.File {
		if skipZipEntry(f.Name) {
			continue
		}
		if f.Name == "module.json" {
			atRoot = true
		} else if strings.Count(f.Name, "/") == 1 && strings.HasSuffix(f.Name, "/module.json") {
			dirs = append(dirs, strings.TrimSuffix(f.Name, "module.json"))
		}
	}
	switch {
	case atRoot:
	case len(dirs) == 1:
		prefix = dirs[0]
	case len(dirs) == 0:
		return nil, moduleErr("nello .zip non c'è module.json")
	default:
		return nil, moduleErr("nello .zip ci sono più moduli: mettine uno solo")
	}
	files := map[string]*zip.File{}
	var total uint64
	for _, f := range zr.File {
		if strings.HasSuffix(f.Name, "/") || skipZipEntry(f.Name) {
			continue
		}
		if !strings.HasPrefix(f.Name, prefix) {
			return nil, moduleErr("%s: tutti i file devono stare nella cartella del modulo", f.Name)
		}
		name := strings.TrimPrefix(f.Name, prefix)
		if !fs.ValidPath(name) || strings.Contains(name, `\`) {
			return nil, moduleErr("%s: percorso non valido", f.Name)
		}
		if f.Mode()&fs.ModeType != 0 {
			return nil, moduleErr("%s: sono ammessi solo file normali", f.Name)
		}
		if !allowedModuleFile(name) {
			return nil, moduleErr("%s: tipo di file non ammesso (solo .json, .json.gz, immagini png, jpg, webp, testi e LICENSE)", name)
		}
		if f.UncompressedSize64 > maxModuleFile {
			return nil, moduleErr("%s: file troppo grande (al massimo 4 MB)", name)
		}
		if total += f.UncompressedSize64; total > maxZipUnpacked {
			return nil, moduleErr("lo .zip decompresso è troppo grande")
		}
		files[name] = f
	}
	sub := fs.FS(zr)
	if prefix != "" {
		if sub, err = fs.Sub(zr, strings.TrimSuffix(prefix, "/")); err != nil {
			return nil, moduleErr("cartella del modulo non valida")
		}
	}
	m, err := LoadModule(sub, false)
	if err != nil {
		return nil, &ModuleError{err.Error()}
	}
	return &zipModule{m, files}, nil
}

// file di sistema che i programmi di compressione aggiungono da soli
func skipZipEntry(name string) bool {
	if strings.HasPrefix(name, "__MACOSX/") {
		return true
	}
	for _, part := range strings.Split(strings.TrimSuffix(name, "/"), "/") {
		if strings.HasPrefix(part, ".") && part != ".." && part != "." {
			return true
		}
	}
	return false
}

// Install scrive il modulo in data/modules/<id> e lo rende subito disponibile.
// Se c'era già, lo sostituisce: restituisce la versione precedente.
func (r *Registry) Install(zm *zipModule) (previous string, err error) {
	id := zm.mod.ID
	if r.dir == "" {
		return "", errors.New("cartella dei moduli non impostata")
	}
	if old := r.Get(id); old != nil && old.Builtin {
		return "", moduleErr("%q è un modulo incluso in LightWebVTT: non si può sostituire", id)
	}
	tmp, err := os.MkdirTemp(r.dir, ".install-"+id+"-")
	if err != nil {
		return "", err
	}
	defer os.RemoveAll(tmp) // dopo la rinomina non c'è più nulla da togliere
	for name, f := range zm.files {
		if err := extractZipFile(f, filepath.Join(tmp, filepath.FromSlash(name))); err != nil {
			return "", err
		}
	}
	// si ricarica dal disco: è quello che succederà al prossimo avvio
	m, err := LoadModule(os.DirFS(tmp), false)
	if err != nil {
		return "", &ModuleError{err.Error()}
	}

	r.mu.Lock()
	defer r.mu.Unlock()
	if old := r.mods[id]; old != nil {
		previous = old.Version
	}
	target := filepath.Join(r.dir, id)
	oldFolder, had := r.folders[id]
	if _, err := os.Stat(target); err == nil && (!had || oldFolder != id) {
		return "", moduleErr("la cartella %s esiste già e contiene un altro modulo", target)
	}
	var backup string
	if had {
		backup = filepath.Join(r.dir, fmt.Sprintf(".old-%s-%d", id, time.Now().UnixNano()))
		if err := os.Rename(filepath.Join(r.dir, oldFolder), backup); err != nil {
			return "", err
		}
	}
	if err := os.Rename(tmp, target); err != nil {
		if backup != "" {
			os.Rename(backup, filepath.Join(r.dir, oldFolder))
		}
		return "", err
	}
	if backup != "" {
		os.RemoveAll(backup)
	}
	r.mods[id] = m
	r.folders[id] = id
	return previous, nil
}

func extractZipFile(f *zip.File, dst string) error {
	if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
		return err
	}
	rc, err := f.Open()
	if err != nil {
		return moduleErr("%s: file danneggiato", f.Name)
	}
	defer rc.Close()
	out, err := os.OpenFile(dst, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644)
	if err != nil {
		return err
	}
	// il limite protegge da uno .zip che dichiara dimensioni false
	n, err := io.Copy(out, io.LimitReader(rc, maxModuleFile+1))
	if cerr := out.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		return moduleErr("%s: file danneggiato", f.Name)
	}
	if n > maxModuleFile {
		return moduleErr("%s: file troppo grande (al massimo 4 MB)", f.Name)
	}
	return nil
}

// Remove toglie un modulo installato. Le partite che lo usano restano, senza schede.
func (r *Registry) Remove(id string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	m := r.mods[id]
	if m == nil {
		return ErrNotFound
	}
	if m.Builtin {
		return ErrForbidden
	}
	if folder, ok := r.folders[id]; ok {
		trash := filepath.Join(r.dir, fmt.Sprintf(".removed-%s-%d", id, time.Now().UnixNano()))
		if err := os.Rename(filepath.Join(r.dir, folder), trash); err != nil {
			return err
		}
		os.RemoveAll(trash)
	}
	delete(r.mods, id)
	delete(r.folders, id)
	return nil
}

// cleanModuleDir toglie i resti di un'installazione interrotta (cartelle che iniziano con un punto).
func cleanModuleDir(dir string) {
	entries, _ := os.ReadDir(dir)
	for _, e := range entries {
		n := e.Name()
		if e.IsDir() && (strings.HasPrefix(n, ".install-") || strings.HasPrefix(n, ".old-") || strings.HasPrefix(n, ".removed-")) {
			os.RemoveAll(filepath.Join(dir, n))
		}
	}
}

// GamesBySystem conta le partite salvate per sistema di gioco.
func (st *Store) GamesBySystem() map[string]int {
	st.Flush()
	out := map[string]int{}
	files, _ := filepath.Glob(filepath.Join(st.dir, "games", "*.json"))
	for _, f := range files {
		b, err := os.ReadFile(f)
		if err != nil {
			continue
		}
		var g struct {
			System string `json:"system"`
		}
		if json.Unmarshal(b, &g) == nil && g.System != "" {
			out[g.System]++
		}
	}
	return out
}

// ModuleChanged ricollega al modulo (nuovo, aggiornato o rimosso) le partite aperte
// che lo usano e chiede ai loro client di ricaricare le schede.
func (st *Store) ModuleChanged(id string) {
	st.mu.Lock()
	rooms := make([]*Room, 0, len(st.rooms))
	for _, r := range st.rooms {
		rooms = append(rooms, r)
	}
	st.mu.Unlock()
	for _, r := range rooms {
		r.mu.Lock()
		if r.game.System == id {
			r.game.SetModule(st.modules)
			msg := sse("module", id)
			for c := range r.clients {
				c.send(msg)
			}
		}
		r.mu.Unlock()
	}
}

// ---------- API ----------

// adminOK controlla la password per creare partite. L'intestazione deve esserci
// sempre (anche vuota): così un altro sito non può mandare la richiesta dal
// browser di chi ha il server aperto, perché il browser chiederebbe il permesso prima.
func (s *Server) adminOK(r *http.Request) bool {
	pw, ok := r.Header["X-Create-Password"]
	if !ok {
		return false
	}
	if s.createPassword == "" {
		return true
	}
	if len(pw) == 1 && subtle.ConstantTimeCompare([]byte(pw[0]), []byte(s.createPassword)) == 1 {
		return true
	}
	time.Sleep(500 * time.Millisecond) // rallenta chi prova password a caso
	return false
}

func (s *Server) adminModules(w http.ResponseWriter, r *http.Request) {
	games := s.store.GamesBySystem()
	out := []map[string]any{}
	for _, m := range s.modules.List() {
		entries := 0
		for _, c := range m.comp {
			entries += c.Count
		}
		out = append(out, map[string]any{"id": m.ID, "name": m.Name, "description": m.Description,
			"version": m.Version, "license": m.License, "attribution": m.Attribution, "authors": m.Authors,
			"languages": m.Languages, "homepage": m.Homepage, "builtin": m.Builtin,
			"sheets": len(m.defs), "entries": entries, "games": games[m.ID]})
	}
	w.Header().Set("Cache-Control", "no-cache")
	writeJSON(w, map[string]any{"locked": s.createPassword != "", "version": version, "modules": out})
}

func (s *Server) adminUnlock(w http.ResponseWriter, r *http.Request) {
	if !s.adminOK(r) {
		fail(w, ErrForbidden)
		return
	}
	writeJSON(w, map[string]bool{"ok": true})
}

func (s *Server) adminInstall(w http.ResponseWriter, r *http.Request) {
	if !s.adminOK(r) {
		fail(w, ErrForbidden)
		return
	}
	b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxModuleZip))
	if err != nil {
		failModule(w, moduleErr("file troppo grande (al massimo %d MB)", maxModuleZip>>20))
		return
	}
	zm, err := readModuleZip(b)
	if err != nil {
		failModule(w, err)
		return
	}
	prev, err := s.modules.Install(zm)
	if err != nil {
		failModule(w, err)
		return
	}
	s.store.ModuleChanged(zm.mod.ID)
	log.Printf("modulo %s %s installato (prima: %q)", zm.mod.ID, zm.mod.Version, prev)
	writeJSON(w, map[string]string{"id": zm.mod.ID, "version": zm.mod.Version, "previous": prev})
}

func (s *Server) adminRemove(w http.ResponseWriter, r *http.Request) {
	if !s.adminOK(r) {
		fail(w, ErrForbidden)
		return
	}
	id := r.PathValue("id")
	if err := s.modules.Remove(id); err != nil {
		fail(w, err)
		return
	}
	s.store.ModuleChanged(id)
	log.Printf("modulo %s rimosso", id)
	writeJSON(w, map[string]bool{"ok": true})
}

// failModule spiega perché un modulo non è stato installato.
func failModule(w http.ResponseWriter, err error) {
	var me *ModuleError
	if !errors.As(err, &me) {
		fail(w, err)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusBadRequest)
	json.NewEncoder(w).Encode(map[string]string{"error": "bad_module", "detail": me.msg})
}

// runCheckModule controlla un modulo dalla riga di comando (-check-module): serve a
// chi lo scrive e alla verifica automatica dello store. Restituisce il codice di uscita.
func runCheckModule(p string, out io.Writer) int {
	var m *Module
	var sum string
	var size int64
	st, err := os.Stat(p)
	switch {
	case err != nil:
	case st.IsDir():
		m, err = LoadModule(os.DirFS(p), false)
	default:
		var b []byte
		if b, err = os.ReadFile(p); err == nil {
			if len(b) > maxModuleZip {
				err = moduleErr("file troppo grande (al massimo %d MB)", maxModuleZip>>20)
				break
			}
			var zm *zipModule
			if zm, err = readModuleZip(b); err == nil {
				m = zm.mod
				h := sha256.Sum256(b)
				sum, size = hex.EncodeToString(h[:]), int64(len(b))
			}
		}
	}
	if err != nil {
		fmt.Fprintf(out, "ERRORE: %v\n", err)
		return 1
	}
	entries := 0
	for _, c := range m.comp {
		entries += c.Count
	}
	fmt.Fprintf(out, "OK: modulo %s %s (%s), %d tipi di scheda, %d voci nel compendio\n", m.ID, m.Version, m.License, len(m.defs), entries)
	if sum != "" {
		// la riga per lo store: va in "versions" del file del modulo
		var v bytes.Buffer
		enc := json.NewEncoder(&v)
		enc.SetEscapeHTML(false)
		enc.Encode(struct {
			Version string `json:"version"`
			LVTT    string `json:"lvtt"`
			URL     string `json:"url"`
			SHA256  string `json:"sha256"`
			Size    int64  `json:"size"`
		}{m.Version, m.LVTT, "https://…/" + path.Base(p), sum, size})
		fmt.Fprintf(out, "sha256 %s\nper lo store: %s", sum, v.String())
	}
	return 0
}
