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

	// compendio: ogni errore dell'autore viene segnalato al caricamento
	comp := strings.Replace(good, `"sheets"`, `"compendium":[{"id":"c","file":"c.json"}],"sheets"`, 1)
	sheetL := `{"fields":{"a":{"type":"number"},"c":{"type":"text"},"f":{"type":"textarea"},"d":{"calc":"@a"},"l":{"type":"list","columns":[{"key":"n","label":"n"}]}},"tabs":[{"label":"t","blocks":[{"type":"fields","items":["a"]}]}]}`
	coll := `{"label":"C","sheet":"pg","entries":[{"id":"e1","name":"Uno","text":"**ciao** [[1d20+1]]","data":{"a":3},"size":2}]}`
	withApply := func(a string) string {
		return strings.Replace(strings.Replace(coll, `"size":2`, `"size":2,"apply":`+a, 1), `"data":{"a":3},`, ``, 1)
	}
	ccases := map[string]string{
		"ok":                 coll,
		"ok in lingue":       strings.Replace(coll, `"Uno"`, `{"it":"Uno","en":"One"}`, 1),
		"ok lista":           strings.Replace(strings.Replace(coll, `"sheet":"pg"`, `"sheet":"pg","list":"l"`, 1), `{"a":3}`, `{"n":"x"}`, 1),
		"id non valido":      strings.Replace(coll, `"e1"`, `"E 1"`, 1),
		"id ripetuto":        strings.Replace(coll, `]}`, `,{"id":"e1","name":"Due","text":""}]}`, 1),
		"senza nome":         strings.Replace(coll, `"name":"Uno",`, ``, 1),
		"scheda inesistente": strings.Replace(coll, `"sheet":"pg"`, `"sheet":"zz"`, 1),
		"lista inesistente":  strings.Replace(coll, `"sheet":"pg"`, `"sheet":"pg","list":"a"`, 1),
		"campo inesistente":  strings.Replace(coll, `{"a":3}`, `{"b":3}`, 1),
		"campo calcolato":    strings.Replace(coll, `{"a":3}`, `{"d":3}`, 1),
		"valore sbagliato":   strings.Replace(coll, `{"a":3}`, `{"a":"tre"}`, 1),
		"colonna sbagliata":  strings.Replace(strings.Replace(coll, `"sheet":"pg"`, `"sheet":"pg","list":"l"`, 1), `{"a":3}`, `{"z":"x"}`, 1),
		"data senza scheda":  strings.Replace(coll, `"sheet":"pg",`, ``, 1),
		"taglia":             strings.Replace(coll, `"size":2`, `"size":9`, 1),
		"chiave ignota":      strings.Replace(coll, `"label"`, `"script":1,"label"`, 1),
		"ok apply":           withApply(`{"set":{"c":{"it":"Mago","en":"Wizard"}},"append":"f","level":"a","items":[{"level":1,"name":{"it":"Uno","en":"One"},"text":"y"}]}`),
		"ok apply solo set":  withApply(`{"set":{"c":"Mago"}}`),
		"apply vuoto":        withApply(`{}`),
		"apply calcolato":    withApply(`{"set":{"d":1}}`),
		"apply set lista":    withApply(`{"set":{"l":[]}}`),
		"apply valore":       withApply(`{"set":{"a":"tre"}}`),
		"apply append":       withApply(`{"append":"c","level":"a","items":[{"level":1,"name":"X"}]}`),
		"apply level":        withApply(`{"append":"f","level":"c","items":[{"level":1,"name":"X"}]}`),
		"apply senza level":  withApply(`{"append":"f","items":[{"level":1,"name":"X"}]}`),
		"apply senza nome":   withApply(`{"append":"f","level":"a","items":[{"level":1}]}`),
		"apply livello":      withApply(`{"append":"f","level":"a","items":[{"level":-1,"name":"X"}]}`),
		"apply chiave":       withApply(`{"set":{"c":"x"},"run":1}`),
		"apply senza scheda": strings.Replace(withApply(`{"set":{"c":"x"}}`), `"sheet":"pg",`, ``, 1),
	}
	for name, c := range ccases {
		fsys := fstest.MapFS{"module.json": {Data: []byte(comp)}, "pg.json": {Data: []byte(sheetL)}, "c.json": {Data: []byte(c)}}
		_, err := LoadModule(fsys, false)
		if (err == nil) != strings.HasPrefix(name, "ok") {
			t.Errorf("compendio %s: errore = %v", name, err)
		}
	}
	missing := fstest.MapFS{"module.json": {Data: []byte(comp)}, "pg.json": {Data: []byte(sheetL)}}
	if _, err := LoadModule(missing, false); err == nil {
		t.Error("compendio: file mancante accettato")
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
	if m.ID != "esempio" || m.defs["eroe"] == nil || len(m.comp) != 2 {
		t.Fatalf("modulo di esempio: %+v", m)
	}
}

