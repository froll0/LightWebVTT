package main

import (
	"bufio"
	"bytes"
	"compress/gzip"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"testing/fstest"
	"time"
)

func ptr[T any](v T) *T { return &v }

func never(string) bool { return false }

func TestParseRoll(t *testing.T) {
	for range 200 {
		r, err := ParseRoll("2d6+3")
		if err != nil {
			t.Fatal(err)
		}
		if r.Total < 5 || r.Total > 15 || len(r.Parts) != 2 {
			t.Fatalf("2d6+3 = %+v", r)
		}
		r, _ = ParseRoll("4d6kh3")
		if r.Total < 3 || r.Total > 18 {
			t.Fatalf("4d6kh3 = %d", r.Total)
		}
		dropped := 0
		for _, d := range r.Parts[0].Dropped {
			if d {
				dropped++
			}
		}
		if dropped != 1 {
			t.Fatalf("4d6kh3 dropped %d", dropped)
		}
		r, _ = ParseRoll("2d20kl1-1")
		if r.Total < 0 || r.Total > 19 {
			t.Fatalf("2d20kl1-1 = %d", r.Total)
		}
	}
	r, err := ParseRoll("d20 + 4 # Percezione")
	if err != nil || r.Label != "Percezione" || r.Expr != "d20+4" {
		t.Fatalf("label: %+v %v", r, err)
	}
	if r, _ := ParseRoll("d%"); r.Parts[0].Faces != 100 {
		t.Fatal("d% should be d100")
	}
	for _, bad := range []string{"", "abc", "1d1", "101d6", "2d6++3", "d", "3d6k4", "1d20 2", "999999999"} {
		if _, err := ParseRoll(bad); err == nil {
			t.Errorf("%q should fail", bad)
		}
	}
}

