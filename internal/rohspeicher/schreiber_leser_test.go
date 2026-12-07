package rohspeicher

import (
	"bytes"
	"errors"
	"io"
	"os"
	"testing"
	"time"
)

var t0 = time.Date(2026, 10, 5, 10, 0, 0, 0, time.UTC)

func neuerTestSchreiber(t *testing.T, wurzel, zerlegung string, abstand time.Duration) *Schreiber {
	t.Helper()
	k, err := NeuerKompressor(3, nil)
	if err != nil {
		t.Fatal(err)
	}
	s, err := NeuerSchreiber(SchreiberOptionen{Wurzel: wurzel, Quelle: "q", Zerlegung: zerlegung, VollstandAbstand: abstand, Kompressor: k})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.Schliesse() }) // Windows löscht offene Dateien im TempDir nicht
	return s
}

func schreibe(t *testing.T, s *Schreiber, d Datensatz) Statistik {
	t.Helper()
	st, err := s.Schreibe(d)
	if err != nil {
		t.Fatal(err)
	}
	return st
}

func liesAlle(t *testing.T, pfad string, dek *Dekompressor) ([]Datensatz, error) {
	t.Helper()
	if dek == nil {
		dek, _ = NeuerDekompressor(nil)
	}
	l, err := OeffneSegment(pfad, dek)
	if err != nil {
		t.Fatal(err)
	}
	defer l.Schliesse()
	var alle []Datensatz
	for {
		d, err := l.Naechster()
		if errors.Is(err, io.EOF) {
			return alle, nil
		}
		if err != nil {
			return alle, err
		}
		alle = append(alle, d)
	}
}

func feed(t *testing.T, teile [][]byte) []byte {
	var b []byte
	for i, x := range teile {
		b = append(b, protobufFeld(2, append([]byte{byte(i)}, x...))...)
	}
	return b
}

