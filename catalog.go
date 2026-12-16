package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"
)

// Lo store gratuito dei moduli: un file index.json pubblicato da un sito statico
// (vedi docs/MODULI.md, "Lo store gratuito"). Il server lo scarica solo quando
// qualcuno apre la scheda Store, lo tiene per qualche minuto e installa i moduli
// controllandone l'impronta sha256.

// DefaultStoreURL è l'indice dello store ufficiale. Con -store-url si sceglie un
// altro indice, con -store-url off nessuno.
const DefaultStoreURL = "https://froll0.github.io/LightWebVTT-modules/index.json"

const (
	storeIndexMax = 4 << 20 // dimensione massima dell'indice
	storeCacheTTL = 10 * time.Minute
)

// StoreIndex è il formato di index.json.
type StoreIndex struct {
	Format  int           `json:"format"`
	Updated string        `json:"updated"`
	Modules []StoreModule `json:"modules"`
}

type StoreModule struct {
	ID          string            `json:"id"`
	Name        map[string]string `json:"name"`
	Description map[string]string `json:"description"`
	Authors     []string          `json:"authors"`
	License     string            `json:"license"`
	Languages   []string          `json:"languages"`
	Homepage    string            `json:"homepage"`
	Category    string            `json:"category"`
	Versions    []StoreVersion    `json:"versions"`
}

type StoreVersion struct {
	Version string `json:"version"`
	LVTT    string `json:"lvtt"`
	URL     string `json:"url"`
	SHA256  string `json:"sha256"`
	Size    int64  `json:"size"`
	Date    string `json:"date"`
}

var sha256Re = regexp.MustCompile(`^[0-9a-f]{64}$`)

// best è la versione più recente che funziona con questo LightWebVTT (nil se nessuna).
func (m *StoreModule) best() *StoreVersion {
	var out *StoreVersion
	for i := range m.Versions {
		v := &m.Versions[i]
		if !semverRe.MatchString(v.Version) || !sha256Re.MatchString(v.SHA256) || !lvttCompatible(v.LVTT, version) {
			continue
		}
		if out == nil || cmpSemver(v.Version, out.Version) > 0 {
			out = v
		}
	}
	return out
}

// latest è la versione più recente in assoluto (per dire "richiede LightWebVTT x").
func (m *StoreModule) latest() *StoreVersion {
	var out *StoreVersion
	for i := range m.Versions {
		v := &m.Versions[i]
		if semverRe.MatchString(v.Version) && (out == nil || cmpSemver(v.Version, out.Version) > 0) {
			out = v
		}
	}
	return out
}

// Catalog scarica e ricorda l'indice dello store.
type Catalog struct {
	URL    string // vuoto: store disattivato
	client *http.Client

	mu      sync.Mutex
	index   *StoreIndex
	fetched time.Time
}

func NewCatalog(u string) *Catalog {
	if strings.EqualFold(strings.TrimSpace(u), "off") {
		u = ""
	}
	return &Catalog{URL: strings.TrimSpace(u), client: &http.Client{Timeout: 60 * time.Second}}
}

var ErrStore = errors.New("store unreachable")

// Index restituisce l'indice, scaricandolo se è vecchio di più di qualche minuto.
func (c *Catalog) Index(ctx context.Context, fresh bool) (*StoreIndex, error) {
	if c == nil || c.URL == "" {
		return nil, ErrNotFound
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.index != nil && !fresh && time.Since(c.fetched) < storeCacheTTL {
		return c.index, nil
	}
	b, err := c.get(ctx, c.URL, storeIndexMax)
	if err != nil {
		log.Printf("store: %v", err)
		return nil, ErrStore
	}
	idx := &StoreIndex{}
	if err := json.Unmarshal(b, idx); err != nil || idx.Format != 1 {
		log.Printf("store: indice non valido (%v)", err)
		return nil, ErrStore
	}
	c.index, c.fetched = idx, time.Now()
	return idx, nil
}

func (c *Catalog) get(ctx context.Context, raw string, max int64) ([]byte, error) {
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" {
		return nil, fmt.Errorf("indirizzo non valido: %q", raw)
	}
	req, err := http.NewRequestWithContext(ctx, "GET", u.String(), nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "LightWebVTT/"+version)
	res, err := c.client.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("%s: risposta %d", raw, res.StatusCode)
	}
	b, err := io.ReadAll(io.LimitReader(res.Body, max+1))
	if err != nil {
		return nil, err
	}
	if int64(len(b)) > max {
		return nil, fmt.Errorf("%s: file troppo grande", raw)
	}
	return b, nil
}

