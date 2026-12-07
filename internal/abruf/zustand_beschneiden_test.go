package abruf

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// Einträge ohne Abruf in der eingestellten Zeit fallen heraus; frische und solche ohne Versuch bleiben. Die Datei ist ohne
// Einrückung geschrieben und lässt sich lesen.
func TestBeschneideZustand(t *testing.T) {
	c := client(1 << 20)
	jetzt := time.Date(2026, 10, 14, 12, 0, 0, 0, time.UTC)
	c.SetzeZustand(map[string]StromZustand{
		"plan/1000093/261012/05": {LetzterVersuch: jetzt.Add(-49 * time.Hour), Inhalt: "a"}, // alt
		"plan/1000093/261014/05": {LetzterVersuch: jetzt.Add(-time.Hour), Inhalt: "b"},      // frisch
		"fchg/1000093":           {LetzterVersuch: jetzt.Add(-time.Second)},
		"neu":                    {}, // noch nie versucht
	})
	if n := c.BeschneideZustand(jetzt.Add(-48 * time.Hour)); n != 1 {
		t.Fatalf("entfernt: %d", n)
	}
	z := c.Zustand()
	if _, da := z["plan/1000093/261012/05"]; da || len(z) != 3 {
		t.Fatalf("Zustand: %v", z)
	}
	pfad := filepath.Join(t.TempDir(), "abruf.json")
	if err := SichereZustand(pfad, z); err != nil {
		t.Fatal(err)
	}
	roh, _ := os.ReadFile(pfad)
	if strings.Contains(string(roh), "\n ") {
		t.Fatalf("Datei mit Einrückung: %q", roh)
	}
	g, err := LadeZustand(pfad)
	if err != nil || len(g) != 3 || g["plan/1000093/261014/05"].Inhalt != "b" {
		t.Fatalf("geladen: %v %v", err, g)
	}
}
