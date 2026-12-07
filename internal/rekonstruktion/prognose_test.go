package rekonstruktion

import (
	"context"
	"io"
	"log/slog"
	"testing"
	"time"
)

// prognoseQuelle: F1 (A 8:00 → B1 8:10 → C 8:30) meldet um 7:50 +2 min an B1 und C, um 8:20 +6 min an C.
type prognoseQuelle struct{ *testQuelle }

func (q *prognoseQuelle) LadeEchtzeit(_ context.Context, p *Fahrplan, z *Zeitleiste, _ Echtzeitplan) error {
	if z.Datum == testTag && z.Stand("rt") == 0 {
		t1, t2 := uint32(zeit(p, 7, 50)), uint32(zeit(p, 8, 20))
		z.Fuege(p, "rt", 0, []uint32{2, 3, 3}, []uint32{t1, t1, t2}, []int64{zeit(p, 8, 12), zeit(p, 8, 32), zeit(p, 8, 36)}, []int64{zeit(p, 8, 12), 0, 0}, []uint8{0, 0, 0}, []uint8{0, 0, 0})
	}
	return nil
}

// 30 min vor der Ankunft wusste niemand etwas von B1 (Plan 8:10 statt 8:12: −2) und für C galt +2 (8:32 statt
// 8:36: −4); 15 min vorher stimmte beides. Vorläufe aus auskunft.prognose_stufen_min (hier 30 und 15).
func TestPrognosen(t *testing.T) {
	p := testPlan(t)
	e := testEinstellungen()
	e.PrognoseStufenMin, e.PrognoseStichprobe, e.PrognoseMinHalte = []int{30, 15}, 100, 1
	a, _ := NeueAuskunft(e, &prognoseQuelle{&testQuelle{p: p}}, NeueGeo("http://127.0.0.1:1", "", "test", time.Second), slog.New(slog.NewTextHandler(io.Discard, nil)))
	a.jetzt = func() time.Time { return time.Unix(zeit(p, 12, 0)+86400, 0) }
	if err := a.Aktualisiere(context.Background()); err != nil {
		t.Fatal(err)
	}
	x, err := a.Prognosen(context.Background(), testTag.String())
	if err != nil {
		t.Fatal(err)
	}
	g := x.Gesamt
	if x.Fahrten != 1 || len(g) != 2 || g[0].Halte != 2 || g[0].Abw != 3 || g[0].Neigung != -3 || g[0].OhneVorh != 50 || g[1].Abw != 0 || g[1].Genau1 != 100 {
		t.Fatalf("%+v", x)
	}
	if len(x.Quellen) != 1 || x.Quellen[0].Name != "rt" || len(x.Verkehr) != 1 {
		t.Fatalf("Gruppen: %+v %+v", x.Quellen, x.Verkehr)
	}
}
