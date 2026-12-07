package rohspeicher

import (
	"errors"
	"io"
	"os"
	"testing"
	"time"
)

func TestLeserFolgtWachsendemSegment(t *testing.T) {
	dir := t.TempDir()
	s := neuerTestSchreiber(t, dir, "keiner", time.Hour)
	schreibe(t, s, Datensatz{Zeit: t0, Strom: "a", Art: ArtAntwort, Inhalt: []byte("eins")})
	dek, _ := NeuerDekompressor(nil)
	l, err := OeffneSegment(SegmentPfad(dir, "q", t0), dek)
	if err != nil {
		t.Fatal(err)
	}
	defer l.Schliesse()
	if d, err := l.Naechster(); err != nil || string(d.Inhalt) != "eins" || l.Nummer() != 1 {
		t.Fatalf("erster Datensatz: %v, Nummer %d", err, l.Nummer())
	}
	if _, err := l.Naechster(); !errors.Is(err, io.EOF) {
		t.Fatalf("am Ende erwartet io.EOF, bekam %v", err)
	}
	schreibe(t, s, Datensatz{Zeit: t0.Add(time.Second), Strom: "a", Art: ArtAntwort, Inhalt: []byte("zwei")})
	if err := l.Fortsetzen(); err != nil {
		t.Fatal(err)
	}
	if d, err := l.Naechster(); err != nil || string(d.Inhalt) != "zwei" || l.Nummer() != 2 {
		t.Fatalf("nach Fortsetzen: %v, Nummer %d", err, l.Nummer())
	}
}

func TestLeserWartetAufHalbGeschriebenenDatensatz(t *testing.T) {
	dir := t.TempDir()
	// vollständiger Rahmen aus einem zweiten Segment als Vorlage
	vorlage := t.TempDir()
	sv := neuerTestSchreiber(t, vorlage, "keiner", time.Hour)
	schreibe(t, sv, Datensatz{Zeit: t0, Strom: "a", Art: ArtAntwort, Inhalt: zufall(t, 5000)})
	sv.Schliesse()
	voll, _ := os.ReadFile(SegmentPfad(vorlage, "q", t0))
	rahmen := voll[len(segmentKopf):]

	s := neuerTestSchreiber(t, dir, "keiner", time.Hour)
	schreibe(t, s, Datensatz{Zeit: t0, Strom: "b", Art: ArtAntwort, Inhalt: []byte("vorher")})
	s.Schliesse()
	pfad := SegmentPfad(dir, "q", t0)
	f, _ := os.OpenFile(pfad, os.O_APPEND|os.O_WRONLY, 0)
	f.Write(rahmen[:len(rahmen)/2])

	dek, _ := NeuerDekompressor(nil)
	l, _ := OeffneSegment(pfad, dek)
	defer l.Schliesse()
	l.Naechster()
	if _, err := l.Naechster(); !errors.Is(err, ErrAbgeschnitten) {
		t.Fatalf("halber Datensatz: erwartet ErrAbgeschnitten, bekam %v", err)
	}
	f.Write(rahmen[len(rahmen)/2:])
	f.Close()
	l.Fortsetzen()
	if d, err := l.Naechster(); err != nil || d.Strom != "a" || len(d.Inhalt) != 5000 || l.Nummer() != 2 {
		t.Fatalf("nach Vervollständigung: %v, Nummer %d", err, l.Nummer())
	}
}

func TestLeserVergisstAlteKetten(t *testing.T) {
	dir := t.TempDir()
	s := neuerTestSchreiber(t, dir, "keiner", time.Hour)
	gross := zufall(t, 100_000)
	schreibe(t, s, Datensatz{Zeit: t0, Strom: "zip", Art: ArtAntwort, Inhalt: gross})
	for i := 1; i <= 5; i++ {
		schreibe(t, s, Datensatz{Zeit: t0.Add(time.Duration(i) * 30 * time.Minute), Strom: "feed", Art: ArtAntwort, Inhalt: []byte("x")})
	}
	schreibe(t, s, Datensatz{Zeit: t0.Add(3 * time.Hour), Strom: "zip", Art: ArtAntwort, Inhalt: gross})
	s.Schliesse()

	dek, _ := NeuerDekompressor(nil)
	l, _ := OeffneSegment(SegmentPfad(dir, "q", t0), dek)
	defer l.Schliesse()
	l.VergesseNach(time.Hour)
	l.aufraeumenAlle = 1
	for i := 0; i < 6; i++ {
		if _, err := l.Naechster(); err != nil {
			t.Fatal(err)
		}
	}
	if _, ok := l.vorher["zip"]; ok {
		t.Fatal("die Teile des Zips sollen nach mehr als vollstand_abstand vergessen sein")
	}
	if d, err := l.Naechster(); err != nil || len(d.Inhalt) != len(gross) {
		t.Fatalf("späterer Vollstand muss ohne die vergessenen Teile lesbar sein: %v", err)
	}
}

func TestLeserNurKopfUndGroesse(t *testing.T) {
	dir := t.TempDir()
	s := neuerTestSchreiber(t, dir, "keiner", time.Hour)
	schreibe(t, s, Datensatz{Zeit: t0, Strom: "_betrieb", Art: ArtBetrieb, Meta: map[string]string{"ereignis": "start"}})
	schreibe(t, s, Datensatz{Zeit: t0.Add(time.Second), Strom: "a", Art: ArtAntwort, Inhalt: zufall(t, 50_000)})
	schreibe(t, s, Datensatz{Zeit: t0.Add(2 * time.Second), Strom: "a", Art: ArtAntwort, Inhalt: zufall(t, 50_000)})
	s.Schliesse()
	dek, _ := NeuerDekompressor(nil)
	l, _ := OeffneSegment(SegmentPfad(dir, "q", t0), dek)
	defer l.Schliesse()
	l.NurKopf()
	d, err := l.Naechster()
	if err != nil || d.Meta["ereignis"] != "start" {
		t.Fatalf("Kopf des Betriebsdatensatzes: %+v, %v", d, err)
	}
	g, err := l.NaechsteGroesse()
	if err != nil || g < 50_000 {
		t.Fatalf("Größe des nächsten Rahmens: %d, %v", g, err)
	}
	for i := 0; i < 2; i++ {
		d, err := l.Naechster()
		if err != nil || d.Strom != "a" || d.Inhalt != nil || l.Nummer() != uint64(i+2) {
			t.Fatalf("Kopf ohne Inhalt erwartet: %+v, %v", d.Strom, err)
		}
	}
	if len(l.vorher) != 0 {
		t.Fatal("im Kopfmodus sollen keine Teile gemerkt werden")
	}
	if _, err := l.NaechsteGroesse(); !errors.Is(err, io.EOF) {
		t.Fatalf("am Ende erwartet io.EOF, bekam %v", err)
	}
}

func TestLeserOhneVerweise(t *testing.T) {
	dir := t.TempDir()
	s := neuerTestSchreiber(t, dir, "keiner", time.Hour)
	schreibe(t, s, Datensatz{Zeit: t0, Strom: "zip", Art: ArtAntwort, Inhalt: zufall(t, 1000)})
	s.Schliesse()
	dek, _ := NeuerDekompressor(nil)
	l, _ := OeffneSegment(SegmentPfad(dir, "q", t0), dek)
	defer l.Schliesse()
	l.OhneVerweise()
	if d, err := l.Naechster(); err != nil || len(d.Inhalt) != 1000 || len(l.vorher) != 0 {
		t.Fatalf("ohne Verweise: %v, gemerkt %d", err, len(l.vorher))
	}
}
