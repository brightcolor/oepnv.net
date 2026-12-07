package rohspeicher

import (
	"bytes"
	"encoding/binary"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"testing"
	"time"
)

func TestOhneKompressionWirdUnveraendertAbgelegt(t *testing.T) {
	dir := t.TempDir()
	k, err := NeuerKompressor(0, nil)
	if err != nil {
		t.Fatal(err)
	}
	s, _ := NeuerSchreiber(SchreiberOptionen{Wurzel: dir, Quelle: "q", Zerlegung: "keiner", VollstandAbstand: time.Hour, Kompressor: k})
	inhalt := zufall(t, 100_000)
	st := schreibe(t, s, Datensatz{Zeit: t0, Strom: "a", Art: ArtAntwort, Inhalt: inhalt})
	s.Schliesse()
	if st.GespeichertBytes < len(inhalt) || st.GespeichertBytes > len(inhalt)+200 {
		t.Fatalf("unkomprimiert erwartet etwa %d Byte, gespeichert %d", len(inhalt), st.GespeichertBytes)
	}
	alle, err := liesAlle(t, SegmentPfad(dir, "q", t0), nil)
	if err != nil || len(alle) != 1 || !bytes.Equal(alle[0].Inhalt, inhalt) {
		t.Fatalf("Lesen unkomprimierter Datensätze fehlgeschlagen: %v", err)
	}
}

func TestOffenerRahmenGiltAlsAbgeschnitten(t *testing.T) {
	dir := t.TempDir()
	pfad := SegmentPfad(dir, "q", t0)
	os.MkdirAll(filepath.Dir(pfad), 0o755)
	var b []byte
	b = append(b, segmentKopf...)
	b = binary.LittleEndian.AppendUint32(b, laengeOffen)
	b = binary.LittleEndian.AppendUint32(b, 0)
	b = append(b, []byte("halb geschrieben")...)
	os.WriteFile(pfad, b, 0o644)

	alle, err := liesAlle(t, pfad, nil)
	if len(alle) != 0 || !errors.Is(err, ErrAbgeschnitten) {
		t.Fatalf("offener Rahmen: %d Datensätze, %v", len(alle), err)
	}
	s := neuerTestSchreiber(t, dir, "keiner", time.Hour)
	schreibe(t, s, Datensatz{Zeit: t0, Strom: "a", Art: ArtAntwort, Inhalt: []byte("neu")})
	s.Schliesse()
	alle, err = liesAlle(t, pfad, nil)
	if err != nil || len(alle) != 1 || string(alle[0].Inhalt) != "neu" {
		t.Fatalf("nach Reparatur: %d Datensätze, %v", len(alle), err)
	}
}

func TestVerdichteBehaeltInhalt(t *testing.T) {
	dir := t.TempDir()
	k1, _ := NeuerKompressor(1, nil)
	s, _ := NeuerSchreiber(SchreiberOptionen{Wurzel: dir, Quelle: "q", Zerlegung: "protobuf", VollstandAbstand: time.Hour, Kompressor: k1})
	teile := make([][]byte, 8)
	for i := range teile {
		teile[i] = bytes.Repeat([]byte{byte('a' + i)}, 3000)
	}
	for i := 0; i < 30; i++ {
		teile[i%8] = append(bytes.Repeat([]byte{byte(i)}, 2000), []byte("Gleis 7 Verspätung")...)
		schreibe(t, s, Datensatz{Zeit: t0.Add(time.Duration(i) * 10 * time.Second), Strom: "a", Art: ArtAntwort, Inhalt: feed(t, teile)})
		if i%5 == 0 {
			schreibe(t, s, Datensatz{Zeit: t0.Add(time.Duration(i)*10*time.Second + time.Second), Strom: "b", Art: ArtUnveraendert, Status: 304})
		}
	}
	s.Schliesse()
	pfad := SegmentPfad(dir, "q", t0)
	vorher, err := liesAlle(t, pfad, nil)
	if err != nil {
		t.Fatal(err)
	}

	k19, _ := NeuerKompressor(19, nil)
	dek, _ := NeuerDekompressor(nil)
	alt, neu, err := Verdichte(pfad, dek, k19)
	if err != nil {
		t.Fatal(err)
	}
	if neu > alt {
		t.Fatalf("nachverdichtet größer: %d > %d", neu, alt)
	}
	nachher, err := liesAlle(t, pfad, nil)
	if err != nil || len(nachher) != len(vorher) {
		t.Fatalf("nach dem Verdichten %d statt %d Datensätze, %v", len(nachher), len(vorher), err)
	}
	for i := range vorher {
		if !bytes.Equal(vorher[i].Inhalt, nachher[i].Inhalt) || vorher[i].Strom != nachher[i].Strom || !vorher[i].Zeit.Equal(nachher[i].Zeit) {
			t.Fatalf("Datensatz %d verändert", i)
		}
	}
	if _, _, err := Verdichte(pfad, dek, k19); !errors.Is(err, ErrSchonVerdichtet) {
		t.Fatalf("zweiter Lauf: erwartet ErrSchonVerdichtet, bekam %v", err)
	}
	if _, err := os.Stat(pfad + ".neu"); !os.IsNotExist(err) {
		t.Fatal("Zwischendatei .neu blieb liegen")
	}
}

func TestGueltigesEndeOhneGrossePuffer(t *testing.T) {
	dir := t.TempDir()
	k, _ := NeuerKompressor(0, nil)
	s, _ := NeuerSchreiber(SchreiberOptionen{Wurzel: dir, Quelle: "q", Zerlegung: "keiner", VollstandAbstand: time.Hour, Kompressor: k})
	schreibe(t, s, Datensatz{Zeit: t0, Strom: "a", Art: ArtAntwort, Inhalt: zufall(t, 20<<20)})
	s.Schliesse()
	f, err := os.OpenFile(SegmentPfad(dir, "q", t0), os.O_RDWR, 0)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	var vorher, nachher runtime.MemStats
	runtime.GC()
	runtime.ReadMemStats(&vorher)
	ende, err := gueltigesEnde(f)
	runtime.ReadMemStats(&nachher)
	info, _ := f.Stat()
	if err != nil || ende != info.Size() {
		t.Fatalf("Ende %d, Dateigröße %d, %v", ende, info.Size(), err)
	}
	if neu := nachher.TotalAlloc - vorher.TotalAlloc; neu > 8<<20 {
		t.Fatalf("Prüfung des Segmentendes belegte %d MB, erwartet deutlich unter der Rahmengröße von 20 MB", neu>>20)
	}
}
