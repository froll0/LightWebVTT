package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"log"
	"math"
	"os"
	"path"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
)

// Un modulo integra un sistema di gioco: schede (e, più avanti, compendio).
// È una cartella di file JSON, senza codice: vedi docs/SVILUPPARE-MODULI.md.

type Module struct {
	ID          string            `json:"id"`
	Name        map[string]string `json:"name"`
	Description map[string]string `json:"description"`
	Version     string            `json:"version"`
	LVTT        string            `json:"lvtt"`
	Authors     []string          `json:"authors"`
	License     string            `json:"license"`
	Attribution string            `json:"attribution"`
	Languages   []string          `json:"languages"`
	Homepage    string            `json:"homepage"`
	Sheets      map[string]string `json:"sheets"` // tipo di scheda → file
	Compendium  []CompRef         `json:"compendium"`
	Conditions  []CondDef         `json:"conditions"` // condizioni da mettere sui token

	Builtin bool                 `json:"builtin"`
	defs    map[string]*SheetDef // tipi di scheda
	comp    []*Collection        // raccolte del compendio
	payload []byte               // tutto quello che serve al browser, già in JSON
	etag    string
}

// CondDef è una condizione proposta dal modulo. Label e Abbr sono chiavi dei testi del modulo.
type CondDef struct {
	ID    string `json:"id"`
	Label string `json:"label"`
	Abbr  string `json:"abbr"`  // sigla sul token (chiave dei testi); vuota = le prime due lettere del nome
	Entry string `json:"entry"` // voce del compendio, «raccolta/voce»
}

// ActionGroup dice quali righe della scheda diventano azioni nella barra delle azioni:
// le righe di una lista (attacchi: colonne con colpire e danni) o tiri fissi (prove).
type ActionGroup struct {
	Label string      `json:"label"`
	List  string      `json:"list"` // campo lista
	Name  string      `json:"name"` // colonne della lista
	Atk   string      `json:"atk"`
	Dmg   string      `json:"dmg"`
	Type  string      `json:"type"`
	Note  string      `json:"note"`
	Rolls []RollEntry `json:"rolls"` // tiri fissi
}

type RollEntry struct {
	Label string `json:"label"`
	Roll  string `json:"roll"`
}

// SheetDef è un tipo di scheda (es. "character", "monster").
type SheetDef struct {
	Label   string               `json:"label"`
	Title   string               `json:"title"`   // campo che dà il nome alla scheda
	Players bool                 `json:"players"` // i giocatori possono crearne
	Token   TokenLink            `json:"token"`
	Actions []ActionGroup        `json:"actions"`
	Fields  map[string]*FieldDef `json:"fields"`
	Header  json.RawMessage      `json:"header"`
	Tabs    json.RawMessage      `json:"tabs"`
}

// TokenLink dice quali campi della scheda corrispondono a nome e punti ferita del token.
type TokenLink struct {
	Name  string `json:"name"`
	HP    string `json:"hp"`
	HPMax string `json:"hpMax"`
	Init  string `json:"init"` // campo (anche calcolato) con il bonus d'iniziativa
}

type FieldDef struct {
	Type    string          `json:"type"`
	Label   string          `json:"label"`
	Default json.RawMessage `json:"default"`
	Calc    string          `json:"calc"`
	Min     *float64        `json:"min"`
	Max     json.RawMessage `json:"max"` // numero, o formula per i "track"
	MaxLen  int             `json:"maxLen"`
	Options []struct {
		Value json.RawMessage `json:"value"`
		Label string          `json:"label"`
	} `json:"options"`
	Columns []ColumnDef `json:"columns"`
	MaxRows int         `json:"maxRows"`
	Signed  bool        `json:"signed"`
}

type ColumnDef struct {
	Key   string  `json:"key"`
	Label string  `json:"label"`
	Type  string  `json:"type"` // text, number, check
	Roll  string  `json:"roll"` // es. "1d20+{}": {} è il valore della cella
	Width float64 `json:"width"`
}

