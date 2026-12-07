package rekonstruktion

import "testing"

func TestNetzUmstiegeUndZugang(t *testing.T) {
	p := testPlan(t)
	n := NeuesNetz(p, testEinstellungen())
	um := map[string]int32{}
	for _, f := range n.Umstiege(1) { // von B1
		um[p.Halte[f.Halt].ID] = f.Dauer
	}
	// B2: gleiche Station, 11 m → Stationsumstieg 5 min; E: 205 m × 1,3 / 75 m/min ≈ 214 s + 2 min
	if um["B2"] != 300 || um["E"] < 330 || um["E"] > 340 || len(um) != 2 {
		t.Fatalf("Umstiege von B1: %v", um)
	}
	if len(n.Umstiege(5)) != 0 {
		t.Fatal("Station ohne Fahrten hat keine Umstiege")
	}
	z := n.Zugang(52.1002, 13.0)
	if len(z) != 3 || p.Halte[z[0].Halt].ID != "B2" {
		t.Fatalf("Zugang um den Bahnhof, nächster zuerst: %v", z)
	}
	e := testEinstellungen()
	e.ZugangMax, e.Umwegfaktor = 1, 200
	n2 := NeuesNetz(p, e)
	if z := n2.Zugang(52.1002, 13.0); len(z) != 1 {
		t.Fatalf("zugang_max 1: %v", z)
	}
	if d, ok := n2.Direkt(52.1, 13.0, 52.1, 13.003); !ok || d < 325 || d > 330 {
		t.Fatalf("direkter Fußweg mit Umwegfaktor 200 %%: %d %v", d, ok)
	}
	if _, ok := n.Direkt(52.0, 13.0, 52.3, 13.0); ok {
		t.Fatal("33 km sind kein Fußweg")
	}
}