func TestPermissionsAndVisibility(t *testing.T) {
	g, gm := NewGame("BAKO-1234", "Prova", "segreta", "Mara", nil)
	if !g.CheckPassword("segreta") || g.CheckPassword("altra") {
		t.Fatal("password check")
	}
	pl, err := g.Join("Arianna", "", never)
	if err != nil {
		t.Fatal(err)
	}
	other, _ := g.Join("Bruno", "", never)
	if _, err := g.Join("arianna", "", func(string) bool { return true }); err != ErrNameInUse {
		t.Fatal("name in use while online expected")
	}
	if p, _ := g.Join("Arianna", "", never); p != pl {
		t.Fatal("offline player should be taken over")
	}
	if p, err := g.Join("", "segreta", never); err != nil || p != gm {
		t.Fatal("gm rejoin with password")
	}
	if _, err := g.Join("", "sbagliata", never); err != ErrForbidden {
		t.Fatal("wrong gm password should be forbidden")
	}

	// solo il master aggiunge token
	if _, err := g.Apply(pl, &Action{Type: "token.add"}); err != ErrForbidden {
		t.Fatal("player token.add should be forbidden")
	}
	g.Apply(gm, &Action{Type: "token.add", Name: ptr("Arianna"), X: ptr(1), Y: ptr(1), Owner: ptr(pl.ID), HP: ptr(10), HPMax: ptr(10)})
	g.Apply(gm, &Action{Type: "token.add", Name: ptr("Ogre"), X: ptr(5), Y: ptr(5), Hidden: ptr(true)})
	g.Apply(gm, &Action{Type: "token.add", Name: ptr("Goblin"), X: ptr(8), Y: ptr(8)})
	s := g.Active()
	mine, ogre, goblin := s.Tokens[0], s.Tokens[1], s.Tokens[2]

	// il giocatore muove il proprio token ma non può rinominarlo né muovere gli altri
	if _, err := g.Apply(pl, &Action{Type: "token.update", ID: mine.ID, X: ptr(3), Name: ptr("X"), Hidden: ptr(true)}); err != nil {
		t.Fatal(err)
	}
	if mine.X != 3 || mine.Name != "Arianna" || mine.Hidden {
		t.Fatalf("player edit leaked: %+v", mine)
	}
	if _, err := g.Apply(other, &Action{Type: "token.update", ID: mine.ID, X: ptr(4)}); err != ErrForbidden {
		t.Fatal("other player should not move my token")
	}
	// fuori dalla mappa viene riportato dentro
	g.Apply(gm, &Action{Type: "token.update", ID: goblin.ID, X: ptr(9999), Y: ptr(-5)})
	if goblin.X != s.Map.Cols-1 || goblin.Y != 0 {
		t.Fatalf("clamp: %d,%d", goblin.X, goblin.Y)
	}

	ids := func(v *View) string {
		var b []string
		for _, t := range v.Scene.Tokens {
			b = append(b, t.Name)
		}
		return strings.Join(b, ",")
	}
	if got := ids(g.ViewFor(pl, never)); got != "Arianna,Goblin" {
		t.Fatalf("player sees %q", got)
	}
	if got := ids(g.ViewFor(gm, never)); got != "Arianna,Ogre,Goblin" {
		t.Fatalf("gm sees %q", got)
	}
	// nebbia accesa e tutta coperta: il giocatore vede solo il proprio token
	g.Apply(gm, &Action{Type: "fog.toggle", On: ptr(true)})
	if got := ids(g.ViewFor(pl, never)); got != "Arianna" {
		t.Fatalf("player under fog sees %q", got)
	}
	g.Apply(gm, &Action{Type: "fog.rect", X: ptr(0), Y: ptr(0), W: 30, H: 1})
	if got := ids(g.ViewFor(pl, never)); got != "Arianna,Goblin" {
		t.Fatalf("revealed goblin, player sees %q", got)
	}
	if g.ViewFor(pl, never).Scenes != nil {
		t.Fatal("player must not see the scene list")
	}
	_ = ogre

	// tiri segreti
	m, err := g.chat(gm, "/gr 1d20")
	if err != nil || !m.Secret || m.CanSee(pl) || !m.CanSee(gm) {
		t.Fatal("secret roll visibility")
	}
	if _, err := g.chat(pl, "/r 1d1"); err == nil {
		t.Fatal("bad roll should fail")
	}

	// disegni: il giocatore cancella solo i propri
	g.Apply(pl, &Action{Type: "draw.add", Points: [][2]float64{{1, 1}, {2, 2}}})
	g.Apply(other, &Action{Type: "draw.add", Points: [][2]float64{{1, 1}, {2, 2}}})
	if _, err := g.Apply(pl, &Action{Type: "draw.delete", ID: s.Drawings[1].ID}); err != ErrForbidden {
		t.Fatal("deleting other's drawing should be forbidden")
	}
	g.Apply(pl, &Action{Type: "draw.clear"})
	if len(s.Drawings) != 1 || s.Drawings[0].Author != other.ID {
		t.Fatal("player clear should keep others' drawings")
	}

	// scene
	g.Apply(gm, &Action{Type: "scene.add", Name: ptr("Villaggio")})
	if g.Active().Name != "Villaggio" || len(g.Scenes) != 2 {
		t.Fatal("scene.add")
	}
	g.Apply(gm, &Action{Type: "scene.delete", ID: g.ActiveScene})
	if len(g.Scenes) != 1 || g.Active() != s {
		t.Fatal("scene.delete")
	}
	if _, err := g.Apply(gm, &Action{Type: "scene.delete", ID: s.ID}); err == nil {
		t.Fatal("cannot delete last scene")
	}

	// mappa: le dimensioni in caselle derivano dall'immagine
	img := strings.Repeat("a", 64) + ".png"
	if _, err := g.Apply(gm, &Action{Type: "scene.map", Map: &MapInfo{Image: img, ImgW: 1000, ImgH: 700, Cell: 100, Scale: 1.5, Unit: "m"}}); err != nil {
		t.Fatal(err)
	}
	if s.Map.Cols != 10 || s.Map.Rows != 7 || len(s.Fog.Cells) != 70 {
		t.Fatalf("map %+v fog %d", s.Map, len(s.Fog.Cells))
	}
	if _, err := g.Apply(gm, &Action{Type: "scene.map", Map: &MapInfo{Image: "../../etc/passwd", Cell: 50, Cols: 5, Rows: 5}}); err == nil {
		t.Fatal("bad image name must be refused")
	}
}