func TestCompendium(t *testing.T) {
	m := srd(t).Get("srd52")
	counts := map[string]int{}
	for _, c := range m.comp {
		counts[c.ID] = c.Count
	}
	for id, min := range map[string]int{"monsters": 300, "spells": 330, "items": 250, "equipment": 155, "classes": 60, "feats": 15, "origins": 13, "rules": 150} {
		if counts[id] < min {
			t.Errorf("raccolta %s: %d voci, attese almeno %d", id, counts[id], min)
		}
	}
	res, _ := m.Search("", "fireb", "", "")
	if len(res) == 0 || res[0].ID != "fireball" || res[0].C != "spells" {
		t.Fatalf("ricerca di fireb: %+v", res)
	}
	res, _ = m.Search("monsters", "goblin", "", "")
	if len(res) < 2 {
		t.Fatalf("goblin: %+v", res)
	}
	res, _ = m.Search("spells", "", "level-9", "")
	if len(res) < 10 {
		t.Fatalf("incantesimi di 9° livello: %d", len(res))
	}
	var e struct {
		Size int                        `json:"size"`
		Data map[string]json.RawMessage `json:"data"`
		Text map[string]string          `json:"text"`
	}
	if err := json.Unmarshal(m.Entry("monsters", "goblin-warrior"), &e); err != nil {
		t.Fatal(err)
	}
	if string(e.Data["ac"]) != "15" || string(e.Data["hpRoll"]) != `"3d6"` || e.Size != 1 || !strings.Contains(e.Text["en"], "[[1d20+4|+4]]") {
		t.Fatalf("goblin warrior: %v %d", e.Data, e.Size)
	}
	// una classe: tabella dei livelli e "aggiungi alla scheda"
	var cl struct {
		Text  map[string]string `json:"text"`
		Apply compApply         `json:"apply"`
	}
	if err := json.Unmarshal(m.Entry("classes", "ranger"), &cl); err != nil {
		t.Fatal(err)
	}
	if string(cl.Apply.Set["class"]) != `{"en":"Ranger","it":"Ranger"}` || string(cl.Apply.Set["hitDie"]) != `"d10"` || cl.Apply.Append != "classFeatures" ||
		len(cl.Apply.Items) < 15 || cl.Apply.Items[0].Level != 1 || !strings.Contains(cl.Text["en"], "| 20 | +6 | Foe Slayer |") {
		t.Fatalf("ranger: %+v", cl.Apply)
	}
	if n := string(cl.Apply.Items[1].Name); !strings.Contains(n, `"it":"Nemico prescelto"`) || !strings.Contains(cl.Text["it"], "#### Livello 1: Nemico prescelto") {
		t.Fatalf("ranger tradotto: %s", n)
	}
	// i nomi italiani si cercano come quelli inglesi
	if res, _ := m.Search("spells", "palla di fu", "", "it"); len(res) == 0 || res[0].ID != "fireball" {
		t.Fatalf("ricerca in italiano: %+v", res)
	}
	// regole e condizioni sono tradotte
	var rule struct{ Name, Text map[string]string }
	if err := json.Unmarshal(m.Entry("rules", "prone"), &rule); err != nil || rule.Name["it"] != "Prono" || !strings.Contains(rule.Text["it"], "1,5 metri") {
		t.Fatalf("regola tradotta: %v %+v", err, rule)
	}
	// gli incantesimi sono tradotti, con i dadi e i link intatti
	if err := json.Unmarshal(m.Entry("spells", "fireball"), &rule); err != nil || !strings.Contains(rule.Text["it"], "sfera di 6 metri di raggio") || !strings.Contains(rule.Text["it"], "[[8d6]]") {
		t.Fatalf("incantesimo tradotto: %v %+v", err, rule)
	}
	// origini e talenti: le tabelle delle specie sono ricomposte, e tradotte
	rule = struct{ Name, Text map[string]string }{}
	if err := json.Unmarshal(m.Entry("origins", "elf"), &rule); err != nil || rule.Name["it"] != "Elfo" ||
		!strings.Contains(rule.Text["en"], "| Lineage | Level 1 | Level 3 | Level 5 |") || !strings.Contains(rule.Text["it"], "| Elfo dei boschi |") {
		t.Fatalf("elfo: %v %+v", err, rule)
	}
	if err := json.Unmarshal(m.Entry("origins", "human"), &rule); err != nil || strings.Contains(rule.Text["en"], "Fiendish") {
		t.Fatalf("umano: %v %+v", err, rule)
	}
	if err := json.Unmarshal(m.Entry("feats", "alert"), &rule); err != nil || rule.Name["it"] != "Allerta" {
		t.Fatalf("talento tradotto: %v %+v", err, rule)
	}
	// equipaggiamento: pesi in chilogrammi, monete italiane, dati della scheda tradotti
	var eq struct {
		Name, Text map[string]string
		Data       map[string]json.RawMessage
	}
	if err := json.Unmarshal(m.Entry("equipment", "dagger"), &eq); err != nil || eq.Name["it"] != "Pugnale" ||
		!strings.Contains(eq.Text["it"], "Lancio (gittata 6/18) | Intaccare | 0,5 kg | 2 MO |") ||
		string(eq.Data["type"]) != `{"en":"Piercing","it":"perforanti"}` || string(eq.Data["dmg"]) != `"1d4"` {
		t.Fatalf("pugnale: %v %+v", err, eq)
	}
	// gli oggetti dell'ultima pagina ci sono, e la tabella dei pesi non è più nelle munizioni
	if err := json.Unmarshal(m.Entry("equipment", "waterskin"), &eq); err != nil || !strings.Contains(eq.Text["en"], "**Weight:** 5 lb. (full)") {
		t.Fatalf("otre: %v %+v", err, eq)
	}
	if err := json.Unmarshal(m.Entry("equipment", "ammunition"), &eq); err != nil || strings.Contains(eq.Text["en"], "Adventuring Gear") {
		t.Fatalf("munizioni: %v %+v", err, eq)
	}
	// oggetti magici: nome e note tradotti, tabelle ricomposte dall'estrattore
	if err := json.Unmarshal(m.Entry("items", "bag-of-holding"), &eq); err != nil || eq.Name["it"] != "Borsa conservante" ||
		!strings.Contains(string(eq.Data["notes"]), `"it":"Oggetto meraviglioso, non comune"`) {
		t.Fatalf("borsa conservante: %v %+v", err, eq)
	}
	if err := json.Unmarshal(m.Entry("items", "apparatus-of-the-crab"), &eq); err != nil ||
		!strings.Contains(eq.Text["en"], "| Lever | Up | Down |") || !strings.Contains(eq.Text["it"], "| Leva | Su | Giù |") {
		t.Fatalf("apparato del gambero: %v %+v", err, eq)
	}
	if err := json.Unmarshal(m.Entry("items", "staff-of-healing"), &eq); err != nil || !strings.Contains(eq.Text["it"], "| Cura ferite di massa | 5 |") {
		t.Fatalf("bastone della guarigione: %v %+v", err, eq)
	}
	if err := json.Unmarshal(m.Entry("monsters", "goblin-warrior"), &eq); err != nil || eq.Name["it"] != "Guerriero goblin" ||
		!strings.Contains(eq.Text["it"], "**CA** 15") || !strings.Contains(eq.Text["it"], "#### Azioni") ||
		!strings.Contains(string(eq.Data["attacks"]), `"name":"Scimitarra"`) {
		t.Fatalf("guerriero goblin: %v %+v", err, eq)
	}
	if res, _ := m.Search("classes", "", "subclass", ""); len(res) != 12 {
		t.Fatalf("sottoclassi: %d", len(res))
	}
	if m.Entry("monsters", "nope") != nil || m.Entry("nope", "goblin-warrior") != nil {
		t.Fatal("voce inesistente")
	}
}

