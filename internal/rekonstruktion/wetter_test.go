package rekonstruktion

import (
	"testing"
	"time"
)

func TestWetterlage(t *testing.T) {
	u := func(h, m int) time.Time { return time.Date(2026, 10, 7, h, m, 0, 0, time.UTC) }
	z := func(h, m int) *time.Time { x := u(h, m); return &x }
	ws := []Warnung{
		{Kennung: "nebel1", Gesendet: u(5, 0), Art: "Alert", Ereignis: "NEBEL", Schwere: "Minor", Beginn: z(6, 0), Ende: z(9, 0), Warnzellen: []uint64{806611000, 706611000}},
		// Update kürzt nebel1 ab 7:00 und gilt bis 8:00
		{Kennung: "nebel2", Gesendet: u(7, 0), Art: "Update", Bezuege: []string{"nebel1"}, Ereignis: "NEBEL", Schwere: "Minor", Beginn: z(7, 0), Ende: z(8, 0), Warnzellen: []uint64{806611000}},
		{Kennung: "gewitter", Gesendet: u(6, 30), Art: "Alert", Ereignis: "STARKES GEWITTER", Schwere: "Moderate", Beginn: z(6, 30), Ende: z(12, 0), Warnzellen: []uint64{806611000}},
		// Aufhebung des Gewitters um 7:30
		{Kennung: "aus", Gesendet: u(7, 30), Art: "Cancel", Bezuege: []string{"gewitter"}, Schwere: "Moderate", Warnzellen: []uint64{806611000}},
		{Kennung: "frost", Gesendet: u(5, 0), Art: "Alert", Ereignis: "FROST", Schwere: "Unbekannt", Beginn: z(5, 0), Ende: z(23, 0), Warnzellen: []uint64{806611000}},
	}
	l := NeueWetterlage(ws)
	for _, f := range []struct {
		ags               string
		h, m              int
		schwere, ereignis string
	}{
		{"06611000", 5, 30, "keine", ""},
		{"06611000", 6, 15, "Minor", "NEBEL"},
		{"06611000", 6, 45, "Moderate", "STARKES GEWITTER"},
		{"06611000", 7, 45, "Minor", "NEBEL"},
		{"06611000", 8, 30, "keine", ""}, // nebel1 durch das Update beendet, nebel2 abgelaufen
		{"06611001", 6, 45, "keine", ""},
		{"", 6, 45, "", ""},
		{"0661100x", 6, 45, "", ""},
	} {
		s, e := l.Bei(f.ags, u(f.h, f.m).Unix())
		if s != f.schwere || e != f.ereignis {
			t.Fatalf("%s %02d:%02d: %q %q, erwartet %q %q", f.ags, f.h, f.m, s, e, f.schwere, f.ereignis)
		}
	}
	if len(l.zellen) != 1 {
		t.Fatalf("nur Gemeindezellen erwartet: %v", l.zellen)
	}
	var leer *Wetterlage
	if s, e := leer.Bei("06611000", 0); s != "" || e != "" {
		t.Fatal("ohne Wetterlage leer")
	}
}
