package main

import (
	"regexp"
	"sort"
	"strconv"
	"strings"
)

// ---------- Combattimento, condizioni e attacchi ----------

// cleanConds controlla le condizioni inviate da un client.
func cleanConds(in []Cond) ([]Cond, error) {
	if len(in) > maxConds {
		return nil, ErrFull
	}
	out := []Cond{}
	seen := map[string]bool{}
	for _, c := range in {
		n := truncate(strings.Join(strings.Fields(c.Name), " "), maxCondLen)
		if n == "" || seen[strings.ToLower(n)] {
			continue
		}
		seen[strings.ToLower(n)] = true
		out = append(out, Cond{Name: n, Rounds: clamp(c.Rounds, 0, 999)})
	}
	if len(out) == 0 {
		return nil, nil
	}
	return out, nil
}

// fightOrder restituisce i token in combattimento, dall'iniziativa più alta.
// Chi non ha ancora l'iniziativa va in fondo; a parità resta l'ordine della scena.
func fightOrder(s *Scene) []*Token {
	var out []*Token
	for _, t := range s.Tokens {
		if t.Fight {
			out = append(out, t)
		}
	}
	sort.SliceStable(out, func(i, j int) bool {
		a, b := out[i].Init, out[j].Init
		if a == nil || b == nil {
			return a != nil && b == nil
		}
		return *a > *b
	})
	return out
}

// nextInFight restituisce l'id del token che viene dir passi dopo id nell'ordine (dir = 1 o -1).
func nextInFight(s *Scene, id string, dir int) string {
	o := fightOrder(s)
	if len(o) == 0 {
		return ""
	}
	for i, t := range o {
		if t.ID == id {
			return o[(i+dir+len(o))%len(o)].ID
		}
	}
	return o[0].ID
}

// post aggiunge un messaggio alla chat, tenendo solo gli ultimi.
func (g *Game) post(m *Message) *Message {
	m.ID, m.Time = g.newID("m"), now()
	g.Chat = append(g.Chat, m)
	if len(g.Chat) > maxChat {
		g.Chat = append([]*Message(nil), g.Chat[len(g.Chat)-maxChat:]...)
	}
	return m
}

// event scrive in chat un messaggio del tavolo, a nome del master.
func (g *Game) event(e *Event) *Message {
	gm := g.GM()
	m := &Message{Event: e}
	if gm != nil {
		m.AuthorID, m.Author, m.Color = gm.ID, gm.Name, gm.Color
	}
	return g.post(m)
}

// turnEvent annuncia il turno: il nome di un token nascosto non si scrive.
func (g *Game) turnEvent(s *Scene, kind string) *Message {
	e := &Event{Kind: kind, Round: s.Fight.Round}
	if t := findToken(s, s.Fight.Turn); t != nil && !t.Hidden {
		e.Name = t.Name
	}
	return g.event(e)
}

