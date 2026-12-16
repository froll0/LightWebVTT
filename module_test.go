package main

import (
	"encoding/json"
	"os"
	"strings"
	"testing"
	"testing/fstest"
)

func srd(t *testing.T) *Registry {
	t.Helper()
	r := LoadModules(os.DirFS("modules"), "")
	if r.Get("srd52") == nil {
		t.Fatal("il modulo srd52 non si carica")
	}
	return r
}

func TestBuiltinModule(t *testing.T) {
	m := srd(t).Get("srd52")
	for _, kind := range []string{"character", "monster"} {
		if m.defs[kind] == nil {
			t.Fatalf("manca la scheda %s", kind)
		}
	}
	var p struct {
		Lang map[string]map[string]string `json:"lang"`
	}
	if err := json.Unmarshal(m.payload, &p); err != nil || p.Lang["it"]["abil.str"] != "Forza" || p.Lang["en"]["abil.str"] != "Strength" {
		t.Fatalf("traduzioni: %v %v", err, p.Lang["it"]["abil.str"])
	}
	// ogni etichetta usata dalle schede è tradotta in entrambe le lingue
	for kind, d := range m.defs {
		for id, f := range d.Fields {
			if f.Label == "" {
				continue
			}
			for _, l := range []string{"it", "en"} {
				if p.Lang[l][f.Label] == "" {
					t.Errorf("%s.%s: etichetta %q senza traduzione %s", kind, id, f.Label, l)
				}
			}
		}
	}
}

func TestFormulas(t *testing.T) {
	fields := map[string]*FieldDef{"a": {Type: "number"}, "b": {Type: "number"}}
	for _, ok := range []string{"1", "@a + 2 * (@b - 1)", "floor((@a - 10) / 2)", "pick(@a, 1, 2, 3)", "-@a", "max(@a, @b, 0)"} {
		if err := checkFormula(ok, fields); err != nil {
			t.Errorf("%q: %v", ok, err)
		}
	}
	for _, bad := range []string{"", "@c", "1 +", "(1", "foo(1)", "1 2", "@a $ 2", "alert(1)"} {
		if err := checkFormula(bad, fields); err == nil {
			t.Errorf("%q dovrebbe essere rifiutata", bad)
		}
	}
	cyc := map[string]*FieldDef{"x": {Calc: "@y + 1"}, "y": {Calc: "@x"}}
	if checkCycles(cyc) == nil {
		t.Error("ciclo non trovato")
	}
	for _, ok := range []string{"1d20+@a", "{}", "1d20+{}", "2d6"} {
		if err := checkRoll(ok, fields); err != nil {
			t.Errorf("tiro %q: %v", ok, err)
		}
	}
	for _, bad := range []string{"1d20+@zz", "abc", "{zz}"} {
		if checkRoll(bad, fields) == nil {
			t.Errorf("tiro %q dovrebbe essere rifiutato", bad)
		}
	}
}

func TestBadModules(t *testing.T) {
	good := `{"id":"x","name":{"it":"X"},"version":"1.0.0","license":"MIT","languages":["it"],"sheets":{"pg":"pg.json"}}`
	sheet := `{"fields":{"a":{"type":"number"}},"tabs":[{"label":"t","blocks":[{"type":"fields","items":["a"]}]}]}`
	cases := map[string]fstest.MapFS{
		"ok":              {"module.json": {Data: []byte(good)}, "pg.json": {Data: []byte(sheet)}},
		"senza licenza":   {"module.json": {Data: []byte(strings.Replace(good, `"MIT"`, `""`, 1))}, "pg.json": {Data: []byte(sheet)}},
		"id non valido":   {"module.json": {Data: []byte(strings.Replace(good, `"x"`, `"X Y"`, 1))}, "pg.json": {Data: []byte(sheet)}},
		"campo sbagliato": {"module.json": {Data: []byte(good)}, "pg.json": {Data: []byte(strings.Replace(sheet, `["a"]`, `["b"]`, 1))}},
		"tipo sbagliato":  {"module.json": {Data: []byte(good)}, "pg.json": {Data: []byte(strings.Replace(sheet, `"number"`, `"script"`, 1))}},
		"chiave ignota":   {"module.json": {Data: []byte(strings.Replace(good, `"id"`, `"script":1,"id"`, 1))}, "pg.json": {Data: []byte(sheet)}},
	}
	for name, fsys := range cases {
		_, err := LoadModule(fsys, false)
		if (err == nil) != (name == "ok") {
			t.Errorf("%s: errore = %v", name, err)
		}
	}
}

