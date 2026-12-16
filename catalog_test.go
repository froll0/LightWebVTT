package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestStore(t *testing.T) {
	good := zipDir(t, "docs/esempio-modulo", "esempio-modulo/", nil)
	manifest, _ := os.ReadFile("docs/esempio-modulo/module.json")
	newer := zipDir(t, "docs/esempio-modulo", "", map[string]string{"module.json": strings.Replace(string(manifest), `"1.0.0"`, `"1.2.0"`, 1)})
	sum := func(b []byte) string { h := sha256.Sum256(b); return hex.EncodeToString(h[:]) }

	// finto store: indice e file
	var index string
	files := map[string][]byte{"/esempio-1.0.0.zip": good, "/esempio-1.2.0.zip": newer, "/altro.zip": good}
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/index.json" {
			io.WriteString(w, index)
			return
		}
		if b, ok := files[r.URL.Path]; ok {
			w.Write(b)
			return
		}
		http.NotFound(w, r)
	}))
	defer fake.Close()
	setIndex := func(mods ...string) {
		index = `{"format":1,"updated":"2026-12-16","modules":[` + strings.Join(mods, ",") + `]}`
	}
	ver := func(v, lvtt, file, sha string) string {
		return `{"version":"` + v + `","lvtt":"` + lvtt + `","url":"` + fake.URL + file + `","sha256":"` + sha + `","size":1}`
	}
	setIndex(
		`{"id":"esempio","name":{"it":"Esempio"},"license":"CC0-1.0","versions":[`+ver("1.0.0", ">=0.3.0", "/esempio-1.0.0.zip", sum(good))+`,`+ver("9.0.0", ">=99.0.0", "/nulla.zip", sum(good))+`]}`,
		`{"id":"futuro","name":{"it":"Futuro"},"license":"MIT","versions":[`+ver("1.0.0", ">=99.0.0", "/nulla.zip", sum(good))+`]}`,
		`{"id":"falso","name":{"it":"Falso"},"license":"MIT","versions":[`+ver("1.0.0", "", "/esempio-1.0.0.zip", strings.Repeat("0", 64))+`]}`,
		`{"id":"altro","name":{"it":"Altro"},"license":"MIT","versions":[`+ver("1.0.0", "", "/altro.zip", sum(good))+`]}`,
	)

	old := version
	version = "0.4.0" // "dev" accetta qualsiasi versione: qui serve una versione vera
	defer func() { version = old }()

	data := t.TempDir()
	reg := LoadModules(os.DirFS("modules"), filepath.Join(data, "modules"))
	st, _ := NewStore(data, reg)
	srv := &Server{store: st, modules: reg, catalog: NewCatalog(fake.URL + "/index.json"), web: fstestWeb(), maxUpload: 1 << 20}
	ts := httptest.NewServer(srv.Routes())
	defer ts.Close()
	do := func(method, path string, body string) (int, map[string]any) {
		req, _ := http.NewRequest(method, ts.URL+path, bytes.NewReader([]byte(body)))
		req.Header.Set("X-Create-Password", "")
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		out := map[string]any{}
		json.NewDecoder(res.Body).Decode(&out)
		return res.StatusCode, out
	}

	// elenco: la versione giusta per questo LightWebVTT
	code, out := do("GET", "/api/admin/store", "")
	if code != 200 || out["enabled"] != true {
		t.Fatalf("store: %d %v", code, out)
	}
	byID := map[string]map[string]any{}
	for _, x := range out["modules"].([]any) {
		m := x.(map[string]any)
		byID[m["id"].(string)] = m
	}
	if byID["esempio"]["version"] != "1.0.0" || byID["esempio"]["installed"] != nil {
		t.Fatalf("esempio: %v", byID["esempio"])
	}
	if byID["futuro"]["needs"] != "99.0.0" {
		t.Fatalf("futuro: %v", byID["futuro"])
	}

	// installazione verificata
	code, out = do("POST", "/api/admin/store/install", `{"id":"esempio"}`)
	if code != 200 || reg.Get("esempio") == nil || reg.Get("esempio").Version != "1.0.0" {
		t.Fatalf("installazione: %d %v", code, out)
	}
	_, out = do("GET", "/api/admin/store", "")
	for _, x := range out["modules"].([]any) {
		if m := x.(map[string]any); m["id"] == "esempio" && m["installed"] != "1.0.0" {
			t.Fatalf("dopo l'installazione: %v", m)
		}
	}
	// impronta sbagliata, modulo diverso da quello dichiarato, nessuna versione compatibile
	for id, want := range map[string]string{"falso": "impronta", "altro": "lo store dice", "futuro": "nessuna versione"} {
		code, out := do("POST", "/api/admin/store/install", `{"id":"`+id+`"}`)
		if code != 400 || !strings.Contains(out["detail"].(string), want) || reg.Get(id) != nil {
			t.Errorf("%s: %d %v", id, code, out)
		}
	}
	if code, _ := do("POST", "/api/admin/store/install", `{"id":"nessuno"}`); code != 404 {
		t.Errorf("modulo che non c'è: %d", code)
	}

	// una nuova versione nello store: l'indice si rilegge con fresh=1
	setIndex(`{"id":"esempio","name":{"it":"Esempio"},"license":"CC0-1.0","versions":[` + ver("1.0.0", ">=0.3.0", "/esempio-1.0.0.zip", sum(good)) + `,` + ver("1.2.0", ">=0.3.0", "/esempio-1.2.0.zip", sum(newer)) + `]}`)
	if _, out := do("GET", "/api/admin/store", ""); out["modules"].([]any)[0].(map[string]any)["version"] != "1.0.0" {
		t.Fatal("l'indice resta in memoria per qualche minuto")
	}
	if _, out := do("GET", "/api/admin/store?fresh=1", ""); out["modules"].([]any)[0].(map[string]any)["version"] != "1.2.0" {
		t.Fatal("fresh=1 rilegge l'indice")
	}
	if code, out := do("POST", "/api/admin/store/install", `{"id":"esempio"}`); code != 200 || out["previous"] != "1.0.0" || reg.Get("esempio").Version != "1.2.0" {
		t.Fatalf("aggiornamento dallo store: %d %v", code, out)
	}

	// store irraggiungibile o spento
	srv.catalog = NewCatalog("http://127.0.0.1:1/index.json")
	if code, out := do("GET", "/api/admin/store", ""); code != 502 || out["error"] != "store" {
		t.Fatalf("store irraggiungibile: %d %v", code, out)
	}
	srv.catalog = NewCatalog("off")
	if code, out := do("GET", "/api/admin/store", ""); code != 200 || out["enabled"] != false {
		t.Fatalf("store spento: %d %v", code, out)
	}
}

func TestCheckModule(t *testing.T) {
	dir := t.TempDir()
	z := filepath.Join(dir, "esempio.zip")
	os.WriteFile(z, zipDir(t, "docs/esempio-modulo", "", nil), 0o644)
	var out bytes.Buffer
	if runCheckModule(z, &out) != 0 || !strings.Contains(out.String(), "OK: modulo esempio 1.0.0") || !strings.Contains(out.String(), `"lvtt":">=0.3.0"`) {
		t.Fatalf("zip valido: %s", out.String())
	}
	out.Reset()
	if runCheckModule("docs/esempio-modulo", &out) != 0 || strings.Contains(out.String(), "sha256") {
		t.Fatalf("cartella: %s", out.String())
	}
	bad := filepath.Join(dir, "rotto.zip")
	os.WriteFile(bad, zipDir(t, "docs/esempio-modulo", "", map[string]string{"x.exe": "MZ"}), 0o644)
	out.Reset()
	if runCheckModule(bad, &out) != 1 || !strings.Contains(out.String(), "x.exe") {
		t.Fatalf("zip non valido: %s", out.String())
	}
}
