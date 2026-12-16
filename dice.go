package main

import (
	"crypto/rand"
	"errors"
	"math/big"
	"regexp"
	"strconv"
	"strings"
)

// Roll è il risultato di un tiro di dadi, calcolato sempre dal server.
type Roll struct {
	Expr  string     `json:"expr"`
	Label string     `json:"label,omitempty"`
	Total int        `json:"total"`
	Parts []RollPart `json:"parts"`
}

// RollPart è un termine dell'espressione: un gruppo di dadi (es. 2d6) o una costante.
type RollPart struct {
	Sign    int    `json:"sign"`              // +1 o -1
	Count   int    `json:"count,omitempty"`   // numero di dadi (0 = costante)
	Faces   int    `json:"faces,omitempty"`   // facce del dado
	Keep    string `json:"keep,omitempty"`    // "kh2", "kl1", …
	Results []int  `json:"results,omitempty"` // tutti i risultati
	Dropped []bool `json:"dropped,omitempty"` // dadi scartati da kh/kl
	Value   int    `json:"value"`             // valore del termine (senza segno)
}

const (
	maxDice  = 100
	maxFaces = 1000
	maxConst = 100000
)

var errBadRoll = errors.New("bad roll expression")

// spaceInTerm trova spazi dentro un termine ("1d20 2"), che renderebbero ambiguo il tiro.
var spaceInTerm = regexp.MustCompile(`[0-9a-zA-Z%]\s+[0-9a-zA-Z%]`)

// randInt restituisce un intero casuale in [1, n].
func randInt(n int) int {
	v, err := rand.Int(rand.Reader, big.NewInt(int64(n)))
	if err != nil {
		panic(err)
	}
	return int(v.Int64()) + 1
}

// ParseRoll interpreta e tira un'espressione come "2d6+3", "d20", "4d6kh3", "1d20+1d4-1".
// Un'eventuale etichetta segue il carattere '#': "1d20+4 # Percezione".
func ParseRoll(input string) (*Roll, error) {
	expr, label, _ := strings.Cut(input, "#")
	label = strings.TrimSpace(label)
	if spaceInTerm.MatchString(expr) {
		return nil, errBadRoll
	}
	expr = strings.ToLower(strings.ReplaceAll(strings.TrimSpace(expr), " ", ""))
	if expr == "" || len(expr) > 100 {
		return nil, errBadRoll
	}
	r := &Roll{Expr: expr, Label: truncate(label, 80)}
	totalDice := 0
	i := 0
	sign := 1
	first := true
	for i < len(expr) {
		if expr[i] == '+' || expr[i] == '-' {
			if expr[i] == '-' {
				sign = -1
			} else {
				sign = 1
			}
			i++
		} else if !first {
			return nil, errBadRoll
		}
		first = false
		start := i
		for i < len(expr) && expr[i] != '+' && expr[i] != '-' {
			i++
		}
		term := expr[start:i]
		if term == "" {
			return nil, errBadRoll
		}
		p, err := rollTerm(term)
		if err != nil {
			return nil, err
		}
		totalDice += p.Count
		if totalDice > maxDice {
			return nil, errBadRoll
		}
		p.Sign = sign
		r.Total += sign * p.Value
		r.Parts = append(r.Parts, p)
	}
	return r, nil
}

func rollTerm(term string) (RollPart, error) {
	nStr, rest, isDice := strings.Cut(term, "d")
	if !isDice {
		v, err := strconv.Atoi(term)
		if err != nil || v < 0 || v > maxConst {
			return RollPart{}, errBadRoll
		}
		return RollPart{Value: v}, nil
	}
	n := 1
	if nStr != "" {
		var err error
		if n, err = strconv.Atoi(nStr); err != nil || n < 1 || n > maxDice {
			return RollPart{}, errBadRoll
		}
	}
	keepMode, keepN := "", 0
	facesStr := rest
	if k := strings.IndexAny(rest, "k"); k >= 0 {
		facesStr = rest[:k]
		spec := rest[k:]
		switch {
		case strings.HasPrefix(spec, "kh"):
			keepMode, spec = "kh", spec[2:]
		case strings.HasPrefix(spec, "kl"):
			keepMode, spec = "kl", spec[2:]
		default:
			keepMode, spec = "kh", spec[1:]
		}
		keepN = 1
		if spec != "" {
			var err error
			if keepN, err = strconv.Atoi(spec); err != nil || keepN < 1 || keepN > n {
				return RollPart{}, errBadRoll
			}
		}
	}
	var faces int
	if facesStr == "%" {
		faces = 100
	} else {
		var err error
		if faces, err = strconv.Atoi(facesStr); err != nil || faces < 2 || faces > maxFaces {
			return RollPart{}, errBadRoll
		}
	}
	p := RollPart{Count: n, Faces: faces, Results: make([]int, n)}
	for j := range p.Results {
		p.Results[j] = randInt(faces)
	}
	if keepMode != "" {
		p.Keep = keepMode + strconv.Itoa(keepN)
		p.Dropped = make([]bool, n)
		// scarta n-keepN dadi: i più bassi per kh, i più alti per kl
		for d := 0; d < n-keepN; d++ {
			idx := -1
			for j, v := range p.Results {
				if p.Dropped[j] {
					continue
				}
				if idx < 0 || (keepMode == "kh" && v < p.Results[idx]) || (keepMode == "kl" && v > p.Results[idx]) {
					idx = j
				}
			}
			p.Dropped[idx] = true
		}
	}
	for j, v := range p.Results {
		if p.Dropped == nil || !p.Dropped[j] {
			p.Value += v
		}
	}
	return p, nil
}

func truncate(s string, n int) string {
	r := []rune(s)
	if len(r) > n {
		return string(r[:n])
	}
	return s
}
