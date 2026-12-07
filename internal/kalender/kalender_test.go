package kalender

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"
)

const testFeiertage = `[
 {"startDate":"2026-10-03","endDate":"2026-10-03","name":[{"language":"EN","text":"German Unity Day"},{"language":"DE","text":"Tag der Deutschen Einheit"}],"nationwide":true},
 {"startDate":"2026-10-31","endDate":"2026-10-31","name":[{"language":"DE","text":"Reformationstag"}],"nationwide":false,"subdivisions":[{"code":"DE-NI"},{"code":"DE-HB"}]},
 {"startDate":"2026-08-08","endDate":"2026-08-08","name":[{"language":"DE","text":"Friedensfest"}],"nationwide":false,"subdivisions":[{"code":"DE-BY-AU"}]}]`

const testFerien = `[{"startDate":"2026-10-05","endDate":"2026-10-17","name":[{"language":"DE","text":"Herbstferien"}],"nationwide":false,"subdivisions":[{"code":"DE-HE"}]}]`

func testKalender(t *testing.T) (*Kalender, *int) {
	k := Neu("feiertage?von={von}&bis={bis}", "ferien?von={von}&bis={bis}", "", time.Second, time.Hour)
	abrufe := 0
	k.hole = func(_ context.Context, url string) ([]eintrag, error) {
		abrufe++
		if !strings.Contains(url, "von=2026-01-01&bis=2026-12-31") {
			return nil, errors.New("Jahr fehlt: " + url)
		}
		if strings.HasPrefix(url, "feiertage") {
			return lies(strings.NewReader(testFeiertage))
		}
		return lies(strings.NewReader(testFerien))
	}
	return k, &abrufe
}

func TestTag(t *testing.T) {
	k, abrufe := testKalender(t)
	ctx := context.Background()
	tag := func(j, m, d int) time.Time { return time.Date(j, time.Month(m), d, 12, 0, 0, 0, time.UTC) }
	for _, f := range []struct {
		land                  string
		tag                   time.Time
		art, feiertag, ferien string
	}{
		{"DE-HE", tag(2026, 10, 7), WerktagFerien, "", "Herbstferien"},
		{"DE-HE", tag(2026, 10, 10), Samstag, "", "Herbstferien"},
		{"DE-NI", tag(2026, 10, 7), WerktagSchule, "", ""},
		{"DE-NI", tag(2026, 10, 3), Feiertag, "Tag der Deutschen Einheit", ""},
		{"DE-NI", tag(2026, 10, 30), WerktagSchule, "", ""},
		{"DE-HB", tag(2026, 10, 31), Feiertag, "Reformationstag", ""},
		{"DE-BY", tag(2026, 10, 31), Samstag, "", ""},
		{"DE-BY", tag(2026, 8, 8), Samstag, "", ""}, // nur Augsburg: zählt nicht für ganz Bayern
		{"DE-BY", tag(2026, 10, 11), Sonntag, "", ""},
		{"", tag(2026, 10, 7), OhneLand, "", ""},
	} {
		art, fei, fer, err := k.Tag(ctx, f.land, f.tag)
		if err != nil || art != f.art || fei != f.feiertag || fer != f.ferien {
			t.Fatalf("%s %s: %q %q %q %v", f.land, f.tag.Format("02.01."), art, fei, fer, err)
		}
	}
	if *abrufe != 2 {
		t.Fatalf("ein Abruf je Liste und Jahr erwartet, waren %d", *abrufe)
	}
	// anderes Jahr schlägt fehl; während der Pause kein neuer Abruf
	if _, _, _, err := k.Tag(ctx, "DE-HE", tag(2027, 1, 4)); err == nil {
		t.Fatal("Fehler für 2027 erwartet")
	}
	n := *abrufe
	if _, _, _, err := k.Tag(ctx, "DE-HE", tag(2027, 1, 5)); err == nil || *abrufe != n {
		t.Fatalf("während der Pause kein Abruf: %v, %d Abrufe", err, *abrufe-n)
	}
}

func TestLiesFehler(t *testing.T) {
	if _, err := lies(strings.NewReader(`{"fehler":1}`)); err == nil {
		t.Fatal("kein Feld: Fehler erwartet")
	}
	if _, err := lies(strings.NewReader(`[{"startDate":"gestern","endDate":"2026-01-01"}]`)); err == nil || !strings.Contains(err.Error(), "ungültiges Datum") {
		t.Fatalf("ungültiges Datum: %v", err)
	}
}