func (g *Game) applyFight(p *Player, s *Scene, a *Action) (Result, error) {
	res := Result{State: true}
	gmOnly := func() error {
		if !p.GM {
			return ErrForbidden
		}
		return nil
	}
	// mine: i token su cui il giocatore può agire
	mine := func(id string) (*Token, error) {
		t := findToken(s, id)
		if t == nil {
			return nil, ErrNotFound
		}
		if !p.GM && t.Owner != p.ID {
			return nil, ErrForbidden
		}
		return t, nil
	}
	switch a.Type {
	case "fight.join":
		// entra (on: true) o esce (on: false) dal combattimento
		on := a.On == nil || *a.On
		ids := a.IDs
		if a.ID != "" {
			ids = append(ids, a.ID)
		}
		if len(ids) == 0 || len(ids) > maxTokens {
			return res, ErrBadInput
		}
		for _, id := range ids {
			t, err := mine(id)
			if err != nil {
				return res, err
			}
			if !on && s.Fight.Turn == t.ID {
				next := nextInFight(s, t.ID, 1)
				if next == t.ID {
					next = ""
				}
				s.Fight.Turn = next
			}
			t.Fight = on
			if !on {
				t.Init = nil
			}
		}
		if s.Fight.On && len(fightOrder(s)) == 0 {
			s.Fight = Fight{}
			res.Chat = g.event(&Event{Kind: "end"})
		}

	case "fight.init":
		// scrive a mano l'iniziativa (nil la toglie)
		t, err := mine(a.ID)
		if err != nil {
			return res, err
		}
		if a.Init != nil {
			v := clamp(*a.Init, -99, 999)
			t.Init = &v
		} else {
			t.Init = nil
		}
		t.Fight = true

	case "fight.roll":
		// tira 1d20 + bonus per i token indicati; il master, senza token, per tutti i suoi senza iniziativa
		ids := a.IDs
		if a.ID != "" {
			ids = append(ids, a.ID)
		}
		if len(ids) == 0 {
			if err := gmOnly(); err != nil {
				return res, err
			}
			for _, t := range fightOrder(s) {
				if t.Init == nil && t.Owner == "" {
					ids = append(ids, t.ID)
				}
			}
		}
		if len(ids) > 50 {
			return res, ErrFull
		}
		for _, id := range ids {
			t, err := mine(id)
			if err != nil {
				return res, err
			}
			bonus := 0 // il bonus (dalla scheda, lo calcola il client) vale per un token alla volta
			if len(ids) == 1 {
				bonus = clamp(a.Bonus, -50, 50)
			}
			expr := "1d20"
			if bonus != 0 {
				expr += signed(bonus)
			}
			r, err := ParseRoll(expr)
			if err != nil {
				return res, err
			}
			r.Label = t.Name
			v := r.Total
			t.Init, t.Fight = &v, true
			// i tiri del master per i suoi mostri sono segreti: i giocatori vedono solo l'ordine
			m := g.post(&Message{AuthorID: p.ID, Author: p.Name, Color: p.Color, Roll: r, Secret: p.GM && t.Owner == "", Event: &Event{Kind: "init", Name: t.Name}})
			res.More = append(res.More, m)
		}

	case "fight.start":
		if err := gmOnly(); err != nil {
			return res, err
		}
		o := fightOrder(s)
		if len(o) == 0 {
			return res, ErrBadInput
		}
		s.Fight = Fight{On: true, Round: 1, Turn: o[0].ID}
		res.Chat = g.turnEvent(s, "start")

	case "fight.next", "fight.prev":
		if !s.Fight.On {
			return res, ErrBadInput
		}
		cur := findToken(s, s.Fight.Turn)
		// il giocatore di turno può chiudere il proprio turno; tutto il resto è del master
		if !p.GM && (a.Type == "fight.prev" || cur == nil || cur.Owner != p.ID) {
			return res, ErrForbidden
		}
		o := fightOrder(s)
		if len(o) == 0 {
			return res, ErrBadInput
		}
		dir := 1
		if a.Type == "fight.prev" {
			dir = -1
		}
		next := nextInFight(s, s.Fight.Turn, dir)
		if cur == nil {
			next = o[0].ID
		}
		if dir == 1 && cur != nil && next == o[0].ID {
			// nuovo round: le condizioni a tempo scendono di uno
			s.Fight.Round++
			for _, t := range s.Tokens {
				kept := t.Conds[:0]
				for _, c := range t.Conds {
					if c.Rounds > 0 {
						c.Rounds--
						if c.Rounds == 0 {
							ev := &Event{Kind: "cond", Name: t.Name, Cond: c.Name}
							m := g.event(ev)
							m.Secret = t.Hidden
							res.More = append(res.More, m)
							continue
						}
					}
					kept = append(kept, c)
				}
				if len(kept) == 0 {
					kept = nil
				}
				t.Conds = kept
			}
		}
		if dir == -1 && next == o[len(o)-1].ID && s.Fight.Round > 1 {
			s.Fight.Round--
		}
		s.Fight.Turn = next
		res.More = append(res.More, g.turnEvent(s, "turn"))

	case "fight.end":
		if err := gmOnly(); err != nil {
			return res, err
		}
		for _, t := range s.Tokens {
			t.Fight, t.Init = false, nil
		}
		was := s.Fight.On
		s.Fight = Fight{}
		if was {
			res.Chat = g.event(&Event{Kind: "end"})
		}
	}
	g.Updated = now()
	return res, nil
}

func signed(n int) string {
	if n < 0 {
		return strconv.Itoa(n)
	}
	return "+" + strconv.Itoa(n)
}

var diceTermRe = regexp.MustCompile(`(\d*)d(\d+|%)`)

// doubleDice raddoppia il numero di dadi di un'espressione: «1d8+3» diventa «2d8+3» (colpo critico).
func doubleDice(expr string) string {
	return diceTermRe.ReplaceAllStringFunc(expr, func(t string) string {
		m := diceTermRe.FindStringSubmatch(t)
		n := 1
		if m[1] != "" {
			n, _ = strconv.Atoi(m[1])
		}
		return strconv.Itoa(min(n*2, maxDice)) + "d" + m[2]
	})
}

// natural dice se il primo d20 tenuto dell'espressione ha fatto 20.
func natural(r *Roll, face int) bool {
	for _, p := range r.Parts {
		if p.Faces != 20 || p.Count == 0 {
			continue
		}
		for i, v := range p.Results {
			if len(p.Dropped) > i && p.Dropped[i] {
				continue
			}
			return v == face
		}
	}
	return false
}

// attack tira colpire e danni insieme: con un 20 naturale i dadi dei danni raddoppiano.
func (g *Game) attack(p *Player, a *Action) (*Message, error) {
	label := truncate(strings.TrimSpace(a.Text), maxNameLen)
	if strings.TrimSpace(a.Atk) == "" && strings.TrimSpace(a.Dmg) == "" {
		return nil, ErrBadInput
	}
	m := &Message{AuthorID: p.ID, Author: p.Name, Color: p.Color, Secret: a.Secret && p.GM}
	if t := findToken(g.Active(), a.Token); t != nil && (p.GM || t.Owner == p.ID) {
		m.Author = t.Name // il master parla per il suo mostro
	}
	if strings.TrimSpace(a.Atk) != "" {
		r, err := ParseRoll(a.Atk)
		if err != nil {
			return nil, err
		}
		r.Label = label
		m.Roll = r
		m.Crit = natural(r, 20)
	}
	if strings.TrimSpace(a.Dmg) != "" {
		expr := a.Dmg
		if m.Crit {
			expr = doubleDice(expr)
		}
		r, err := ParseRoll(expr)
		if err != nil {
			return nil, err
		}
		if m.Roll == nil {
			r.Label = label
		}
		m.Dmg = r
		m.DmgType = truncate(strings.TrimSpace(a.Kind), 40)
	}
	g.Updated = now()
	return g.post(m), nil
}
