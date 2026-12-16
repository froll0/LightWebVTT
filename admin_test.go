package main

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"io"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"
)

// zipDir comprime una cartella; prefix è la cartella dentro lo zip ("" = radice).
// extra aggiunge o sostituisce file (percorso nello zip → contenuto).
func zipDir(t *testing.T, dir, prefix string, extra map[string]string) []byte {
	t.Helper()
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	err := fs.WalkDir(os.DirFS(dir), ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		if _, over := extra[prefix+p]; over {
			return nil
		}
		b, err := os.ReadFile(filepath.Join(dir, p))
		if err != nil {
			return err
		}
		w, _ := zw.Create(prefix + p)
		_, err = w.Write(b)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	for name, data := range extra {
		w, _ := zw.Create(name)
		w.Write([]byte(data))
	}
	zw.Close()
	return buf.Bytes()
}

func TestAdminModules(t *testing.T) {
	data := t.TempDir()
	mods := filepath.Join(data, "modules")
	os.MkdirAll(filepath.Join(mods, ".install-vecchio-1"), 0o755) // resto di un'installazione interrotta
	reg := LoadModules(os.DirFS("modules"), mods)
	if _, err := os.Stat(filepath.Join(mods, ".install-vecchio-1")); err == nil {
		t.Fatal("i resti delle installazioni interrotte vanno tolti all'avvio")
	}
	st, err := NewStore(data, reg)
	if err != nil {
		t.Fatal(err)
	}
	srv := &Server{store: st, modules: reg, web: fstestWeb(), createPassword: "chiave", maxUpload: 1 << 20}
	ts := httptest.NewServer(srv.Routes())
	defer ts.Close()

	do := func(method, path, pw string, body []byte) (int, map[string]any) {
		req, _ := http.NewRequest(method, ts.URL+path, bytes.NewReader(body))
		if pw != "-" {
			req.Header.Set("X-Create-Password", pw)
		}
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		out := map[string]any{}
		b, _ := io.ReadAll(res.Body)
		json.Unmarshal(b, &out)
		return res.StatusCode, out
	}
	example := zipDir(t, "docs/esempio-modulo", "esempio-modulo/", nil)

	// password
	if code, _ := do("POST", "/api/admin/unlock", "sbagliata", nil); code != 403 {
		t.Fatalf("password sbagliata: %d", code)
	}
	if code, _ := do("POST", "/api/admin/unlock", "chiave", nil); code != 200 {
		t.Fatalf("password giusta: %d", code)
	}
	if code, _ := do("POST", "/api/admin/modules", "-", example); code != 403 {
		t.Fatalf("senza intestazione: %d", code)
	}
	if code, _ := do("POST", "/api/admin/modules", "sbagliata", example); code != 403 {
		t.Fatalf("installazione con password sbagliata: %d", code)
	}

	// una partita con il sistema "esempio", prima che il modulo esista
	room, gm, err := st.Create("Prova", "segreta", "Mara", "1", nil)
	if err != nil {
		t.Fatal(err)
	}
	room.With(func(g *Game) { g.System = "esempio"; g.SetModule(reg); room.MarkDirty() })
	c := room.Attach(gm)
	for len(c.out) > 0 {
		<-c.out
	}

	// installazione da uno zip con la cartella del modulo
	code, out := do("POST", "/api/admin/modules", "chiave", example)
	if code != 200 || out["id"] != "esempio" || out["previous"] != "" {
		t.Fatalf("installazione: %d %v", code, out)
	}
	if reg.Get("esempio") == nil || reg.Get("esempio").Builtin {
		t.Fatal("il modulo installato non è disponibile")
	}
	if _, err := os.Stat(filepath.Join(mods, "esempio", "compendium", "armi.json")); err != nil {
		t.Fatal("i file del modulo non sono su disco")
	}
	var bound bool
	room.With(func(g *Game) { bound = g.mod == reg.Get("esempio") })
	if !bound || !strings.Contains(string(<-c.out), "event: module") {
		t.Fatal("la partita aperta deve ricollegarsi al modulo e avvisare i client")
	}

	// elenco, con il numero di partite
	code, out = do("GET", "/api/admin/modules", "-", nil)
	list := out["modules"].([]any)
	if code != 200 || out["locked"] != true || len(list) != 2 {
		t.Fatalf("elenco: %d %v", code, out)
	}
	for _, x := range list {
		m := x.(map[string]any)
		if m["id"] == "esempio" && (m["games"].(float64) != 1 || m["entries"].(float64) != 3 || m["builtin"] != false) {
			t.Fatalf("esempio nell'elenco: %v", m)
		}
	}

	// aggiornamento: zip con module.json nella radice e una versione nuova
	manifest, _ := os.ReadFile("docs/esempio-modulo/module.json")
	newer := strings.Replace(string(manifest), `"1.0.0"`, `"1.1.0"`, 1)
	code, out = do("POST", "/api/admin/modules", "chiave", zipDir(t, "docs/esempio-modulo", "", map[string]string{"module.json": newer}))
	if code != 200 || out["previous"] != "1.0.0" || reg.Get("esempio").Version != "1.1.0" {
		t.Fatalf("aggiornamento: %d %v", code, out)
	}
	if left, _ := filepath.Glob(filepath.Join(mods, ".*")); len(left) != 0 {
		t.Fatalf("restano cartelle temporanee: %v", left)
	}
	// al riavvio il modulo c'è ancora, aggiornato
	if m := LoadModules(nil, mods).Get("esempio"); m == nil || m.Version != "1.1.0" {
		t.Fatal("dopo il riavvio il modulo aggiornato deve esserci")
	}

	// zip non validi: il modulo resta quello di prima
	bad := map[string][]byte{
		"non zip":        []byte("ciao"),
		"senza manifest": zipDir(t, "docs/esempio-modulo/lang", "", nil),
		"script":         zipDir(t, "docs/esempio-modulo", "", map[string]string{"run.js": "alert(1)"}),
		"fuori cartella": zipDir(t, "docs/esempio-modulo", "m/", map[string]string{"altro.json": "{}"}),
		"due moduli":     zipDir(t, "docs/esempio-modulo", "a/", map[string]string{"b/module.json": string(manifest)}),
		"risalita":       zipDir(t, "docs/esempio-modulo", "", map[string]string{"../fuori.json": "{}"}),
		"incluso":        zipDir(t, "docs/esempio-modulo", "", map[string]string{"module.json": strings.Replace(string(manifest), `"esempio"`, `"srd52"`, 1)}),
		"scheda rotta":   zipDir(t, "docs/esempio-modulo", "", map[string]string{"sheets/eroe.json": "{"}),
	}
	for name, z := range bad {
		code, out := do("POST", "/api/admin/modules", "chiave", z)
		if code != 400 || out["error"] != "bad_module" || out["detail"] == "" {
			t.Errorf("%s: %d %v", name, code, out)
		}
	}
	if reg.Get("esempio").Version != "1.1.0" || reg.Get("srd52") == nil || !reg.Get("srd52").Builtin {
		t.Fatal("un'installazione fallita non deve cambiare nulla")
	}
	// i file di sistema dei programmi di compressione si ignorano
	code, _ = do("POST", "/api/admin/modules", "chiave", zipDir(t, "docs/esempio-modulo", "", map[string]string{"__MACOSX/._module.json": "x", ".DS_Store": "x"}))
	if code != 200 {
		t.Fatalf("zip con file di sistema: %d", code)
	}

	// rimozione: il modulo incluso no, quello installato sì
	if code, _ := do("DELETE", "/api/admin/modules/srd52", "chiave", nil); code != 403 {
		t.Fatalf("rimozione del modulo incluso: %d", code)
	}
	if code, _ := do("DELETE", "/api/admin/modules/esempio", "", nil); code != 403 {
		t.Fatalf("rimozione senza password: %d", code)
	}
	if code, _ := do("DELETE", "/api/admin/modules/esempio", "chiave", nil); code != 200 || reg.Get("esempio") != nil {
		t.Fatalf("rimozione: %d", code)
	}
	if _, err := os.Stat(filepath.Join(mods, "esempio")); err == nil {
		t.Fatal("la cartella del modulo rimosso resta su disco")
	}
	room.With(func(g *Game) { bound = g.mod == nil && g.System == "esempio" })
	if !bound {
		t.Fatal("la partita resta, senza modulo ma con il sistema ricordato")
	}
}

// Senza password per creare partite, chiunque gestisce i moduli (come chiunque crea partite).
func TestAdminOpen(t *testing.T) {
	data := t.TempDir()
	reg := LoadModules(nil, filepath.Join(data, "modules"))
	st, _ := NewStore(data, reg)
	ts := httptest.NewServer((&Server{store: st, modules: reg, web: fstestWeb(), maxUpload: 1 << 20}).Routes())
	defer ts.Close()
	req, _ := http.NewRequest("POST", ts.URL+"/api/admin/modules", bytes.NewReader(zipDir(t, "docs/esempio-modulo", "", nil)))
	req.Header.Set("X-Create-Password", "")
	res, err := http.DefaultClient.Do(req)
	if err != nil || res.StatusCode != 200 || reg.Get("esempio") == nil {
		t.Fatalf("installazione senza password sul server aperto: %v %v", err, res.StatusCode)
	}
}

func fstestWeb() fstest.MapFS {
	return fstest.MapFS{"index.html": {Data: []byte("home")}, "admin.html": {Data: []byte("admin")}, "table.html": {Data: []byte("table")}}
}
