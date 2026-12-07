package rekonstruktion

import "testing"

func TestBenenneNachGattung(t *testing.T) {
	p := &Fahrplan{Linien: []Linie{{Name: "62", Typ: 101}, {Name: "RB47", Typ: 106}, {Name: "4", Typ: 3}}}
	p.Fahrten = []Fahrt{{Linie: 0, Nummer: "554"}, {Linie: 0, Nummer: "2065"}, {Linie: 0, Nummer: "9"}, {Linie: 1, Nummer: "1097"}, {Linie: 2, Nummer: "554"}, {Linie: 0, Nummer: "556"}}
	g := map[string]string{"554": "ICE", "556": "ICE", "2065": "IC", "1097": "ICE"}
	if n := p.BenenneNachGattung(g); n != 3 {
		t.Fatalf("3 Fahrten erwartet, %d", n)
	}
	name := func(i int) string { return p.Linien[p.Fahrten[i].Linie].Name }
	if name(0) != "ICE 62" || name(1) != "IC 62" || name(2) != "62" || name(3) != "RB47" || name(4) != "4" || name(5) != "ICE 62" {
		t.Fatalf("Namen: %q %q %q %q %q %q", name(0), name(1), name(2), name(3), name(4), name(5))
	}
	if len(p.Linien) != 5 || p.Fahrten[0].Linie != p.Fahrten[5].Linie {
		t.Fatalf("je Linie und Gattung eine neue Linie: %+v", p.Linien)
	}
}
