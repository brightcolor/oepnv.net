package rekonstruktion

import (
	"context"
	"fmt"
	"slices"
	"testing"
)

type sollTestQuelle struct {
	fremdTestLader
	fahrten []*FremdeFahrt
}

func (q *sollTestQuelle) SollFahrten(_ context.Context, _ string, _ []string, behalte func(*FremdeFahrt) bool) ([]*FremdeFahrt, error) {
	var aus []*FremdeFahrt
	for _, f := range q.fahrten {
		if behalte(f) {
			aus = append(aus, f)
		}
	}
	return aus, nil
}

func flachePlan(t *testing.T) *Fahrplan {
	p := testPlan(t)
	// F8 auf Linie RE1: Anfang, Bahnhof Gleis 1, Christusplatz, überall 9:00
	p.FuegeFahrt(Fahrt{ID: "F8", Linie: 0, Kalender: 0}, []int32{0, 1, 3}, []uint32{1, 2, 3}, []int32{uhr(9, 0), uhr(9, 0), uhr(9, 0)}, []int32{uhr(9, 0), uhr(9, 0), uhr(9, 0)})
	p.Indexe([]uint64{1000, 1001, 1002, 1003, 1004, 1005, 1006, 1007})
	p.MarkiereOhneSollzeiten(3)
	return p
}

func TestErsetzeSollzeiten(t *testing.T) {
	r, _ := vorgabeRegeln()
	halte := []FremderHalt{{ID: "fa", Name: "Anfang", Lat: 52.0001, Lon: 13.0}, {ID: "fb", Name: "Bahnhof", Lat: 52.1, Lon: 13.0}, {ID: "fc", Name: "Christusplatz", Lat: 52.2, Lon: 13.0}}
	ersatz := func(start int32, stops ...string) *FremdeFahrt {
		f := &FremdeFahrt{Linie: "RE 1"}
		for i, s := range stops {
			t := start + int32(i)*600
			f.Halte = append(f.Halte, FremdeHaltzeit{Seq: uint32(i), StopID: s, An: t, Ab: t})
		}
		return f
	}
	fall := []struct {
		name            string
		f               *FremdeFahrt
		toleranz        int32
		anteil, ersetzt int
		mitte           int32
	}{
		{"passt", ersatz(uhr(9, 0), "fa", "fb", "fc"), 60, 80, 1, uhr(9, 10)},
		{"Start 2 min später, Toleranz 1 min", ersatz(uhr(9, 2), "fa", "fb", "fc"), 60, 80, 0, 0},
		{"Start 2 min später, Toleranz 3 min", ersatz(uhr(9, 2), "fa", "fb", "fc"), 180, 80, 1, uhr(9, 12)},
		{"Mitte fehlt, Anteil 80 %", ersatz(uhr(9, 0), "fa", "fc"), 60, 80, 0, 0},
		{"Mitte fehlt, Anteil 60 %: aufgefüllt", ersatz(uhr(9, 0), "fa", "fc"), 60, 60, 1, uhr(9, 5)},
		{"anderer erster Halt", ersatz(uhr(9, 0), "fc", "fb", "fa"), 60, 10, 0, 0},
	}
	for _, c := range fall {
		t.Run(c.name, func(t *testing.T) {
			p := flachePlan(t)
			q := &sollTestQuelle{fremdTestLader: fremdTestLader{halte: halte}, fahrten: []*FremdeFahrt{c.f}}
			n, err := ErsetzeSollzeiten(context.Background(), p, q, []string{"vbn"}, r, c.toleranz, c.anteil)
			if err != nil || n != c.ersetzt {
				t.Fatalf("%d ersetzt, erwartet %d (%v)", n, c.ersetzt, err)
			}
			a, _ := p.Positionen(7)
			if c.ersetzt == 1 && (p.Fahrten[7].OhneSollzeiten || p.An[a+1] != c.mitte || p.OhneSollzeiten() != 0) {
				t.Fatalf("Zeiten: %v, markiert %v", p.An[a:a+3], p.Fahrten[7].OhneSollzeiten)
			}
			if c.ersetzt == 0 && (!p.Fahrten[7].OhneSollzeiten || p.An[a+1] != uhr(9, 0)) {
				t.Fatalf("unverändert erwartet: %v", p.An[a:a+3])
			}
		})
	}
}