// Il master mette un mostro del compendio sulla mappa: token e scheda collegati, con i dati del modulo.
func TestCompPlace(t *testing.T) {
	g, gm := NewGame("BAKO-1234", "Prova", "segreta", "Mara", srd(t).Get("srd52"))
	pl, _ := g.Join("Arianna", "", never)
	place := func(p *Player, c, e string) (Result, error) {
		return g.Apply(p, &Action{Type: "comp.place", C: c, Entry: e, X: ptr(3), Y: ptr(2)})
	}
	if _, err := place(pl, "monsters", "goblin-warrior"); err != ErrForbidden {
		t.Fatal("solo il master mette mostri sulla mappa")
	}
	if _, err := place(gm, "spells", "fireball"); err != ErrNotFound {
		t.Fatal("un incantesimo non va sulla mappa")
	}
	if _, err := place(gm, "monsters", "nope"); err != ErrNotFound {
		t.Fatal("voce inesistente")
	}
	res, err := place(gm, "monsters", "adult-red-dragon")
	if err != nil || res.Sheet == nil {
		t.Fatal(err)
	}
	sh := res.Sheet
	tk := g.Active().Tokens[len(g.Active().Tokens)-1]
	if tk.Sheet != sh.ID || tk.Name != "Adult Red Dragon" || tk.Size != 3 || tk.X != 3 || tk.Y != 2 {
		t.Fatalf("token: %+v", tk)
	}
	if tk.HP != 256 || tk.HPMax != 256 || string(sh.Values["ac"]) != "19" || sh.Owner != "" || sh.Kind != "monster" {
		t.Fatalf("PF %d/%d, valori %v", tk.HP, tk.HPMax, sh.Values)
	}
}