func TestSheets(t *testing.T) {
	reg := srd(t)
	g, gm := NewGame("BAKO-1234", "Prova", "segreta", "Mara", reg.Get("srd52"))
	pl, _ := g.Join("Arianna", "", never)
	other, _ := g.Join("Bruno", "", never)
	act := func(p *Player, a Action) (Result, error) { return g.Apply(p, &a) }
	raw := func(s string) json.RawMessage { return json.RawMessage(s) }

	// il giocatore crea la propria scheda; i mostri no
	res, err := act(pl, Action{Type: "sheet.add", Kind: "character", Name: ptr("Arianna")})
	if err != nil || res.Sheet == nil || res.Sheet.Owner != pl.ID || res.Sheet.Access != "private" {
		t.Fatalf("sheet.add: %v %+v", err, res.Sheet)
	}
	sh := res.Sheet
	if _, err := act(pl, Action{Type: "sheet.add", Kind: "monster", Name: ptr("Goblin")}); err != ErrForbidden {
		t.Fatal("il giocatore non crea mostri")
	}
	// visibilità: privata
	if !sh.CanSee(gm) || !sh.CanSee(pl) || sh.CanSee(other) {
		t.Fatal("visibilità della scheda privata")
	}
	if len(g.ViewFor(other, never).Sheets) != 0 || len(g.VisibleSheets(other)) != 0 {
		t.Fatal("Bruno non deve vedere la scheda di Arianna")
	}
	if _, err := act(other, Action{Type: "sheet.update", ID: sh.ID, Values: map[string]json.RawMessage{"dex": raw("17")}}); err != ErrForbidden {
		t.Fatal("Bruno non può modificarla")
	}
	// modifica e controllo dei valori
	if _, err := act(pl, Action{Type: "sheet.update", ID: sh.ID, Values: map[string]json.RawMessage{"dex": raw("99"), "stealthProf": raw("7"), "name": raw(`"Arianna la Rossa"`)}}); err != nil {
		t.Fatal(err)
	}
	if string(sh.Values["dex"]) != "30" || string(sh.Values["stealthProf"]) != "2" || sh.Name != "Arianna la Rossa" {
		t.Fatalf("valori normalizzati: %s %s %s", sh.Values["dex"], sh.Values["stealthProf"], sh.Name)
	}
	for _, bad := range []map[string]json.RawMessage{
		{"dexMod": raw("5")},          // calcolato
		{"nonEsiste": raw("1")},       // campo inesistente
		{"dex": raw(`"tanto"`)},       // tipo sbagliato
		{"castAb": raw("9")},          // scelta non prevista
		{"weapons": raw(`{"a":1}`)},   // lista non valida
		{"inspiration": raw(`"yes"`)}, // check non booleano
	} {
		if _, err := act(pl, Action{Type: "sheet.update", ID: sh.ID, Values: bad}); err == nil {
			t.Errorf("valore %v accettato", bad)
		}
	}
	if _, err := act(pl, Action{Type: "sheet.update", ID: sh.ID, Values: map[string]json.RawMessage{"weapons": raw(`[{"name":"Arco lungo","atk":"+7","dmg":"1d8+3","extra":"x"}]`)}}); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(sh.Values["weapons"]), "extra") {
		t.Fatal("colonne sconosciute vanno tolte")
	}
	// solo il master cambia i permessi
	if _, err := act(pl, Action{Type: "sheet.set", ID: sh.ID, Access: ptr("edit")}); err != ErrForbidden {
		t.Fatal("solo il master cambia i permessi")
	}
	act(gm, Action{Type: "sheet.set", ID: sh.ID, Access: ptr("read")})
	if !sh.CanSee(other) || sh.CanEdit(other) {
		t.Fatal("sola lettura")
	}
	act(gm, Action{Type: "sheet.set", ID: sh.ID, Access: ptr("edit")})
	if !sh.CanEdit(other) {
		t.Fatal("modificabile da tutti")
	}

	// token collegato: nome e PF vanno e vengono
	act(gm, Action{Type: "token.add", Name: ptr("A"), X: ptr(1), Y: ptr(1), Owner: ptr(pl.ID)})
	tk := g.Active().Tokens[0]
	act(pl, Action{Type: "sheet.update", ID: sh.ID, Values: map[string]json.RawMessage{"hp": raw("18"), "hpMax": raw("28")}})
	if _, err := act(gm, Action{Type: "token.update", ID: tk.ID, Sheet: ptr(sh.ID)}); err != nil {
		t.Fatal(err)
	}
	if tk.Name != "Arianna la Rossa" || tk.HP != 18 || tk.HPMax != 28 {
		t.Fatalf("token dopo il collegamento: %+v", tk)
	}
	res, _ = act(pl, Action{Type: "token.update", ID: tk.ID, HP: ptr(11)})
	if res.Sheet != sh || string(sh.Values["hp"]) != "11" {
		t.Fatalf("PF dal token alla scheda: %s", sh.Values["hp"])
	}
	act(pl, Action{Type: "sheet.update", ID: sh.ID, Values: map[string]json.RawMessage{"hp": raw("20")}})
	if tk.HP != 20 {
		t.Fatal("PF dalla scheda al token")
	}
	// il master crea un mostro collegato a un token
	act(gm, Action{Type: "token.add", Name: ptr("Goblin"), X: ptr(3), Y: ptr(3), HP: ptr(7), HPMax: ptr(7)})
	gob := g.Active().Tokens[1]
	res, err = act(gm, Action{Type: "sheet.add", Kind: "monster", Name: ptr("Goblin"), Token: gob.ID})
	if err != nil || gob.Sheet != res.Sheet.ID || string(res.Sheet.Values["hp"]) != "7" {
		t.Fatalf("mostro collegato: %v %+v %s", err, gob, res.Sheet.Values["hp"])
	}
	if res.Sheet.CanSee(pl) {
		t.Fatal("il mostro è privato")
	}
	// eliminare la scheda scollega i token
	if _, err := act(other, Action{Type: "sheet.delete", ID: sh.ID}); err != ErrForbidden {
		t.Fatal("solo proprietario o master eliminano")
	}
	res, _ = act(pl, Action{Type: "sheet.delete", ID: sh.ID})
	if res.SheetGone != sh.ID || tk.Sheet != "" || g.FindSheet(sh.ID) != nil {
		t.Fatal("eliminazione")
	}
	// la partita salvata e riletta mantiene le schede
	b, _ := json.Marshal(g)
	g2 := &Game{}
	json.Unmarshal(b, g2)
	g2.SetModule(reg)
	if len(g2.Sheets) != 1 || g2.mod == nil {
		t.Fatal("persistenza delle schede")
	}
	// senza modulo installato le schede restano salvate ma non si vedono
	g2.SetModule(nil)
	if len(g2.Sheets) != 1 || len(g2.VisibleSheets(gm)) != 0 {
		t.Fatal("modulo mancante")
	}
}

// Il modulo di esempio della guida (docs/esempio-modulo) deve restare valido.
func TestExampleModule(t *testing.T) {
	m, err := LoadModule(os.DirFS("docs/esempio-modulo"), false)
	if err != nil {
		t.Fatal(err)
	}
	if m.ID != "esempio" || m.defs["eroe"] == nil {
		t.Fatalf("modulo di esempio: %+v", m)
	}
}