// Download scarica lo .zip di un modulo dello store e ne controlla l'impronta.
func (c *Catalog) Download(ctx context.Context, id string) (*zipModule, *StoreVersion, error) {
	idx, err := c.Index(ctx, false)
	if err != nil {
		return nil, nil, err
	}
	var sm *StoreModule
	for i := range idx.Modules {
		if idx.Modules[i].ID == id {
			sm = &idx.Modules[i]
		}
	}
	if sm == nil {
		return nil, nil, ErrNotFound
	}
	v := sm.best()
	if v == nil {
		return nil, nil, moduleErr("nessuna versione di %q funziona con LightWebVTT %s", id, version)
	}
	b, err := c.get(ctx, v.URL, maxModuleZip)
	if err != nil {
		log.Printf("store: %v", err)
		return nil, nil, ErrStore
	}
	sum := sha256.Sum256(b)
	if hex.EncodeToString(sum[:]) != v.SHA256 {
		return nil, nil, moduleErr("il file scaricato non corrisponde all'impronta dello store (sha256): non è stato installato")
	}
	zm, err := readModuleZip(b)
	if err != nil {
		return nil, nil, err
	}
	if zm.mod.ID != id || zm.mod.Version != v.Version {
		return nil, nil, moduleErr("lo .zip contiene %s %s, lo store dice %s %s", zm.mod.ID, zm.mod.Version, id, v.Version)
	}
	return zm, v, nil
}

// ---------- API ----------

func (s *Server) adminStore(w http.ResponseWriter, r *http.Request) {
	idx, err := s.catalog.Index(r.Context(), r.URL.Query().Get("fresh") == "1")
	if errors.Is(err, ErrNotFound) {
		writeJSON(w, map[string]any{"enabled": false})
		return
	}
	if err != nil {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadGateway)
		json.NewEncoder(w).Encode(map[string]string{"error": "store"})
		return
	}
	out := []map[string]any{}
	for i := range idx.Modules {
		sm := &idx.Modules[i]
		if !moduleIDRe.MatchString(sm.ID) {
			continue
		}
		e := map[string]any{"id": sm.ID, "name": sm.Name, "description": sm.Description, "authors": sm.Authors,
			"license": sm.License, "languages": sm.Languages, "homepage": sm.Homepage, "category": sm.Category}
		if v := sm.best(); v != nil {
			e["version"], e["size"], e["date"] = v.Version, v.Size, v.Date
		} else if v := sm.latest(); v != nil {
			e["version"], e["needs"] = v.Version, strings.TrimSpace(strings.TrimPrefix(v.LVTT, ">="))
		}
		if m := s.modules.Get(sm.ID); m != nil {
			e["installed"], e["builtin"] = m.Version, m.Builtin
		}
		out = append(out, e)
	}
	w.Header().Set("Cache-Control", "no-cache")
	writeJSON(w, map[string]any{"enabled": true, "url": s.catalog.URL, "updated": idx.Updated, "modules": out})
}

func (s *Server) adminStoreInstall(w http.ResponseWriter, r *http.Request) {
	if !s.adminOK(r) {
		fail(w, ErrForbidden)
		return
	}
	var req struct {
		ID string `json:"id"`
	}
	if err := readJSON(r, &req); err != nil || !moduleIDRe.MatchString(req.ID) {
		fail(w, ErrBadInput)
		return
	}
	zm, v, err := s.catalog.Download(r.Context(), req.ID)
	if errors.Is(err, ErrStore) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadGateway)
		json.NewEncoder(w).Encode(map[string]string{"error": "store"})
		return
	}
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
	log.Printf("modulo %s %s installato dallo store (prima: %q)", zm.mod.ID, v.Version, prev)
	writeJSON(w, map[string]string{"id": zm.mod.ID, "version": zm.mod.Version, "previous": prev})
}
