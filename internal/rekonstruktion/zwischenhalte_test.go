package rekonstruktion

import (
	"context"
	"testing"
)

// Ein Abschnitt nennt alle Halte von Einstieg bis Ausstieg mit Plan und Ist; Halte ohne eigene Angabe übernehmen die
// Verspätung des vorigen Halts und gelten als geschätzt. Ohne Echtzeit stehen nur Planzeiten da, bei einem Ausfall
// ebenso, dazu der Vermerk.
func TestAbschnittMitZwischenhalten(t *testing.T) {
	a := testAuskunft(t)
	p := testPlan(t)
	p.Linien[0].Betreiber = "DB Regio"
	p.Fahrten[0].Nummer = "4711"
	t0 := uint32(zeit(p, 7, 50))
	z := NeueZeitleiste(testTag)
	// F1: A ab 3 min später, an C 5 min später, in B1 keine Angabe
	z.Fuege(p, "rt", 0, []uint32{1, 3}, []uint32{t0, t0}, []int64{0, zeit(p, 8, 35)}, []int64{zeit(p, 8, 3), 0}, []uint8{0, 0}, []uint8{0, 0})
	abschnitt := Abschnitt{Von: p.HaltNach["A"], Nach: p.HaltNach["C"], Ab: zeit(p, 8, 3), An: zeit(p, 8, 35), Datum: testTag, Fahrt: 0, PosVon: 0, PosNach: 2}
	b := antwortBauer{a: a, p: p, tage: []Tag{{Datum: testTag, Zeitleiste: z}}, ctx: context.Background()}
	x := b.abschnitt(abschnitt)
	hm := func(h *HaltZeit, was string) string {
		var z interface{ Format(string) string }
		switch was {
		case "soll_an":
			if h.SollAn == nil {
				return "-"
			}
			z = h.SollAn
		case "soll_ab":
			if h.SollAb == nil {
				return "-"
			}
			z = h.SollAb
		case "ist_an":
			if h.IstAn == nil {
				return "-"
			}
			z = h.IstAn
		default:
			if h.IstAb == nil {
				return "-"
			}
			z = h.IstAb
		}
		return z.Format("15:04")
	}
	if x.Nummer != "4711" || x.Linie != "RE1" || x.Betreiber != "DB Regio" || x.Richtung != "Christusplatz" || len(x.Halte) != 3 || x.Ausgefallen {
		t.Fatalf("Abschnitt: %+v", x)
	}
	erwartet := []struct {
		name, sollAn, sollAb, istAn, istAb string
		geschaetzt                         bool
	}{
		{"Anfang", "-", "08:00", "-", "08:03", false},
		{"Bahnhof Gleis 1", "08:10", "08:10", "08:13", "08:13", true},
		{"Christusplatz", "08:30", "-", "08:35", "-", false},
	}
	for i, w := range erwartet {
		h := &x.Halte[i]
		if h.Name != w.name || hm(h, "soll_an") != w.sollAn || hm(h, "soll_ab") != w.sollAb || hm(h, "ist_an") != w.istAn || hm(h, "ist_ab") != w.istAb || h.Geschaetzt != w.geschaetzt || h.Ausgelassen {
			t.Errorf("Halt %d: %+v (an %s/%s, ab %s/%s)", i, h, hm(h, "soll_an"), hm(h, "ist_an"), hm(h, "soll_ab"), hm(h, "ist_ab"))
		}
	}

	// ohne Echtzeit: nur Planzeiten
	ohne := antwortBauer{a: a, p: p, ctx: context.Background()}.abschnitt(abschnitt)
	for i, h := range ohne.Halte {
		if h.IstAn != nil || h.IstAb != nil || h.Geschaetzt {
			t.Errorf("ohne Echtzeit, Halt %d: %+v", i, h)
		}
	}

	// ausgelassener Zwischenhalt
	z2 := NeueZeitleiste(testTag)
	z2.Fuege(p, "rt", 0, []uint32{2}, []uint32{t0}, []int64{0}, []int64{0}, []uint8{1}, []uint8{0})
	mit := antwortBauer{a: a, p: p, tage: []Tag{{Datum: testTag, Zeitleiste: z2}}, ctx: context.Background()}.abschnitt(abschnitt)
	if !mit.Halte[1].Ausgelassen || mit.Halte[0].Ausgelassen || mit.Halte[2].Ausgelassen {
		t.Errorf("ausgelassen: %+v", mit.Halte)
	}

	// ausgefallene Fahrt
	z3 := NeueZeitleiste(testTag)
	z3.Fuege(p, "rt", 0, []uint32{1}, []uint32{t0}, []int64{0}, []int64{0}, []uint8{0}, []uint8{3})
	aus := antwortBauer{a: a, p: p, tage: []Tag{{Datum: testTag, Zeitleiste: z3}}, ctx: context.Background()}.abschnitt(abschnitt)
	if !aus.Ausgefallen || aus.Halte[0].IstAb != nil || len(aus.Halte) != 3 {
		t.Errorf("ausgefallen: %+v", aus)
	}
}
