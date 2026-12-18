package main

import (
	"bytes"
	"compress/gzip"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"regexp"
	"sort"
	"strings"
)

// Il compendio di un modulo: raccolte di voci (mostri, incantesimi, oggetti, regole…).
// Il server le legge all'avvio e tiene un indice dei nomi: il browser chiede i
// risultati di una ricerca e poi la singola voce, mai tutto il compendio.

type CompRef struct {
	ID   string `json:"id"`
	File string `json:"file"`
}

// Collection è una raccolta del compendio.
type Collection struct {
	ID    string `json:"id"`
	Label string `json:"label"`
	Sheet string `json:"sheet,omitempty"` // tipo di scheda a cui vanno i dati delle voci
	List  string `json:"list,omitempty"`  // se c'è: le voci diventano righe di questa lista della scheda
	Count int    `json:"count"`

	entries []compEntry
	byID    map[string]int
}

type compEntry struct {
	ID      string                     `json:"id"`
	Name    json.RawMessage            `json:"name"`    // testo, o testo per lingua
	Summary json.RawMessage            `json:"summary"` // idem
	Tags    []string                   `json:"tags"`
	Size    int                        `json:"size"` // caselle occupate dal token (mostri)
	List    string                     `json:"list"` // lista diversa da quella della raccolta
	Data    map[string]json.RawMessage `json:"data"`
	Text    json.RawMessage            `json:"text"`
	Apply   *compApply                 `json:"apply"` // "aggiungi alla scheda" per classi e simili

	search []string          // nomi in minuscolo, in tutte le lingue
	names  map[string]string // nomi per lingua ("" se uno solo), in minuscolo
	raw    []byte            // la voce completa, già in JSON
}

// compApply: cosa scrive nella scheda "Aggiungi alla mia scheda" su una voce come una
// classe: alcuni campi (set) e, in un campo di testo (append), una riga per ogni
// elemento fino al livello del personaggio (letto dal campo level).
type compApply struct {
	Set    map[string]json.RawMessage `json:"set"`
	Append string                     `json:"append"`
	Level  string                     `json:"level"`
	Items  []applyItem                `json:"items"`
}

type applyItem struct {
	Level int             `json:"level"`
	Name  json.RawMessage `json:"name"`
	Text  json.RawMessage `json:"text"`
}

const maxApplyItems = 100

type collectionFile struct {
	Label   string      `json:"label"`
	Sheet   string      `json:"sheet"`
	List    string      `json:"list"`
	Entries []compEntry `json:"entries"`
}