// Fahrten verschiedener Linien mit gleichem Inhalt teilen ihre Positionen. Jede bekommt die Zeiten ihrer eigenen
// Ersatzfahrt, unabhängig von der Reihenfolge; eine Fahrt ohne Ersatz behält ihre Zeiten. Am Server teilten sich etwa
// die Linien 4 und N4 (VBN) einen Inhalt, und je nach Reihenfolge der Map gewann die eine oder die andere.
func TestErsetzeSollzeitenGeteilteInhalte(t *testing.T) {
	r, _ := vorgabeRegeln()
	halte := []FremderHalt{{ID: "fa", Name: "Anfang", Lat: 52.0001, Lon: 13.0}, {ID: "fb", Name: "Bahnhof", Lat: 52.1, Lon: 13.0}, {ID: "fc", Name: "Christusplatz", Lat: 52.2, Lon: 13.0}}
	ersatz := func(linie string, start, takt int32) *FremdeFahrt {
		f := &FremdeFahrt{Linie: linie}
		for i, s := range []string{"fa", "fb", "fc"} {
			t := start + int32(i)*takt
			f.Halte = append(f.Halte, FremdeHaltzeit{Seq: uint32(i), StopID: s, An: t, Ab: t})
		}
		return f
	}
	flach := []int32{uhr(9, 0), uhr(9, 0), uhr(9, 0)}
	plan := func(linien ...int32) (*Fahrplan, []int32) {
		p := testPlan(t)
		fs := make([]Fahrt, len(linien))
		for i, l := range linien {
			fs[i] = Fahrt{ID: fmt.Sprintf("G%d", i), Linie: l, Kalender: 0}
		}
		p.FuegeFahrten(fs, []int32{0, 1, 3}, []uint32{1, 2, 3}, slices.Clone(flach), slices.Clone(flach))
		hashes := make([]uint64, len(p.Fahrten))
		for i := range hashes {
			hashes[i] = uint64(1000 + i)
		}
		p.Indexe(hashes)
		p.MarkiereOhneSollzeiten(3)
		ids := make([]int32, len(linien))
		for i := range ids {
			ids[i] = int32(len(p.Fahrten) - len(linien) + i)
		}
		return p, ids
	}
	zeiten := func(p *Fahrplan, f int32) []int32 {
		a, e := p.Positionen(f)
		return slices.Concat(p.An[a:e], p.Ab[a:e])
	}
	re1, rb2, s3 := ersatz("RE 1", uhr(9, 0), 600), ersatz("RB 2", uhr(9, 0), 300), ersatz("S 3", uhr(9, 0), 900)

	t.Run("verschiedene Ersatzfahrten", func(t *testing.T) {
		for lauf := 0; lauf < 20; lauf++ { // die Reihenfolge der Map wechselt von Lauf zu Lauf
			p, f := plan(0, 1, 3) // RE1, RB2, Bus 4 (ohne Ersatz)
			q := &sollTestQuelle{fremdTestLader: fremdTestLader{halte: halte}, fahrten: []*FremdeFahrt{re1, rb2, s3}}
			n, err := ErsetzeSollzeiten(context.Background(), p, q, []string{"vbn"}, r, 60, 80)
			if err != nil || n != 2 {
				t.Fatalf("%d ersetzt, erwartet 2 (%v)", n, err)
			}
			if z := zeiten(p, f[0]); z[1] != uhr(9, 10) || z[4] != uhr(9, 10) || p.Fahrten[f[0]].OhneSollzeiten {
				t.Fatalf("RE1: %v", z)
			}
			if z := zeiten(p, f[1]); z[1] != uhr(9, 5) || z[4] != uhr(9, 5) || p.Fahrten[f[1]].OhneSollzeiten {
				t.Fatalf("RB2: %v", z)
			}
			if z := zeiten(p, f[2]); !slices.Equal(z, slices.Concat(flach, flach)) || !p.Fahrten[f[2]].OhneSollzeiten {
				t.Fatalf("Bus 4 ohne Ersatz: %v, markiert %v", z, p.Fahrten[f[2]].OhneSollzeiten)
			}
			if p.OhneSollzeiten() != 1 || p.eigenePositionen != 2 {
				t.Fatalf("%d Fahrten ohne Sollzeiten, erwartet 1; %d mit eigenen Positionen, erwartet 2", p.OhneSollzeiten(), p.eigenePositionen)
			}
			if cap(p.HaltIdx) != len(p.HaltIdx) || cap(p.Seq) != len(p.Seq) || cap(p.An) != len(p.An) || cap(p.Ab) != len(p.Ab) {
				t.Fatalf("Reserve nach dem Anhängen: %d/%d", len(p.An), cap(p.An))
			}
		}
	})

	t.Run("gleicher Ersatz: Positionen bleiben geteilt", func(t *testing.T) {
		p, f := plan(0, 0)
		laenge := len(p.An)
		q := &sollTestQuelle{fremdTestLader: fremdTestLader{halte: halte}, fahrten: []*FremdeFahrt{re1}}
		if n, err := ErsetzeSollzeiten(context.Background(), p, q, []string{"vbn"}, r, 60, 80); err != nil || n != 2 {
			t.Fatalf("%d ersetzt, erwartet 2 (%v)", n, err)
		}
		if len(p.An) != laenge || p.Start[f[0]] != p.Start[f[1]] {
			t.Fatalf("Positionen neu angelegt: %d statt %d, Start %d und %d", len(p.An), laenge, p.Start[f[0]], p.Start[f[1]])
		}
		if z := zeiten(p, f[1]); z[1] != uhr(9, 10) {
			t.Fatalf("RE1: %v", z)
		}
	})
}