// TestHTTPFlow prova l'intero giro: crea, entra, ricevi eventi, agisci, riavvia e ritrova tutto.
func TestHTTPFlow(t *testing.T) {
	dir := t.TempDir()
	web := fstest.MapFS{"index.html": {Data: []byte("home")}, "table.html": {Data: []byte("table")}}
	newServer := func() (*Store, *httptest.Server) {
		st, err := NewStore(dir, nil)
		if err != nil {
			t.Fatal(err)
		}
		return st, httptest.NewServer((&Server{store: st, web: web, maxUpload: 1 << 20}).Routes())
	}
	st, ts := newServer()

	post := func(path string, body any, c *credentials) (*http.Response, map[string]any) {
		b, _ := json.Marshal(body)
		req, _ := http.NewRequest("POST", ts.URL+path, bytes.NewReader(b))
		if c != nil {
			req.Header.Set("X-Player", c.Player)
			req.Header.Set("X-Secret", c.Secret)
		}
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		out := map[string]any{}
		json.NewDecoder(res.Body).Decode(&out)
		return res, out
	}
	creds := func(m map[string]any) *credentials {
		return &credentials{Code: m["code"].(string), Player: m["pid"].(string), Secret: m["secret"].(string)}
	}

	if res, _ := post("/api/games", map[string]string{"name": "Cripta", "password": "12"}, nil); res.StatusCode != 400 {
		t.Fatal("short password should be refused")
	}
	_, out := post("/api/games", map[string]string{"name": "Cripta", "password": "segreta", "gmName": "Mara"}, nil)
	gm := creds(out)
	code := gm.Code
	_, out = post("/api/games/"+strings.ToLower(code)+"/join", map[string]string{"name": "Arianna"}, nil)
	pl := creds(out)

	// apre il flusso di eventi del giocatore
	req, _ := http.NewRequest("GET", ts.URL+"/api/games/"+code+"/events?pid="+pl.Player+"&secret="+pl.Secret, nil)
	res, err := http.DefaultClient.Do(req)
	if err != nil || res.StatusCode != 200 {
		t.Fatalf("events: %v %v", err, res.Status)
	}
	events := make(chan string, 100)
	go func() {
		sc := bufio.NewScanner(res.Body)
		sc.Buffer(make([]byte, 1<<20), 1<<20)
		var ev string
		for sc.Scan() {
			line := sc.Text()
			if strings.HasPrefix(line, "event: ") {
				ev = line[7:]
			} else if strings.HasPrefix(line, "data: ") {
				events <- ev + " " + line[6:]
			}
		}
	}()
	wait := func(prefix, contains string) string {
		timeout := time.After(3 * time.Second)
		for {
			select {
			case e := <-events:
				if strings.HasPrefix(e, prefix) && strings.Contains(e, contains) {
					return e
				}
			case <-timeout:
				t.Fatalf("event %q containing %q not received", prefix, contains)
			}
		}
	}
	wait("chat-history", "")
	wait("state", `"online":true`)

	if res, _ := post("/api/games/"+code+"/act", map[string]any{"type": "token.add", "name": "Ogre", "hidden": true}, pl); res.StatusCode != 403 {
		t.Fatal("player should not add tokens")
	}
	post("/api/games/"+code+"/act", map[string]any{"type": "token.add", "name": "Goblin", "x": 2, "y": 3}, gm)
	post("/api/games/"+code+"/act", map[string]any{"type": "token.add", "name": "Ogre", "hidden": true}, gm)
	e := wait("state", "Goblin")
	if strings.Contains(e, "Ogre") || strings.Contains(e, gm.Secret) || strings.Contains(e, "passHash") {
		t.Fatal("player state leaks hidden data")
	}
	post("/api/games/"+code+"/act", map[string]any{"type": "chat", "text": "/gr 1d20"}, gm)
	post("/api/games/"+code+"/act", map[string]any{"type": "chat", "text": "/r 1d20 # Furtività"}, pl)
	if e := wait("chat", "Furtività"); strings.Contains(e, `"secret":true`) {
		t.Fatal("player received secret roll")
	}
	if res, out := post("/api/games/"+code+"/act", map[string]any{"type": "chat", "text": "/r 1d1"}, pl); res.StatusCode != 400 || out["error"] != "bad_roll" {
		t.Fatal("bad roll error expected")
	}

	// upload: solo immagini, solo il master
	png := append([]byte("\x89PNG\r\n\x1a\n"), make([]byte, 100)...)
	up := func(c *credentials, data []byte) (int, string) {
		req, _ := http.NewRequest("POST", ts.URL+"/api/games/"+code+"/upload", bytes.NewReader(data))
		req.Header.Set("X-Player", c.Player)
		req.Header.Set("X-Secret", c.Secret)
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		var m map[string]string
		json.NewDecoder(res.Body).Decode(&m)
		return res.StatusCode, m["file"]
	}
	if s, _ := up(pl, png); s != 403 {
		t.Fatal("player upload should be forbidden")
	}
	if s, _ := up(gm, []byte("<script>")); s != 400 {
		t.Fatal("non-image should be refused")
	}
	s, file := up(gm, png)
	if s != 200 || !imageRe.MatchString(file) {
		t.Fatalf("upload: %d %q", s, file)
	}
	r2, err := http.Get(ts.URL + "/img/" + file)
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(r2.Body)
	if !bytes.Equal(body, png) || r2.Header.Get("Content-Type") != "image/png" {
		t.Fatal("image not served back")
	}

	// credenziali sbagliate
	if res, _ := post("/api/games/"+code+"/act", map[string]any{"type": "chat", "text": "ciao"}, &credentials{Player: pl.Player, Secret: "x"}); res.StatusCode != 403 {
		t.Fatal("bad secret accepted")
	}

	// riavvio: la partita deve essere ancora lì
	res.Body.Close()
	ts.Close()
	st.Flush()
	if _, err := os.Stat(dir + "/games/" + code + ".json"); err != nil {
		t.Fatal("game file not saved")
	}
	st2, ts2 := newServer()
	defer ts2.Close()
	room, err := st2.Get(code)
	if err != nil {
		t.Fatal(err)
	}
	room.With(func(g *Game) {
		if len(g.Active().Tokens) != 2 || len(g.Chat) != 2 || g.Auth(pl.Player, pl.Secret) == nil {
			t.Fatalf("state after restart: %d tokens, %d messages", len(g.Active().Tokens), len(g.Chat))
		}
	})
}

