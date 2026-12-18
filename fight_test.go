package main

import (
	"archive/zip"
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
	"testing/fstest"
)

// Combattimento: ordine, turni, round, condizioni a tempo, permessi e segreti.
func TestFight(t *testing.T) {
	g, gm := NewGame("BAKO-1234", "Prova", "segreta", "Mara", nil)
	pl, _ := g.Join("Arianna", "", never)
	other, _ := g.Join("Bruno", "", never)
	add := func(name, owner string, hidden bool) *Token {
		g.Apply(gm, &Action{Type: "token.add", Name: &name, Owner: &owner, Hidden: &hidden, X: ptr(1), Y: ptr(1)})
		s := g.Active()
		return s.Tokens[len(s.Tokens)-1]
	}
	a := add("Arianna", pl.ID, false)
	b := add("Bruno", other.ID, false)
	gob := add("Goblin", "", false)
	ogre := add("Ogre", "", true)
	s := g.Active()

	if _, err := g.Apply(pl, &Action{Type: "fight.join", IDs: []string{gob.ID}}); err != ErrForbidden {
		t.Fatal("un giocatore non mette in combattimento i mostri")
	}
	if _, err := g.Apply(pl, &Action{Type: "fight.start"}); err != ErrForbidden {
		t.Fatal("solo il master inizia")
	}
	if _, err := g.Apply(gm, &Action{Type: "fight.start"}); err != ErrBadInput {
		t.Fatal("senza partecipanti non si inizia")
	}
	if _, err := g.Apply(gm, &Action{Type: "fight.join", IDs: []string{a.ID, b.ID, gob.ID, ogre.ID}}); err != nil {
		t.Fatal(err)
	}
	if _, err := g.Apply(pl, &Action{Type: "fight.init", ID: a.ID, Init: ptr(15)}); err != nil {
		t.Fatal(err)
	}
	if _, err := g.Apply(pl, &Action{Type: "fight.init", ID: b.ID, Init: ptr(30)}); err != ErrForbidden {
		t.Fatal("l'iniziativa degli altri no")
	}
	g.Apply(gm, &Action{Type: "fight.init", ID: b.ID, Init: ptr(9)})
	g.Apply(gm, &Action{Type: "fight.init", ID: ogre.ID, Init: ptr(20)})
	// il master tira per i suoi senza iniziativa: il tiro è segreto
	res, err := g.Apply(gm, &Action{Type: "fight.roll"})
	if err != nil || len(res.More) != 1 || !res.More[0].Secret || gob.Init == nil || *gob.Init < 1 || *gob.Init > 20 {
		t.Fatalf("tiro d'iniziativa: %v %+v", err, res)
	}
	// il giocatore tira per il proprio token con il bonus della scheda: il tiro è pubblico
	res, err = g.Apply(pl, &Action{Type: "fight.roll", ID: a.ID, Bonus: 3})
	if err != nil || res.More[0].Secret || res.More[0].Roll.Expr != "1d20+3" {
		t.Fatalf("tiro del giocatore: %v %+v", err, res.More[0].Roll)
	}
	g.Apply(gm, &Action{Type: "fight.init", ID: a.ID, Init: ptr(15)})
	g.Apply(gm, &Action{Type: "fight.init", ID: gob.ID, Init: ptr(12)})

	order := func() string {
		var n []string
		for _, t := range fightOrder(s) {
			n = append(n, t.Name)
		}
		return strings.Join(n, ",")
	}
	if order() != "Ogre,Arianna,Goblin,Bruno" {
		t.Fatal(order())
	}
	res, err = g.Apply(gm, &Action{Type: "fight.start"})
	if err != nil || s.Fight.Round != 1 || s.Fight.Turn != ogre.ID {
		t.Fatalf("inizio: %v %+v", err, s.Fight)
	}
	// l'ogre è nascosto: il suo nome non si scrive in chat, e i giocatori non sanno di chi è il turno
	if res.Chat.Event.Kind != "start" || res.Chat.Event.Name != "" {
		t.Fatalf("annuncio: %+v", res.Chat.Event)
	}
	if v := g.ViewFor(pl, never); v.Scene.Fight.Turn != "" || !v.Scene.Fight.On {
		t.Fatalf("vista del giocatore: %+v", v.Scene.Fight)
	}
	if _, err := g.Apply(pl, &Action{Type: "fight.next"}); err != ErrForbidden {
		t.Fatal("non è il turno di Arianna")
	}
	g.Apply(gm, &Action{Type: "fight.next"})
	if s.Fight.Turn != a.ID {
		t.Fatal("tocca ad Arianna")
	}
	// Arianna è prona per 1 round e avvelenata finché non la si toglie
	if _, err := g.Apply(other, &Action{Type: "token.conds", ID: a.ID, Conds: []Cond{{Name: "prone"}}}); err != ErrForbidden {
		t.Fatal("le condizioni degli altri no")
	}
	if _, err := g.Apply(pl, &Action{Type: "token.conds", ID: a.ID, Conds: []Cond{{Name: " prone ", Rounds: 1}, {Name: "poisoned"}, {Name: "Prone"}, {Name: ""}}}); err != nil {
		t.Fatal(err)
	}
	if len(a.Conds) != 2 || a.Conds[0].Name != "prone" {
		t.Fatalf("condizioni: %+v", a.Conds)
	}
	if _, err := g.Apply(pl, &Action{Type: "fight.next"}); err != nil || s.Fight.Turn != gob.ID {
		t.Fatalf("fine turno del giocatore: %v", err)
	}
	g.Apply(gm, &Action{Type: "fight.next"}) // Bruno
	res, _ = g.Apply(gm, &Action{Type: "fight.next"})
	if s.Fight.Round != 2 || s.Fight.Turn != ogre.ID || len(a.Conds) != 1 || a.Conds[0].Name != "poisoned" {
		t.Fatalf("nuovo round: %+v %+v", s.Fight, a.Conds)
	}
	if len(res.More) != 2 || res.More[0].Event.Kind != "cond" || res.More[0].Event.Cond != "prone" || res.More[1].Event.Kind != "turn" {
		t.Fatalf("messaggi del nuovo round: %+v", res.More)
	}
	g.Apply(gm, &Action{Type: "fight.prev"})
	if s.Fight.Round != 1 || s.Fight.Turn != b.ID {
		t.Fatalf("indietro: %+v", s.Fight)
	}
	// chi è di turno viene eliminato: tocca al seguente
	g.Apply(gm, &Action{Type: "token.delete", ID: b.ID})
	if s.Fight.Turn != ogre.ID {
		t.Fatalf("dopo l'eliminazione: %+v", s.Fight)
	}
	res, _ = g.Apply(gm, &Action{Type: "fight.end"})
	if s.Fight.On || a.Fight || a.Init != nil || res.Chat.Event.Kind != "end" {
		t.Fatal("fine del combattimento")
	}
	if _, err := g.Apply(gm, &Action{Type: "token.conds", ID: a.ID, Conds: make([]Cond, 13)}); err != ErrFull {
		t.Fatal("troppe condizioni")
	}
}

