package rekonstruktion

import (
	"strings"
	"unicode"
)

// Kürzel in Haltestellennamen und Eingaben, für die Suche ausgeschrieben.
var kuerzel = map[string]string{"hbf": "hauptbahnhof", "bf": "bahnhof", "bhf": "bahnhof", "str": "straße", "pl": "platz"}

// bahnhofsWoerter machen eine Eingabe zur Suche nach einem Bahnhof.
var bahnhofsWoerter = map[string]bool{"bahnhof": true, "hauptbahnhof": true}

func woerter(s string) []string {
	f := strings.FieldsFunc(strings.ToLower(s), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) })
	for i, w := range f {
		if l, ok := kuerzel[w]; ok {
			f[i] = l
		}
	}
	return f
}

// namenIndex hält die Wörter der Haltestellennamen.
type namenIndex struct {
	woerter [][]string
}

func baueNamen(p *Fahrplan) *namenIndex {
	ix := &namenIndex{woerter: make([][]string, len(p.Halte))}
	for i, h := range p.Halte {
		ix.woerter[i] = woerter(h.Name)
	}
	return ix
}

// SucheHalt findet den Halt, dessen Name am besten zur Eingabe passt. Jedes Wort der Eingabe
// (außer Bahnhof/Hauptbahnhof) muss Anfang eines Wortes im Namen sein. Bevorzugt werden genaue
// Treffer, Stationen und, wenn nach einem Bahnhof gefragt ist, Halte mit Zügen.
func (n *Netz) SucheHalt(text string) (int32, bool) {
	q := woerter(text)
	var pflicht []string
	bahnhof := false
	gefragt := map[string]bool{}
	for _, w := range q {
		if bahnhofsWoerter[w] {
			bahnhof = true
			gefragt[w] = true
		} else {
			pflicht = append(pflicht, w)
		}
	}
	if len(pflicht) == 0 {
		return -1, false
	}
	best, bestWert := int32(-1), -1.0
	for i, nw := range n.namen.woerter {
		if len(nw) == 0 || (!n.bedient[i] && !n.station[i]) {
			continue
		}
		wert := 0.0
		passt := true
		for _, w := range pflicht {
			treffer := 0.0
			for _, x := range nw {
				if x == w {
					treffer = 10
					break
				}
				if strings.HasPrefix(x, w) {
					treffer = max(treffer, 4)
				}
			}
			if treffer == 0 {
				passt = false
				break
			}
			wert += treffer
		}
		if !passt {
			continue
		}
		for _, x := range nw {
			switch {
			case gefragt[x]: // genau das gefragte Wort, etwa Hauptbahnhof
				wert += 12
			case bahnhofsWoerter[x] && bahnhof:
				wert += 2
			}
		}
		if bahnhof && n.bahn[i] {
			wert += 15
		}
		if n.station[i] {
			wert += 3
		}
		wert -= 0.5 * float64(len(nw)-len(pflicht)) // kürzere Namen passen genauer
		if wert > bestWert {
			best, bestWert = int32(i), wert
		}
	}
	return best, best >= 0
}
