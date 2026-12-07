package rekonstruktion

import (
	"context"
	"io"
	"log/slog"
	"strings"
	"sync"
	"testing"
	"time"
)

// speicherQuelle ist die Testquelle mit einem Reisespeicher im Speicher.
type speicherQuelle struct {
	*testQuelle
	mu       sync.Mutex // Rechnung und Schreiben laufen in mehreren Goroutinen
	zeiten   map[string][]ReiseFahrt
	anfragen []Reiseanfrage
	geraeumt []time.Time
	gelesen  int
	stand    int
}

func (q *speicherQuelle) schluessel(k Reiseschluessel, d Datum) string {
	return strings.Join([]string{k.Von, k.Nach, d.String()}, "|") + "|" + string(rune('0'+k.Stand))
}
func (q *speicherQuelle) LiesReisezeiten(_ context.Context, k Reiseschluessel, tage []Datum) (map[Datum][]ReiseFahrt, error) {
	q.mu.Lock()
	defer q.mu.Unlock()
	q.gelesen++
	aus := map[Datum][]ReiseFahrt{}
	for _, d := range tage {
		if f, ok := q.zeiten[q.schluessel(k, d)]; ok {
			aus[d] = f
		}
	}
	return aus, nil
}
func (q *speicherQuelle) SchreibeReisezeiten(_ context.Context, k Reiseschluessel, d Datum, f []ReiseFahrt) error {
	q.mu.Lock()
	defer q.mu.Unlock()
	q.zeiten[q.schluessel(k, d)] = f
	return nil
}
func (q *speicherQuelle) MerkeReiseanfrage(_ context.Context, r Reiseanfrage) error {
	q.mu.Lock()
	defer q.mu.Unlock()
	q.anfragen = append(q.anfragen, r)
	return nil
}
func (q *speicherQuelle) GefragteReisen(_ context.Context, seit time.Time) ([]Reiseanfrage, error) {
	q.mu.Lock()
	defer q.mu.Unlock()
	var aus []Reiseanfrage
	for _, r := range q.anfragen {
		if !r.Gefragt.Before(seit) {
			aus = append(aus, r)
		}
	}
	return aus, nil
}
func (q *speicherQuelle) RaeumeReisenAuf(_ context.Context, stand int, vor time.Time) error {
	q.mu.Lock()
	defer q.mu.Unlock()
	q.geraeumt, q.stand = append(q.geraeumt, vor), stand
	return nil
}

// Gerechnete Tage landen im Reisespeicher und überstehen einen Neustart: eine neue Auskunft liest sie, statt
// zu rechnen. Ein anderer Stand der Rechenweise rechnet neu. Der nächtliche Lauf räumt mit Stand und
// Aufbewahrung ab und ergänzt gefragte Strecken, ohne sie erneut zu merken.
func TestReisespeicher(t *testing.T) {
	p := testPlan(t)
	q := &speicherQuelle{testQuelle: &testQuelle{p: p}, zeiten: map[string][]ReiseFahrt{}}
	e := testEinstellungen()
	e.ReiseZeitenRasterMin, e.ReiseZeitenMaxTage = 30, 2
	neu := func() *Auskunft {
		a, _ := NeueAuskunft(e, q, NeueGeo("http://127.0.0.1:1", "", "test", time.Second), slog.New(slog.NewTextHandler(io.Discard, nil)))
		a.jetzt = func() time.Time { return time.Unix(zeit(p, 12, 0)+86400, 0) }
		if err := a.Aktualisiere(context.Background()); err != nil {
			t.Fatal(err)
		}
		return a
	}
	schritte := func(a *Auskunft) string {
		var s []string
		if _, err := a.Reisezeiten(context.Background(), "halt:A", "halt:D", 7, 9, "alle", func(x ReiseSchritt) { s = append(s, x.Text) }); err != nil {
			t.Fatal(err)
		}
		return strings.Join(s, "\n")
	}
	if s := schritte(neu()); !strings.Contains(s, "Verbindungen laut Plan") || len(q.zeiten) != 2 || len(q.anfragen) != 1 || q.anfragen[0].Von != "halt:A" {
		t.Fatalf("erste Rechnung: %d gespeichert, %d Anfragen\n%s", len(q.zeiten), len(q.anfragen), s)
	}
	if s := schritte(neu()); strings.Contains(s, "Verbindungen laut Plan") || strings.Count(s, "aus der Datenbank") != 2 {
		t.Fatalf("nach Neustart aus der Datenbank erwartet:\n%s", s)
	}
	e.ReiseZeitenStand++ // neue Rechenweise
	if s := schritte(neu()); !strings.Contains(s, "Verbindungen laut Plan") || len(q.zeiten) != 4 {
		t.Fatalf("neuer Stand rechnet neu: %d gespeichert\n%s", len(q.zeiten), s)
	}
	a := neu()
	vorher := len(q.anfragen)
	a.reiseNachrechnen(context.Background())
	if len(q.geraeumt) != 1 || q.stand != e.ReiseZeitenStand || !q.geraeumt[0].Equal(a.jetzt().Add(-e.ReiseZeitenAufbewahrung.D())) || len(q.anfragen) != vorher {
		t.Fatalf("nächtlicher Lauf: geräumt %v Stand %d, Anfragen %d → %d", q.geraeumt, q.stand, vorher, len(q.anfragen))
	}
}