var (
	moduleIDRe = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,39}$`)
	semverRe   = regexp.MustCompile(`^(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?$`)
	fieldIDRe  = regexp.MustCompile(`^[A-Za-z][A-Za-z0-9_]{0,39}$`)
)

// Registry contiene i moduli disponibili sul server. Si può modificare a server
// acceso (pagina "Moduli del server"): per questo ha un lucchetto.
type Registry struct {
	mu      sync.RWMutex
	mods    map[string]*Module
	dir     string            // cartella dei moduli installati (data/modules)
	folders map[string]string // id → nome della cartella in dir, per i moduli installati
}

func (r *Registry) Get(id string) *Module {
	if r == nil {
		return nil
	}
	r.mu.RLock()
	defer r.mu.RUnlock()
	return r.mods[id]
}

// List restituisce i moduli in ordine di id.
func (r *Registry) List() []*Module {
	r.mu.RLock()
	out := make([]*Module, 0, len(r.mods))
	for _, m := range r.mods {
		out = append(out, m)
	}
	r.mu.RUnlock()
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out
}

// LoadModules carica i moduli inclusi nel programma e quelli installati in dir
// (una sottocartella per modulo). Un modulo con errori viene saltato e segnalato nel log.
func LoadModules(builtin fs.FS, dir string) *Registry {
	r := &Registry{mods: map[string]*Module{}, dir: dir, folders: map[string]string{}}
	add := func(fsys fs.FS, name string, isBuiltin bool) {
		m, err := LoadModule(fsys, isBuiltin)
		if err != nil {
			log.Printf("modulo %q non caricato: %v", name, err)
			return
		}
		if r.mods[m.ID] != nil {
			log.Printf("modulo %q non caricato: esiste già un modulo con id %q", name, m.ID)
			return
		}
		r.mods[m.ID] = m
		if !isBuiltin {
			r.folders[m.ID] = name
		}
	}
	if builtin != nil {
		entries, _ := fs.ReadDir(builtin, ".")
		for _, e := range entries {
			if e.IsDir() {
				sub, _ := fs.Sub(builtin, e.Name())
				add(sub, e.Name(), true)
			}
		}
	}
	if dir != "" {
		cleanModuleDir(dir)
		entries, _ := os.ReadDir(dir)
		for _, e := range entries {
			if e.IsDir() && !strings.HasPrefix(e.Name(), ".") {
				add(os.DirFS(path.Join(dir, e.Name())), e.Name(), false)
			}
		}
	}
	return r
}

const maxModuleFile = 4 << 20

func readJSONFile(fsys fs.FS, name string, v any) error {
	b, err := fs.ReadFile(fsys, name)
	if err != nil {
		return err
	}
	if len(b) > maxModuleFile {
		return fmt.Errorf("%s: file troppo grande", name)
	}
	if strings.HasSuffix(name, ".gz") {
		if b, err = gunzipLimited(b, 8*maxModuleFile); err != nil {
			return fmt.Errorf("%s: %v", name, err)
		}
	}
	dec := json.NewDecoder(bytes.NewReader(b))
	dec.DisallowUnknownFields()
	if err := dec.Decode(v); err != nil {
		return fmt.Errorf("%s: %v", name, err)
	}
	return nil
}

// LoadModule legge e controlla un modulo.
func LoadModule(fsys fs.FS, isBuiltin bool) (*Module, error) {
	m := &Module{}
	if err := readJSONFile(fsys, "module.json", m); err != nil {
		return nil, err
	}
	m.Builtin = isBuiltin
	if !moduleIDRe.MatchString(m.ID) {
		return nil, fmt.Errorf("module.json: id %q non valido (minuscole, cifre e trattini)", m.ID)
	}
	if len(m.Name) == 0 {
		return nil, errors.New("module.json: manca name")
	}
	if !semverRe.MatchString(m.Version) {
		return nil, fmt.Errorf("module.json: version %q non è nel formato 1.2.3", m.Version)
	}
	if strings.TrimSpace(m.License) == "" {
		return nil, errors.New("module.json: manca license (obbligatoria)")
	}
	if !lvttCompatible(m.LVTT, version) {
		return nil, fmt.Errorf("module.json: richiede LightWebVTT %s, questa è la %s", m.LVTT, version)
	}
	if len(m.Languages) == 0 {
		return nil, errors.New("module.json: manca languages")
	}
	if len(m.Sheets) == 0 || len(m.Sheets) > 20 {
		return nil, errors.New("module.json: sheets deve avere da 1 a 20 tipi di scheda")
	}
	if len(m.Conditions) > 60 {
		return nil, errors.New("module.json: al massimo 60 condizioni")
	}
	for _, c := range m.Conditions {
		if !fieldIDRe.MatchString(c.ID) || c.Label == "" {
			return nil, fmt.Errorf("module.json: condizione %q: servono id (lettere e cifre) e label", c.ID)
		}
	}
	m.defs = map[string]*SheetDef{}
	raw := map[string]json.RawMessage{}
	for kind, file := range m.Sheets {
		if !fieldIDRe.MatchString(kind) {
			return nil, fmt.Errorf("module.json: tipo di scheda %q non valido", kind)
		}
		d := &SheetDef{}
		if err := readJSONFile(fsys, file, d); err != nil {
			return nil, err
		}
		if err := d.check(); err != nil {
			return nil, fmt.Errorf("%s: %v", file, err)
		}
		m.defs[kind] = d
		b, _ := fs.ReadFile(fsys, file)
		raw[kind] = json.RawMessage(compactJSON(b))
	}
	lang := map[string]json.RawMessage{}
	for _, l := range m.Languages {
		if !langCodeRe.MatchString(l) {
			return nil, fmt.Errorf("module.json: lingua %q non valida", l)
		}
		dict := map[string]string{}
		err := readJSONFile(fsys, "lang/"+l+".json", &dict)
		if errors.Is(err, fs.ErrNotExist) {
			continue
		}
		if err != nil {
			return nil, err
		}
		b, _ := json.Marshal(dict)
		lang[l] = b
	}
	if err := m.loadCompendium(fsys, m.Compendium); err != nil {
		return nil, err
	}
	comp := m.comp
	if comp == nil {
		comp = []*Collection{}
	}
	p, err := json.Marshal(map[string]any{
		"id": m.ID, "name": m.Name, "version": m.Version, "license": m.License,
		"attribution": m.Attribution, "languages": m.Languages, "sheets": raw, "lang": lang,
		"compendium": comp, "conditions": m.Conditions,
	})
	if err != nil {
		return nil, err
	}
	m.payload = p
	h := sha256.New()
	h.Write(p)
	for _, c := range m.comp {
		for i := range c.entries {
			h.Write(c.entries[i].raw)
		}
	}
	m.etag = `"` + hex.EncodeToString(h.Sum(nil)[:8]) + `"`
	return m, nil
}

func compactJSON(b []byte) []byte {
	var out bytes.Buffer
	if json.Compact(&out, b) != nil {
		return b
	}
	return out.Bytes()
}

// lvttCompatible controlla un requisito ">=X.Y.Z" (vuoto = qualsiasi versione).
func lvttCompatible(req, have string) bool {
	req = strings.TrimSpace(req)
	if req == "" || have == "dev" {
		return true
	}
	want, ok := strings.CutPrefix(req, ">=")
	if !ok {
		return false
	}
	return cmpSemver(have, strings.TrimSpace(want)) >= 0
}

func cmpSemver(a, b string) int {
	pa, pb := semverRe.FindStringSubmatch(a), semverRe.FindStringSubmatch(b)
	if pa == nil || pb == nil {
		return 0
	}
	for i := 1; i <= 3; i++ {
		x, _ := strconv.Atoi(pa[i])
		y, _ := strconv.Atoi(pb[i])
		if x != y {
			if x < y {
				return -1
			}
			return 1
		}
	}
	return 0
}

// ---------- Controllo delle definizioni ----------

var fieldTypes = map[string]bool{"number": true, "text": true, "textarea": true, "check": true, "prof": true, "choice": true, "track": true, "list": true}

func (d *SheetDef) check() error {
	if len(d.Fields) == 0 || len(d.Fields) > 1000 {
		return errors.New("fields deve avere da 1 a 1000 campi")
	}
	for id, f := range d.Fields {
		if !fieldIDRe.MatchString(id) {
			return fmt.Errorf("nome di campo %q non valido (lettere, cifre e _)", id)
		}
		if f.Calc != "" {
			if f.Type != "" {
				return fmt.Errorf("campo %s: un campo calcolato (calc) non ha type", id)
			}
			if err := checkFormula(f.Calc, d.Fields); err != nil {
				return fmt.Errorf("campo %s: %v", id, err)
			}
			continue
		}
		if !fieldTypes[f.Type] {
			return fmt.Errorf("campo %s: type %q sconosciuto", id, f.Type)
		}
		switch f.Type {
		case "choice":
			if len(f.Options) == 0 {
				return fmt.Errorf("campo %s: una scelta (choice) ha bisogno di options", id)
			}
		case "track":
			if len(f.Max) == 0 {
				return fmt.Errorf("campo %s: un track ha bisogno di max", id)
			}
			var s string
			if json.Unmarshal(f.Max, &s) == nil {
				if err := checkFormula(s, d.Fields); err != nil {
					return fmt.Errorf("campo %s: %v", id, err)
				}
			}
		case "list":
			if len(f.Columns) == 0 {
				return fmt.Errorf("campo %s: una lista ha bisogno di columns", id)
			}
			for _, c := range f.Columns {
				if !fieldIDRe.MatchString(c.Key) {
					return fmt.Errorf("campo %s: colonna %q non valida", id, c.Key)
				}
				if c.Type != "" && c.Type != "text" && c.Type != "number" && c.Type != "check" {
					return fmt.Errorf("campo %s: colonna %s: type %q sconosciuto", id, c.Key, c.Type)
				}
				if c.Roll != "" {
					if err := checkRoll(strings.ReplaceAll(c.Roll, "{}", "0"), d.Fields); err != nil {
						return fmt.Errorf("campo %s: colonna %s: %v", id, c.Key, err)
					}
				}
			}
		}
	}
	if err := checkCycles(d.Fields); err != nil {
		return err
	}
	for _, ref := range []string{d.Title, d.Token.Name, d.Token.HP, d.Token.HPMax, d.Token.Init} {
		if ref != "" && d.Fields[ref] == nil {
			return fmt.Errorf("il campo %q indicato in title o token non esiste", ref)
		}
	}
	for _, ref := range []string{d.Token.HP, d.Token.HPMax} {
		if ref != "" && d.Fields[ref].Type != "number" {
			return fmt.Errorf("token: il campo %q deve essere di tipo number", ref)
		}
	}
	if len(d.Actions) > 20 {
		return errors.New("actions: al massimo 20 gruppi")
	}
	for _, g := range d.Actions {
		if g.Label == "" {
			return errors.New("actions: ogni gruppo ha bisogno di label")
		}
		if g.List != "" {
			f := d.Fields[g.List]
			if f == nil || f.Type != "list" {
				return fmt.Errorf("actions: %q non è un campo lista", g.List)
			}
			cols := map[string]bool{}
			for _, c := range f.Columns {
				cols[c.Key] = true
			}
			for _, k := range []string{g.Name, g.Atk, g.Dmg, g.Type, g.Note} {
				if k != "" && !cols[k] {
					return fmt.Errorf("actions: la lista %q non ha la colonna %q", g.List, k)
				}
			}
		} else if len(g.Rolls) == 0 || len(g.Rolls) > 40 {
			return errors.New("actions: un gruppo ha list oppure da 1 a 40 rolls")
		}
	}
	var layout []any
	for _, part := range []json.RawMessage{d.Header, d.Tabs} {
		if len(part) == 0 {
			continue
		}
		var v any
		if err := json.Unmarshal(part, &v); err != nil {
			return err
		}
		layout = append(layout, v)
	}
	return checkLayout(layout, d.Fields)
}

// checkLayout controlla i blocchi della disposizione: campi esistenti, formule e tiri validi.
func checkLayout(v any, fields map[string]*FieldDef) error {
	switch x := v.(type) {
	case []any:
		for _, e := range x {
			if err := checkLayout(e, fields); err != nil {
				return err
			}
		}
	case map[string]any:
		for k, e := range x {
			s, isStr := e.(string)
			switch k {
			case "field", "score", "mod", "prof":
				if isStr && fields[s] == nil {
					return fmt.Errorf("blocco: il campo %q non esiste", s)
				}
			case "fields", "items":
				if list, ok := e.([]any); ok {
					for _, it := range list {
						if s, ok := it.(string); ok && fields[s] == nil {
							return fmt.Errorf("blocco: il campo %q non esiste", s)
						}
					}
				}
			case "value":
				if isStr {
					if err := checkFormula(s, fields); err != nil {
						return fmt.Errorf("blocco: %v", err)
					}
				}
			case "roll":
				if isStr {
					if err := checkRoll(s, fields); err != nil {
						return fmt.Errorf("blocco: %v", err)
					}
				}
			}
			if err := checkLayout(e, fields); err != nil {
				return err
			}
		}
	}
	return nil
}

// ---------- Formule ----------
//
// Una formula è un'espressione aritmetica: numeri, + - * /, parentesi,
// @campo, e le funzioni floor, ceil, round, abs, min, max, pick(i, a, b, …).

var formulaFuncs = map[string]bool{"floor": true, "ceil": true, "round": true, "abs": true, "min": true, "max": true, "pick": true}

type fparser struct {
	s      string
	i      int
	fields map[string]*FieldDef
	refs   []string
}

func checkFormula(s string, fields map[string]*FieldDef) error {
	_, err := parseFormula(s, fields)
	return err
}

func parseFormula(s string, fields map[string]*FieldDef) ([]string, error) {
	if len(s) > 500 {
		return nil, errors.New("formula troppo lunga")
	}
	p := &fparser{s: s, fields: fields}
	if err := p.expr(0); err != nil {
		return nil, fmt.Errorf("formula %q: %v", s, err)
	}
	p.space()
	if p.i < len(p.s) {
		return nil, fmt.Errorf("formula %q: carattere inatteso %q", s, p.s[p.i])
	}
	return p.refs, nil
}

func (p *fparser) space() {
	for p.i < len(p.s) && p.s[p.i] == ' ' {
		p.i++
	}
}

func (p *fparser) peek() byte {
	p.space()
	if p.i < len(p.s) {
		return p.s[p.i]
	}
	return 0
}

func (p *fparser) expr(depth int) error {
	if depth > 30 {
		return errors.New("troppe parentesi")
	}
	if err := p.term(depth); err != nil {
		return err
	}
	for c := p.peek(); c == '+' || c == '-'; c = p.peek() {
		p.i++
		if err := p.term(depth); err != nil {
			return err
		}
	}
	return nil
}

func (p *fparser) term(depth int) error {
	if err := p.unary(depth); err != nil {
		return err
	}
	for c := p.peek(); c == '*' || c == '/'; c = p.peek() {
		p.i++
		if err := p.unary(depth); err != nil {
			return err
		}
	}
	return nil
}

func (p *fparser) unary(depth int) error {
	if c := p.peek(); c == '-' || c == '+' {
		p.i++
		return p.unary(depth + 1)
	}
	return p.primary(depth)
}

func (p *fparser) ident() string {
	start := p.i
	for p.i < len(p.s) && (p.s[p.i] == '_' || p.s[p.i] >= 'a' && p.s[p.i] <= 'z' || p.s[p.i] >= 'A' && p.s[p.i] <= 'Z' || p.i > start && p.s[p.i] >= '0' && p.s[p.i] <= '9') {
		p.i++
	}
	return p.s[start:p.i]
}

func (p *fparser) primary(depth int) error {
	c := p.peek()
	switch {
	case c >= '0' && c <= '9' || c == '.':
		start := p.i
		for p.i < len(p.s) && (p.s[p.i] >= '0' && p.s[p.i] <= '9' || p.s[p.i] == '.') {
			p.i++
		}
		if _, err := strconv.ParseFloat(p.s[start:p.i], 64); err != nil {
			return fmt.Errorf("numero %q non valido", p.s[start:p.i])
		}
	case c == '@':
		p.i++
		name := p.ident()
		if name == "" {
			return errors.New("manca il nome del campo dopo @")
		}
		if p.fields[name] == nil {
			return fmt.Errorf("il campo @%s non esiste", name)
		}
		p.refs = append(p.refs, name)
	case c == '(':
		p.i++
		if err := p.expr(depth + 1); err != nil {
			return err
		}
		if p.peek() != ')' {
			return errors.New("manca una parentesi chiusa")
		}
		p.i++
	case c >= 'a' && c <= 'z':
		name := p.ident()
		if !formulaFuncs[name] {
			return fmt.Errorf("funzione %q sconosciuta", name)
		}
		if p.peek() != '(' {
			return fmt.Errorf("%s va seguita da (", name)
		}
		p.i++
		for {
			if err := p.expr(depth + 1); err != nil {
				return err
			}
			if p.peek() == ',' {
				p.i++
				continue
			}
			break
		}
		if p.peek() != ')' {
			return errors.New("manca una parentesi chiusa")
		}
		p.i++
	case c == 0:
		return errors.New("formula incompleta")
	default:
		return fmt.Errorf("carattere inatteso %q", c)
	}
	return nil
}

// checkCycles impedisce che un campo calcolato dipenda da se stesso.
func checkCycles(fields map[string]*FieldDef) error {
	deps := map[string][]string{}
	for id, f := range fields {
		if f.Calc != "" {
			refs, _ := parseFormula(f.Calc, fields)
			deps[id] = refs
		}
	}
	state := map[string]int{} // 1 = in visita, 2 = fatto
	var visit func(string) error
	visit = func(id string) error {
		switch state[id] {
		case 1:
			return fmt.Errorf("il campo calcolato %s dipende da se stesso", id)
		case 2:
			return nil
		}
		state[id] = 1
		for _, d := range deps[id] {
			if err := visit(d); err != nil {
				return err
			}
		}
		state[id] = 2
		return nil
	}
	for id := range deps {
		if err := visit(id); err != nil {
			return err
		}
	}
	return nil
}

// checkRoll controlla un tiro come "1d20+@forMod": i campi esistono e,
// sostituendoli con 0, l'espressione è un tiro valido.
// {campo} viene sostituito dal testo del campo (es. una formula di dadi scritta nella scheda);
// {} è il valore della cella, nelle colonne delle liste.
var (
	refRe      = regexp.MustCompile(`@[A-Za-z][A-Za-z0-9_]*`)
	textRefRe  = regexp.MustCompile(`\{([A-Za-z0-9_]*)\}`)
	langCodeRe = regexp.MustCompile(`^[a-z]{2}$`)
)

func checkRoll(s string, fields map[string]*FieldDef) error {
	var err error
	missing := func(name string) {
		if fields[name] == nil && err == nil {
			err = fmt.Errorf("tiro %q: il campo %s non esiste", s, name)
		}
	}
	expr := textRefRe.ReplaceAllStringFunc(s, func(r string) string {
		if name := r[1 : len(r)-1]; name != "" {
			missing(name)
		}
		return "0"
	})
	expr = refRe.ReplaceAllStringFunc(expr, func(r string) string {
		missing(r[1:])
		return "0"
	})
	if err != nil {
		return err
	}
	if _, e := ParseRoll(expr); e != nil {
		return fmt.Errorf("tiro %q non valido", s)
	}
	return nil
}

// ---------- Valori delle schede ----------

// normalize controlla un valore inviato da un client per il campo f e lo restituisce pulito.
func (f *FieldDef) normalize(raw json.RawMessage) (json.RawMessage, error) {
	if f.Calc != "" {
		return nil, ErrBadInput
	}
	switch f.Type {
	case "number":
		var n float64
		if json.Unmarshal(raw, &n) != nil || math.IsNaN(n) || math.IsInf(n, 0) {
			return nil, ErrBadInput
		}
		n = math.Max(-1e9, math.Min(1e9, n))
		if f.Min != nil {
			n = math.Max(*f.Min, n)
		}
		var mx float64
		if json.Unmarshal(f.Max, &mx) == nil {
			n = math.Min(mx, n)
		}
		return json.Marshal(n)
	case "text", "textarea":
		var s string
		if json.Unmarshal(raw, &s) != nil {
			return nil, ErrBadInput
		}
		lim := f.MaxLen
		if lim <= 0 {
			lim = 200
			if f.Type == "textarea" {
				lim = 5000
			}
		}
		return json.Marshal(truncate(s, lim))
	case "check":
		var b bool
		if json.Unmarshal(raw, &b) != nil {
			return nil, ErrBadInput
		}
		return json.Marshal(b)
	case "prof", "track":
		var n int
		if json.Unmarshal(raw, &n) != nil {
			return nil, ErrBadInput
		}
		hi := 100
		if f.Type == "prof" {
			hi = 2
		}
		return json.Marshal(clamp(n, 0, hi))
	case "choice":
		for _, o := range f.Options {
			if bytes.Equal(compactJSON(o.Value), compactJSON(raw)) {
				return compactJSON(raw), nil
			}
		}
		return nil, ErrBadInput
	case "list":
		var rows []map[string]json.RawMessage
		if json.Unmarshal(raw, &rows) != nil {
			return nil, ErrBadInput
		}
		maxRows := f.MaxRows
		if maxRows <= 0 {
			maxRows = 100
		}
		if len(rows) > maxRows {
			return nil, ErrFull
		}
		cols := map[string]ColumnDef{}
		for _, c := range f.Columns {
			cols[c.Key] = c
		}
		out := make([]map[string]any, 0, len(rows))
		for _, row := range rows {
			clean := map[string]any{}
			for k, v := range row {
				c, ok := cols[k]
				if !ok {
					continue
				}
				switch c.Type {
				case "number":
					var n float64
					if json.Unmarshal(v, &n) != nil || math.IsNaN(n) || math.IsInf(n, 0) {
						return nil, ErrBadInput
					}
					clean[k] = n
				case "check":
					var b bool
					if json.Unmarshal(v, &b) != nil {
						return nil, ErrBadInput
					}
					clean[k] = b
				default:
					var s string
					if json.Unmarshal(v, &s) != nil {
						return nil, ErrBadInput
					}
					clean[k] = truncate(s, 300)
				}
			}
			out = append(out, clean)
		}
		return json.Marshal(out)
	}
	return nil, ErrBadInput
}