var entryIDRe = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,79}$`)

const (
	maxEntries   = 5000
	maxEntryText = 200 << 10
)

// localized legge un testo semplice o un oggetto lingua → testo.
func localized(raw json.RawMessage) (map[string]string, error) {
	if len(raw) == 0 {
		return nil, errors.New("manca")
	}
	var s string
	if json.Unmarshal(raw, &s) == nil {
		return map[string]string{"": s}, nil
	}
	m := map[string]string{}
	if err := json.Unmarshal(raw, &m); err != nil || len(m) == 0 {
		return nil, errors.New("deve essere un testo o un oggetto lingua → testo")
	}
	return m, nil
}

func (m *Module) loadCompendium(fsys fs.FS, refs []CompRef) error {
	if len(refs) > 30 {
		return errors.New("module.json: al massimo 30 raccolte nel compendio")
	}
	seen := map[string]bool{}
	for _, ref := range refs {
		if !fieldIDRe.MatchString(ref.ID) || seen[ref.ID] {
			return fmt.Errorf("module.json: raccolta %q non valida o ripetuta", ref.ID)
		}
		seen[ref.ID] = true
		var cf collectionFile
		if err := readJSONFile(fsys, ref.File, &cf); err != nil {
			return err
		}
		c := &Collection{ID: ref.ID, Label: cf.Label, Sheet: cf.Sheet, List: cf.List, entries: cf.Entries, byID: map[string]int{}}
		if c.Label == "" {
			c.Label = ref.ID
		}
		if err := m.checkCollection(c); err != nil {
			return fmt.Errorf("%s: %v", ref.File, err)
		}
		c.Count = len(c.entries)
		m.comp = append(m.comp, c)
	}
	return nil
}

func (m *Module) checkCollection(c *Collection) error {
	if len(c.entries) > maxEntries {
		return fmt.Errorf("troppe voci (al massimo %d)", maxEntries)
	}
	var def *SheetDef
	if c.Sheet != "" {
		if def = m.defs[c.Sheet]; def == nil {
			return fmt.Errorf("sheet: il tipo di scheda %q non esiste", c.Sheet)
		}
	}
	if c.List != "" && (def == nil || def.Fields[c.List] == nil || def.Fields[c.List].Type != "list") {
		return fmt.Errorf("list: %q non è una lista della scheda %q", c.List, c.Sheet)
	}
	for i := range c.entries {
		e := &c.entries[i]
		if !entryIDRe.MatchString(e.ID) {
			return fmt.Errorf("voce %d: id %q non valido (minuscole, cifre e trattini)", i+1, e.ID)
		}
		if _, dup := c.byID[e.ID]; dup {
			return fmt.Errorf("voce %s: id ripetuto", e.ID)
		}
		c.byID[e.ID] = i
		names, err := localized(e.Name)
		if err != nil {
			return fmt.Errorf("voce %s: name %v", e.ID, err)
		}
		e.names = map[string]string{}
		for l, n := range names {
			e.names[l] = strings.ToLower(n)
		}
		for _, l := range sortedKeys(names) {
			e.search = append(e.search, e.names[l])
		}
		if len(e.Summary) > 0 {
			if _, err := localized(e.Summary); err != nil {
				return fmt.Errorf("voce %s: summary %v", e.ID, err)
			}
		}
		if len(e.Text) > maxEntryText {
			return fmt.Errorf("voce %s: testo troppo lungo", e.ID)
		}
		if len(e.Text) > 0 {
			if _, err := localized(e.Text); err != nil {
				return fmt.Errorf("voce %s: text %v", e.ID, err)
			}
		}
		if e.Size < 0 || e.Size > 4 {
			return fmt.Errorf("voce %s: size va da 1 a 4", e.ID)
		}
		if err := checkEntryData(e, c, def); err != nil {
			return fmt.Errorf("voce %s: %v", e.ID, err)
		}
		if err := checkApply(e.Apply, def); err != nil {
			return fmt.Errorf("voce %s: apply: %v", e.ID, err)
		}
		raw, err := json.Marshal(map[string]any{
			"id": e.ID, "c": c.ID, "name": e.Name, "summary": e.Summary, "tags": e.Tags,
			"size": e.Size, "list": e.List, "data": e.Data, "text": e.Text, "apply": e.Apply,
		})
		if err != nil {
			return err
		}
		e.raw = raw
	}
	return nil
}

// checkEntryData controlla i dati di una voce con le regole della scheda a cui vanno:
// così un errore del modulo si vede all'avvio e non durante la partita.
func checkEntryData(e *compEntry, c *Collection, def *SheetDef) error {
	if len(e.Data) == 0 {
		return nil
	}
	if def == nil {
		return errors.New("data senza una scheda (sheet) nella raccolta")
	}
	list := e.List
	if list == "" {
		list = c.List
	}
	if list != "" {
		f := def.Fields[list]
		if f == nil || f.Type != "list" {
			return fmt.Errorf("list: %q non è una lista della scheda", list)
		}
		cols := map[string]bool{}
		for _, col := range f.Columns {
			cols[col.Key] = true
		}
		for k := range e.Data {
			if !cols[k] {
				return fmt.Errorf("data: la colonna %q non esiste nella lista %s", k, list)
			}
		}
		// un valore può essere per lingua: si controlla la riga in ogni lingua
		for _, lang := range dataLangs(e.Data) {
			row, _ := json.Marshal([]any{pickLang(e.Data, lang)})
			if _, err := f.normalize(row); err != nil {
				return fmt.Errorf("data: valori non validi per la lista %s", list)
			}
		}
		return nil
	}
	for k, v := range e.Data {
		f := def.Fields[k]
		if f == nil {
			return fmt.Errorf("data: il campo %q non esiste nella scheda", k)
		}
		if f.Calc != "" {
			return fmt.Errorf("data: il campo %q è calcolato", k)
		}
		if err := checkLocValue(f, v); err != nil {
			return fmt.Errorf("data: valore non valido per il campo %q", k)
		}
	}
	return nil
}

// byLang legge un valore per lingua ({"it": …, "en": …}); nil se non lo è.
func byLang(v json.RawMessage) map[string]json.RawMessage {
	var m map[string]json.RawMessage
	if json.Unmarshal(v, &m) != nil || len(m) == 0 {
		return nil
	}
	for k := range m {
		if !langRe.MatchString(k) {
			return nil
		}
	}
	return m
}

var langRe = regexp.MustCompile(`^[a-z]{2}(-[A-Z]{2})?$`)

// checkLocValue controlla un valore di un campo, uno solo o uno per lingua.
func checkLocValue(f *FieldDef, v json.RawMessage) error {
	if m := byLang(v); m != nil {
		for _, lv := range m {
			if _, err := f.normalize(lv); err != nil {
				return err
			}
		}
		return nil
	}
	_, err := f.normalize(v)
	return err
}

// dataLangs: le lingue usate dai valori di data ("" se nessuno è per lingua).
func dataLangs(data map[string]json.RawMessage) []string {
	seen := map[string]bool{}
	var out []string
	for _, v := range data {
		for l := range byLang(v) {
			if !seen[l] {
				seen[l] = true
				out = append(out, l)
			}
		}
	}
	if len(out) == 0 {
		out = []string{""}
	}
	return out
}

// pickLang: i valori di data in una lingua (o nella prima che c'è).
func pickLang(data map[string]json.RawMessage, lang string) map[string]json.RawMessage {
	out := map[string]json.RawMessage{}
	for k, v := range data {
		m := byLang(v)
		if m == nil {
			out[k] = v
			continue
		}
		if lv, ok := m[lang]; ok {
			out[k] = lv
			continue
		}
		// lingua mancante: l'inglese, altrimenti la prima in ordine alfabetico (sempre la stessa)
		if lv, ok := m["en"]; ok {
			out[k] = lv
			continue
		}
		first := ""
		for l := range m {
			if first == "" || l < first {
				first = l
			}
		}
		out[k] = m[first]
	}
	return out
}

// checkApply controlla "apply" con le regole della scheda, come checkEntryData.
func checkApply(a *compApply, def *SheetDef) error {
	if a == nil {
		return nil
	}
	if def == nil {
		return errors.New("serve una scheda (sheet) nella raccolta")
	}
	if len(a.Set) == 0 && len(a.Items) == 0 {
		return errors.New("vuoto: servono set o items")
	}
	for k, v := range a.Set {
		f := def.Fields[k]
		if f == nil || f.Calc != "" || f.Type == "list" {
			return fmt.Errorf("set: %q non è un campo della scheda che si può scrivere", k)
		}
		if err := checkLocValue(f, v); err != nil {
			return fmt.Errorf("set: valore non valido per %q", k)
		}
	}
	if len(a.Items) == 0 {
		return nil
	}
	if len(a.Items) > maxApplyItems {
		return fmt.Errorf("items: al massimo %d", maxApplyItems)
	}
	if f := def.Fields[a.Append]; f == nil || f.Calc != "" || f.Type != "textarea" {
		return fmt.Errorf("append: %q non è un campo di testo lungo (textarea) della scheda", a.Append)
	}
	if a.Level == "" {
		a.Level = "level"
	}
	if f := def.Fields[a.Level]; f == nil || f.Type != "number" {
		return fmt.Errorf("level: %q non è un campo numerico della scheda", a.Level)
	}
	for i, it := range a.Items {
		if it.Level < 0 || it.Level > 100 {
			return fmt.Errorf("items %d: level va da 0 a 100", i+1)
		}
		if _, err := localized(it.Name); err != nil {
			return fmt.Errorf("items %d: name %v", i+1, err)
		}
		if len(it.Text) > 0 {
			if _, err := localized(it.Text); err != nil {
				return fmt.Errorf("items %d: text %v", i+1, err)
			}
		}
	}
	return nil
}

// CompResult è una riga dei risultati di ricerca.
type CompResult struct {
	C       string          `json:"c"`
	ID      string          `json:"id"`
	Name    json.RawMessage `json:"name"`
	Summary json.RawMessage `json:"summary,omitempty"`
}

const maxResults = 400

func sortedKeys(m map[string]string) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}

// nameIn: il nome di una voce nella lingua data, o in quella che c'è.
func (e *compEntry) nameIn(lang string) string {
	for _, l := range []string{lang, "", "en"} {
		if n, ok := e.names[l]; ok {
			return n
		}
	}
	return e.search[0]
}

// Search cerca nei nomi (in tutte le lingue) e nelle etichette. Una raccolta vuota cerca in tutte.
// Prima i nomi che iniziano con il testo cercato, poi quelli che lo contengono; a pari merito
// in ordine alfabetico del nome trovato, o del nome nella lingua di chi cerca.
func (m *Module) Search(coll, q, tag, lang string) ([]CompResult, bool) {
	q = strings.ToLower(strings.TrimSpace(q))
	type hit struct {
		rank int
		name string
		r    CompResult
	}
	var hits []hit
	for _, c := range m.comp {
		if coll != "" && c.ID != coll {
			continue
		}
		for i := range c.entries {
			e := &c.entries[i]
			if tag != "" && !containsStr(e.Tags, tag) {
				continue
			}
			rank, key := -1, e.nameIn(lang)
			if q != "" {
				// il nome che corrisponde meglio: prima quello nella lingua di chi cerca
				for _, n := range append([]string{e.nameIn(lang)}, e.search...) {
					switch {
					case strings.HasPrefix(n, q) && (rank != 0 || len(n) < len(key)):
						rank, key = 0, n
					case rank < 0 && strings.Contains(n, q):
						rank, key = 1, n
					}
				}
				if rank < 0 && containsStr(e.Tags, q) {
					rank = 2
				}
			} else {
				rank = 0
			}
			if rank < 0 {
				continue
			}
			hits = append(hits, hit{rank, key, CompResult{C: c.ID, ID: e.ID, Name: e.Name, Summary: e.Summary}})
		}
	}
	sort.SliceStable(hits, func(i, j int) bool {
		if hits[i].rank != hits[j].rank {
			return hits[i].rank < hits[j].rank
		}
		return hits[i].name < hits[j].name
	})
	more := len(hits) > maxResults
	if more {
		hits = hits[:maxResults]
	}
	out := make([]CompResult, len(hits))
	for i, h := range hits {
		out[i] = h.r
	}
	return out, more
}

// compEntry trova una voce e la sua raccolta (nil se il modulo non c'è).
func (m *Module) compEntry(coll, id string) (*Collection, *compEntry) {
	if m == nil {
		return nil, nil
	}
	for _, c := range m.comp {
		if c.ID == coll {
			if i, ok := c.byID[id]; ok {
				return c, &c.entries[i]
			}
		}
	}
	return nil, nil
}

// title è il nome che la voce dà alla scheda e al token: il campo titolo dei dati, o il nome della voce.
func (e *compEntry) title(def *SheetDef, data map[string]json.RawMessage, lang string) string {
	var s string
	if def != nil && def.Title != "" && json.Unmarshal(data[def.Title], &s) == nil && s != "" {
		return s
	}
	names, _ := localized(e.Name)
	for _, l := range []string{lang, "", "en", "it"} {
		if names[l] != "" {
			return names[l]
		}
	}
	for _, n := range names {
		return n
	}
	return "?"
}

// Entry restituisce una voce completa, in JSON.
func (m *Module) Entry(coll, id string) []byte {
	for _, c := range m.comp {
		if c.ID == coll {
			if i, ok := c.byID[id]; ok {
				return c.entries[i].raw
			}
		}
	}
	return nil
}

func containsStr(list []string, s string) bool {
	for _, x := range list {
		if x == s {
			return true
		}
	}
	return false
}

// gunzip, per i file del modulo compressi (.json.gz): i compendi grandi pesano un quarto.
func gunzipLimited(b []byte, limit int64) ([]byte, error) {
	zr, err := gzip.NewReader(bytes.NewReader(b))
	if err != nil {
		return nil, err
	}
	defer zr.Close()
	var out bytes.Buffer
	n, err := out.ReadFrom(io.LimitReader(zr, limit+1))
	if err != nil {
		return nil, err
	}
	if n > limit {
		return nil, errors.New("file troppo grande una volta decompresso")
	}
	return out.Bytes(), nil
}