// Attacco: colpire e danni insieme; il 20 naturale raddoppia i dadi dei danni.
func TestAttack(t *testing.T) {
	g, gm := NewGame("BAKO-1234", "Prova", "segreta", "Mara", nil)
	pl, _ := g.Join("Arianna", "", never)
	res, err := g.Apply(pl, &Action{Type: "attack", Text: "Arco lungo", Atk: "1d20+5", Dmg: "1d8+3", Kind: "perforanti", Secret: true})
	m := res.Chat
	if err != nil || m.Roll == nil || m.Dmg == nil || m.Roll.Label != "Arco lungo" || m.DmgType != "perforanti" || m.Secret {
		t.Fatalf("attacco: %v %+v", err, m)
	}
	if m.Crit != (m.Roll.Parts[0].Results[0] == 20) {
		t.Fatal("critico")
	}
	if doubleDice("1d8+3") != "2d8+3" || doubleDice("2d6+d4-1") != "4d6+2d4-1" {
		t.Fatal(doubleDice("2d6+d4-1"))
	}
	if !natural(&Roll{Parts: []RollPart{{Count: 2, Faces: 20, Results: []int{3, 20}, Dropped: []bool{true, false}}}}, 20) {
		t.Fatal("vantaggio: conta il dado tenuto")
	}
	if _, err := g.Apply(gm, &Action{Type: "attack", Text: "x"}); err != ErrBadInput {
		t.Fatal("attacco vuoto")
	}
	if _, err := g.Apply(gm, &Action{Type: "attack", Atk: "1d20+", Dmg: "1d6"}); err == nil {
		t.Fatal("espressione sbagliata")
	}
	res, _ = g.Apply(gm, &Action{Type: "attack", Dmg: "1d6", Secret: true})
	if !res.Chat.Secret || res.Chat.Roll != nil {
		t.Fatal("solo danni, segreto")
	}
	if res, err := g.Apply(pl, &Action{Type: "ruler", Points: [][2]float64{{1, 1}, {4.333, 2}}}); err != nil || res.Ruler.Points[1][0] != 4.33 || res.Ruler.Name != "Arianna" {
		t.Fatal("righello")
	}
	if _, err := g.Apply(pl, &Action{Type: "ruler", Points: [][2]float64{{1, 1}}}); err != ErrBadInput {
		t.Fatal("righello con un punto")
	}
	s := g.Active()
	cells := strings.Repeat("0", len(s.Fog.Cells))
	if _, err := g.Apply(pl, &Action{Type: "fog.set", Cells: &cells}); err != ErrForbidden {
		t.Fatal("nebbia: solo il master")
	}
	bad := "01x"
	if _, err := g.Apply(gm, &Action{Type: "fog.set", Cells: &bad}); err != ErrBadInput {
		t.Fatal("nebbia sbagliata")
	}
	if _, err := g.Apply(gm, &Action{Type: "fog.set", Cells: &cells}); err != nil || s.Fog.Cells != cells {
		t.Fatal("nebbia")
	}
}

