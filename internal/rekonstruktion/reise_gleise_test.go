package rekonstruktion

import (
	"context"
	"errors"
	"strings"
	"testing"
)

// brokenPlatforms ist eine Gleisquelle, deren Abfrage scheitert.
type brokenPlatforms struct{ *testQuelle }

func (brokenPlatforms) TafelGleise(context.Context, Datum, Datum, []string) (map[irisSchluessel][2]string, error) {
	return nil, errors.New("ClickHouse antwortet nicht")
}

// Jeder Halt einer Reise bekommt sein Gleis aus IRIS: am Einstieg und an Zwischenhalten über die Abfahrt, am
// Ausstieg über die Ankunft; ein Gleiswechsel steht getrennt daneben. Die Zugnummer zählt ohne führende Nullen.
func TestTripPlatforms(t *testing.T) {
	a := testAuskunft(t)
	p := testPlan(t)
	p.Fahrten[0].Nummer = "04711"
	trip := Abschnitt{Von: p.HaltNach["A"], Nach: p.HaltNach["C"], Ab: zeit(p, 8, 0), An: zeit(p, 8, 30), Datum: testTag, Fahrt: 0, PosVon: 0, PosNach: 2}
	build := func() *Antwort {
		b := antwortBauer{a: a, p: p, ctx: context.Background()}
		return &Antwort{Realistisch: Fassung{Abschnitte: []AbschnittAusgabe{b.abschnitt(trip)}}, Hinweise: []string{}}
	}
	q := &gleisQuelle{testQuelle: &testQuelle{p: p}, gleise: map[irisSchluessel][2]string{
		{"4711", zeit(p, 8, 0) / 60}:     {"3", ""},
		{"4711", zeit(p, 8, 10) / 60}:    {"5", "7"},
		{"an:4711", zeit(p, 8, 30) / 60}: {"12", "12"},
	}}
	a.q = q
	ant := build()
	a.addTripPlatforms(context.Background(), ant)
	h := ant.Realistisch.Abschnitte[0].Halte
	want := [][2]string{{"3", ""}, {"5", "7"}, {"12", ""}}
	for i, w := range want {
		if h[i].Platform != w[0] || h[i].PlatformActual != w[1] {
			t.Errorf("Halt %d (%s): Gleis %q, Ist %q; erwartet %v", i, h[i].Name, h[i].Platform, h[i].PlatformActual, w)
		}
	}
	if !strings.Contains(strings.Join(q.zuege, ","), "4711") {
		t.Errorf("gefragt: %v", q.zuege)
	}

	// Fehler der Quelle: Hinweis, Halte ohne Gleis
	a.q = brokenPlatforms{&testQuelle{p: p}}
	ant = build()
	a.addTripPlatforms(context.Background(), ant)
	if len(ant.Hinweise) != 1 || !strings.Contains(ant.Hinweise[0], "Gleise") || ant.Realistisch.Abschnitte[0].Halte[0].Platform != "" {
		t.Errorf("Fehlerfall: %v %+v", ant.Hinweise, ant.Realistisch.Abschnitte[0].Halte[0])
	}
}