// Ringlinie: Anfang, Christusplatz, Bahnhof, Christusplatz; der Ersatz kennt Anfang, Bahnhof, Christusplatz.
// Vorwärts gesucht springt der zweite Halt auf das Christusplatz am Ende (2 von 4), die Ausrichtung findet 3 von 4.
func TestUebertrageRinglinie(t *testing.T) {
	p := testPlan(t)
	p.FuegeFahrt(Fahrt{ID: "F9", Linie: 0, Kalender: 0}, []int32{0, 3, 1, 3}, []uint32{1, 2, 3, 4},
		[]int32{uhr(9, 0), uhr(9, 0), uhr(9, 0), uhr(9, 0)}, []int32{uhr(9, 0), uhr(9, 0), uhr(9, 0), uhr(9, 0)})
	p.Indexe([]uint64{1000, 1001, 1002, 1003, 1004, 1005, 1006, 1007})
	p.MarkiereOhneSollzeiten(3)
	f := int32(len(p.Fahrten) - 1)
	ff := &FremdeFahrt{Linie: "RE 1", Halte: []FremdeHaltzeit{{Seq: 0, StopID: "fa", An: uhr(9, 0), Ab: uhr(9, 0)},
		{Seq: 1, StopID: "fb", An: uhr(9, 10), Ab: uhr(9, 11)}, {Seq: 2, StopID: "fc", An: uhr(9, 20), Ab: uhr(9, 20)}}}
	halt := map[string][]int32{"fa": {0}, "fb": {1}, "fc": {3}}
	if ok, grund := uebertrage(p, f, ff, halt, 75); !ok {
		t.Fatalf("3 von 4 Halten bei Anteil 75 %% erwartet: %s", grund)
	}
	a, _ := p.Positionen(f)
	if p.An[a+2] != uhr(9, 10) || p.Ab[a+2] != uhr(9, 11) || p.An[a+3] != uhr(9, 20) || p.An[a+1] != uhr(9, 5) {
		t.Fatalf("Zeiten: an %v ab %v", p.An[a:a+4], p.Ab[a:a+4])
	}
}