func TestRundreiseMehrererStroeme(t *testing.T) {
	dir := t.TempDir()
	s := neuerTestSchreiber(t, dir, "protobuf", time.Hour)
	teile := [][]byte{zufall(t, 500), zufall(t, 500), zufall(t, 500)}
	var erwartet []Datensatz
	for i := 0; i < 3; i++ {
		teile[1] = zufall(t, 500)
		erwartet = append(erwartet,
			Datensatz{Zeit: t0.Add(time.Duration(i) * 10 * time.Second), Strom: "a", Art: ArtAntwort, Status: 200, Meta: map[string]string{"etag": "x"}, Inhalt: feed(t, teile)},
			Datensatz{Zeit: t0.Add(time.Duration(i)*10*time.Second + time.Second), Strom: "b", Art: ArtAntwort, Status: 200, Inhalt: feed(t, [][]byte{zufall(t, 50)})})
	}
	for _, d := range erwartet {
		schreibe(t, s, d)
	}
	if err := s.Schliesse(); err != nil {
		t.Fatal(err)
	}
	gelesen, err := liesAlle(t, SegmentPfad(dir, "q", t0), nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(gelesen) != len(erwartet) {
		t.Fatalf("%d Datensätze gelesen, erwartet %d", len(gelesen), len(erwartet))
	}
	for i := range erwartet {
		g, e := gelesen[i], erwartet[i]
		if !g.Zeit.Equal(e.Zeit) || g.Strom != e.Strom || g.Art != e.Art || g.Status != e.Status || !bytes.Equal(g.Inhalt, e.Inhalt) || g.Meta["etag"] != e.Meta["etag"] {
			t.Fatalf("Datensatz %d weicht ab", i)
		}
	}
}

func TestGleicheAntwortKostetFastNichts(t *testing.T) {
	s := neuerTestSchreiber(t, t.TempDir(), "keiner", time.Hour)
	inhalt := zufall(t, 100_000)
	st1 := schreibe(t, s, Datensatz{Zeit: t0, Strom: "a", Art: ArtAntwort, Inhalt: inhalt})
	st2 := schreibe(t, s, Datensatz{Zeit: t0.Add(time.Second), Strom: "a", Art: ArtAntwort, Inhalt: inhalt})
	if st2.BekannteTeile != 1 || st2.GespeichertBytes*100 > st1.GespeichertBytes {
		t.Fatalf("zweite gleiche Antwort: %+v, erste: %+v", st2, st1)
	}
}

func TestUnveraendertBrichtAbgleichNicht(t *testing.T) {
	dir := t.TempDir()
	s := neuerTestSchreiber(t, dir, "protobuf", time.Hour)
	teile := make([][]byte, 10)
	for i := range teile {
		teile[i] = zufall(t, 1000)
	}
	schreibe(t, s, Datensatz{Zeit: t0, Strom: "a", Art: ArtAntwort, Inhalt: feed(t, teile)})
	schreibe(t, s, Datensatz{Zeit: t0.Add(10 * time.Second), Strom: "a", Art: ArtUnveraendert, Status: 304})
	schreibe(t, s, Datensatz{Zeit: t0.Add(15 * time.Second), Strom: "a", Art: ArtFehler, Status: 503, Inhalt: []byte("Wartung")})
	teile[5] = zufall(t, 1000)
	st := schreibe(t, s, Datensatz{Zeit: t0.Add(20 * time.Second), Strom: "a", Art: ArtAntwort, Inhalt: feed(t, teile)})
	if st.NeueTeile != 1 || st.BekannteTeile != 9 {
		t.Fatalf("erwartet 1 neues und 9 bekannte Teile, bekam %+v", st)
	}
	s.Schliesse()
	alle, err := liesAlle(t, SegmentPfad(dir, "q", t0), nil)
	if err != nil || len(alle) != 4 || !bytes.Equal(alle[3].Inhalt, feed(t, teile)) || string(alle[2].Inhalt) != "Wartung" {
		t.Fatalf("Wiederherstellung falsch: %d Datensätze, %v", len(alle), err)
	}
}

func TestVollstandNachAbstand(t *testing.T) {
	s := neuerTestSchreiber(t, t.TempDir(), "keiner", 45*time.Minute)
	inhalt := zufall(t, 1000)
	schreibe(t, s, Datensatz{Zeit: t0, Strom: "a", Art: ArtAntwort, Inhalt: inhalt})
	if st := schreibe(t, s, Datensatz{Zeit: t0.Add(30 * time.Minute), Strom: "a", Art: ArtAntwort, Inhalt: inhalt}); st.BekannteTeile != 1 {
		t.Fatalf("innerhalb des Abstands erwartet Verweis, bekam %+v", st)
	}
	if st := schreibe(t, s, Datensatz{Zeit: t0.Add(46 * time.Minute), Strom: "a", Art: ArtAntwort, Inhalt: inhalt}); st.BekannteTeile != 0 || st.NeueTeile != 1 {
		t.Fatalf("nach dem Abstand erwartet Vollstand, bekam %+v", st)
	}
}

func TestTageswechselNeuesSegment(t *testing.T) {
	dir := t.TempDir()
	s := neuerTestSchreiber(t, dir, "keiner", time.Hour)
	vorher := time.Date(2026, 10, 5, 23, 59, 59, 0, time.UTC)
	nachher := time.Date(2026, 10, 6, 0, 0, 1, 0, time.UTC)
	inhalt := zufall(t, 100)
	schreibe(t, s, Datensatz{Zeit: vorher, Strom: "a", Art: ArtAntwort, Inhalt: inhalt})
	if st := schreibe(t, s, Datensatz{Zeit: nachher, Strom: "a", Art: ArtAntwort, Inhalt: inhalt}); st.NeueTeile != 1 {
		t.Fatalf("neues Segment soll mit Vollstand beginnen: %+v", st)
	}
	s.Schliesse()
	for _, tag := range []time.Time{vorher, nachher} {
		alle, err := liesAlle(t, SegmentPfad(dir, "q", tag), nil)
		if err != nil || len(alle) != 1 || !bytes.Equal(alle[0].Inhalt, inhalt) {
			t.Fatalf("Segment %s: %d Datensätze, %v", tag.Format(time.DateOnly), len(alle), err)
		}
	}
}

func TestAbgeschnittenesEndeWirdErkanntUndRepariert(t *testing.T) {
	dir := t.TempDir()
	s := neuerTestSchreiber(t, dir, "keiner", time.Hour)
	for i := 0; i < 3; i++ {
		schreibe(t, s, Datensatz{Zeit: t0.Add(time.Duration(i) * time.Second), Strom: "a", Art: ArtAntwort, Inhalt: zufall(t, 200)})
	}
	s.Schliesse()
	pfad := SegmentPfad(dir, "q", t0)
	info, _ := os.Stat(pfad)
	if err := os.Truncate(pfad, info.Size()-5); err != nil {
		t.Fatal(err)
	}
	alle, err := liesAlle(t, pfad, nil)
	if !errors.Is(err, ErrAbgeschnitten) || len(alle) != 2 {
		t.Fatalf("erwartet 2 Datensätze und ErrAbgeschnitten, bekam %d, %v", len(alle), err)
	}
	s2 := neuerTestSchreiber(t, dir, "keiner", time.Hour)
	schreibe(t, s2, Datensatz{Zeit: t0.Add(time.Minute), Strom: "a", Art: ArtAntwort, Inhalt: zufall(t, 200)})
	s2.Schliesse()
	alle, err = liesAlle(t, pfad, nil)
	if err != nil || len(alle) != 3 {
		t.Fatalf("nach Reparatur erwartet 3 Datensätze, bekam %d, %v", len(alle), err)
	}
}

func TestSchreibenUndLesenMitWoerterbuch(t *testing.T) {
	dir := t.TempDir()
	w, err := TrainiereWoerterbuch(beispielProben(1500), 8192, 3)
	if err != nil {
		t.Fatal(err)
	}
	k, _ := NeuerKompressor(3, w)
	s, err := NeuerSchreiber(SchreiberOptionen{Wurzel: dir, Quelle: "q", Zerlegung: "keiner", VollstandAbstand: time.Hour, Kompressor: k})
	if err != nil {
		t.Fatal(err)
	}
	probe := beispielProben(1)[0]
	schreibe(t, s, Datensatz{Zeit: t0, Strom: "a", Art: ArtAntwort, Inhalt: probe})
	s.Schliesse()
	dek, _ := NeuerDekompressor([][]byte{w})
	alle, err := liesAlle(t, SegmentPfad(dir, "q", t0), dek)
	if err != nil || len(alle) != 1 || !bytes.Equal(alle[0].Inhalt, probe) {
		t.Fatalf("Lesen mit Wörterbuch fehlgeschlagen: %v", err)
	}
	_, err = liesAlle(t, SegmentPfad(dir, "q", t0), nil)
	if err == nil || !bytes.Contains([]byte(err.Error()), []byte("Wörterbuch")) {
		t.Fatalf("ohne Wörterbuch erwartet Hinweis auf Wörterbuch, bekam %v", err)
	}
}