// Esportare e importare: la partita torna uguale, senza password né chiavi, con un codice nuovo.
func TestExportImport(t *testing.T) {
	dir := t.TempDir()
	st, _ := NewStore(dir, nil)
	ts := httptest.NewServer((&Server{store: st, web: fstest.MapFS{}, createPassword: "chiave", maxUpload: 1 << 20}).Routes())
	defer ts.Close()
	room, gm, _ := st.Create("Cripta", "segreta", "Mara", "Ingresso", nil)
	png := []byte("\x89PNG\r\n\x1a\nfinto")
	var pl *Player
	room.With(func(g *Game) {
		pl, _ = g.Join("Arianna", "", never)
		name := "Arianna"
		g.Apply(gm, &Action{Type: "token.add", Name: &name, Owner: &pl.ID, X: ptr(2), Y: ptr(3)})
		g.Apply(gm, &Action{Type: "token.conds", ID: g.Active().Tokens[0].ID, Conds: []Cond{{Name: "prone", Rounds: 2}}})
		g.chat(pl, "ciao")
	})
	// l'immagine della mappa: il nome è l'hash del contenuto
	sum := sha(png)
	img := sum + ".png"
	os.WriteFile(filepath.Join(st.ImgDir(), img), png, 0o644)
	room.With(func(g *Game) { g.Active().Map.Image, g.Active().Map.ImgW, g.Active().Map.ImgH = img, 700, 700 })

	get := func(c *Player, q string) *http.Response {
		req, _ := http.NewRequest("GET", ts.URL+"/api/games/"+roomCode(room)+"/export"+q, nil)
		req.Header.Set("X-Player", c.ID)
		req.Header.Set("X-Secret", c.Secret)
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		return res
	}
	if res := get(pl, ""); res.StatusCode != 403 {
		t.Fatal("solo il master esporta")
	}
	res := get(gm, "?chat=0")
	data, _ := io.ReadAll(res.Body)
	zr, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		t.Fatal(err)
	}
	names := map[string]string{}
	for _, f := range zr.File {
		rc, _ := f.Open()
		b, _ := io.ReadAll(rc)
		names[f.Name] = string(b)
	}
	gj := names["game.json"]
	if names["img/"+img] != string(png) || strings.Contains(gj, gm.Secret) || strings.Contains(gj, "passHash\": \""+"x") || strings.Contains(gj, "ciao") {
		t.Fatalf("contenuto dell'esportazione: %v", gj)
	}
	var ex exportFile
	json.Unmarshal([]byte(gj), &ex)
	if ex.Game.PassHash != "" || ex.Game.Players[0].Secret != "" {
		t.Fatal("password o chiavi esportate")
	}

	imp := func(body []byte, pw, key string) (*http.Response, map[string]any) {
		req, _ := http.NewRequest("POST", ts.URL+"/api/import", bytes.NewReader(body))
		req.Header.Set("X-Password", pw)
		req.Header.Set("X-Create-Password", key)
		req.Header.Set("X-Name", "Nuovo master")
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		out := map[string]any{}
		json.NewDecoder(res.Body).Decode(&out)
		return res, out
	}
	if res, _ := imp(data, "nuova", "sbagliata"); res.StatusCode != 403 {
		t.Fatal("serve la chiave di creazione")
	}
	if res, _ := imp([]byte("non è uno zip"), "nuova", "chiave"); res.StatusCode != 400 {
		t.Fatal("file sbagliato")
	}
	res2, out := imp(data, "nuova", "chiave")
	if res2.StatusCode != 200 || out["code"] == roomCode(room) || out["name"] != "Nuovo master" {
		t.Fatalf("importazione: %d %v", res2.StatusCode, out)
	}
	r2, _ := st.Get(out["code"].(string))
	r2.With(func(g *Game) {
		s := g.Active()
		if !g.CheckPassword("nuova") || g.CheckPassword("segreta") || s.Name != "Ingresso" || len(s.Tokens) != 1 ||
			s.Tokens[0].Conds[0].Name != "prone" || s.Map.Image != img || len(g.Chat) != 0 {
			t.Fatalf("partita importata: %+v", s)
		}
		if p, err := g.Join("Arianna", "", never); err != nil || p.ID != pl.ID || p.Secret == pl.Secret {
			t.Fatal("il giocatore rientra con il suo nome, con una chiave nuova")
		}
		next := g.newID("t")
		for _, tk := range s.Tokens {
			if tk.ID == next {
				t.Fatal("id ripetuto")
			}
		}
	})
	// un modulo che il server non ha: si dice quale
	ex.Game.System = "nope"
	b, _ := json.Marshal(ex)
	var buf bytes.Buffer
	z := zip.NewWriter(&buf)
	f, _ := z.Create("game.json")
	f.Write(b)
	z.Close()
	res3, out := imp(buf.Bytes(), "nuova", "chiave")
	if res3.StatusCode != 409 || out["system"] != "nope" {
		t.Fatalf("modulo mancante: %d %v", res3.StatusCode, out)
	}
}

func roomCode(r *Room) (c string) {
	r.With(func(g *Game) { c = g.Code })
	return
}

func sha(b []byte) string {
	s := sha256.Sum256(b)
	return hex.EncodeToString(s[:])
}
