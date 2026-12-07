package grenzen

import (
	"os"
	"strings"
	"testing"
	"time"
)

// TestEchteLaender prüft eine heruntergeladene Datei (FS_TEST_LAENDER), etwa BKG VG2500.
func TestEchteLaender(t *testing.T) {
	pfad := os.Getenv("FS_TEST_LAENDER")
	if pfad == "" {
		t.Skip("FS_TEST_LAENDER nicht gesetzt")
	}
	f, err := os.Open(pfad)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	g, err := Lies(f, []string{"GEN", "gen"})
	if err != nil {
		t.Fatal(err)
	}
	for _, x := range []struct {
		lat, lon float64
		land     string
	}{{51.3127, 9.4797, "Hessen"}, {52.5200, 13.4050, "Berlin"}, {48.1372, 11.5756, "Bayern"}, {53.5511, 9.9937, "Hamburg"}, {48.7758, 9.1829, "Baden-Württemberg"}, {47.6545, 9.4797, "Baden-Württemberg"}, {52.37, 4.89, ""}} {
		if l := g.Land(x.lat, x.lon); l != x.land {
			t.Fatalf("%v/%v: %q, erwartet %q", x.lat, x.lon, l, x.land)
		}
	}
}

// TestEchteGebiete prüft heruntergeladene Dateien: FS_TEST_LAENDER (VG2500), FS_TEST_GEMEINDEN (VG250 gem), FS_TEST_KREISE (VG1000 krs).
func TestEchteGebiete(t *testing.T) {
	lies := func(umgebung string, f Felder) *Grenzen {
		t.Helper()
		pfad := os.Getenv(umgebung)
		if pfad == "" {
			t.Skip(umgebung + " nicht gesetzt")
		}
		d, err := os.Open(pfad)
		if err != nil {
			t.Fatal(err)
		}
		defer d.Close()
		g, err := LiesMit(d, f)
		if err != nil {
			t.Fatal(err)
		}
		return g
	}
	l := lies("FS_TEST_LAENDER", Felder{Name: []string{"GEN", "gen"}})
	beginn := time.Now()
	gem := lies("FS_TEST_GEMEINDEN", Felder{Name: []string{"gen"}, Schluessel: []string{"ags"}})
	kr := lies("FS_TEST_KREISE", Felder{Name: []string{"gen"}, Schluessel: []string{"ags"}, Zusatz: []string{"bez"}})
	g := NeueGebiete(l, gem, kr, "unbekannt")
	t.Logf("gelesen in %v", time.Since(beginn))
	for _, x := range []struct {
		lat, lon float64
		erwartet Gebiet
	}{
		{51.3127, 9.4797, Gebiet{"Hessen", "Kreisfreie Stadt Kassel", "Kassel", "06611000"}},
		{52.5200, 13.4050, Gebiet{"Berlin", "Kreisfreie Stadt Berlin", "Berlin", "11000000"}},
		{53.0758, 8.8072, Gebiet{"Bremen", "Kreisfreie Stadt Bremen", "Bremen", "04011000"}},
		{51.2516, 9.4105, Gebiet{"Hessen", "Landkreis Kassel", "Baunatal", "06633003"}},
	} {
		if b := g.Bestimme(x.lat, x.lon); b != x.erwartet {
			t.Errorf("%v/%v: %+v, erwartet %+v", x.lat, x.lon, b, x.erwartet)
		}
	}
	beginn = time.Now()
	for i := range 100000 {
		g.Bestimme(47.5+float64(i%700)*0.01, 6+float64(i/700)*0.06)
	}
	t.Logf("100000 Punkte in %v", time.Since(beginn))
	doppelt := 0
	for _, n := range g.gemeinde {
		if strings.Contains(n, "(") {
			doppelt++
		}
	}
	t.Logf("%d Gemeinden, %d mit Kreis im Namen, %d Kreise", len(g.gemeinde), doppelt, len(g.kreis))
}