// TestGzip: il codice del client viaggia compresso, ma solo a chi lo accetta, e un 304 resta senza corpo.
func TestGzip(t *testing.T) {
	js := strings.Repeat("console.log('LightWebVTT');\n", 200)
	web := fstest.MapFS{"index.html": {Data: []byte("home")}, "js/app.js": {Data: []byte(js), ModTime: time.Unix(1e9, 0)}}
	st, err := NewStore(t.TempDir(), nil)
	if err != nil {
		t.Fatal(err)
	}
	ts := httptest.NewServer((&Server{store: st, web: web, maxUpload: 1 << 20}).Routes())
	defer ts.Close()
	get := func(enc, etag string) *http.Response {
		req, _ := http.NewRequest("GET", ts.URL+"/js/app.js", nil)
		req.Header.Set("Accept-Encoding", enc) // impostandolo a mano, il client non decomprime da solo
		if etag != "" {
			req.Header.Set("If-Modified-Since", etag)
		}
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		return res
	}
	res := get("gzip, br", "")
	if res.Header.Get("Content-Encoding") != "gzip" {
		t.Fatalf("atteso gzip, avuto %q", res.Header.Get("Content-Encoding"))
	}
	zr, err := gzip.NewReader(res.Body)
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(zr)
	res.Body.Close()
	if string(body) != js {
		t.Fatal("contenuto decompresso diverso")
	}
	res = get("identity", "")
	body, _ = io.ReadAll(res.Body)
	res.Body.Close()
	if res.Header.Get("Content-Encoding") != "" || string(body) != js {
		t.Fatal("senza gzip il file deve arrivare così com'è")
	}
	res = get("gzip", time.Now().UTC().Format(http.TimeFormat))
	body, _ = io.ReadAll(res.Body)
	res.Body.Close()
	if res.StatusCode != http.StatusNotModified || len(body) != 0 || res.Header.Get("Content-Encoding") != "" {
		t.Fatalf("304 atteso senza corpo: %d %d %q", res.StatusCode, len(body), res.Header.Get("Content-Encoding"))
	}
}
