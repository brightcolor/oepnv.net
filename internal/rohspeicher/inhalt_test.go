package rohspeicher

import (
	"archive/zip"
	"bufio"
	"bytes"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"maps"
	"math/rand/v2"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/klauspost/compress/zstd"
)

type testDatei struct {
	name, inhalt string
}

func baueTestZip(t *testing.T, kommentar string, dateien ...testDatei) []byte {
	t.Helper()
	var b bytes.Buffer
	zw := zip.NewWriter(&b)
	zw.SetComment(kommentar)
	for i, d := range dateien {
		fh := &zip.FileHeader{Name: d.name, Method: zip.Deflate, Comment: "k" + d.name,
			Modified: time.Date(2026, 10, 6, 3, 58, 40+i, 0, time.UTC), ExternalAttrs: uint32(i) << 16}
		if i == 1 {
			// wie NVBW (07.10.2026): NTFS-Zeitstempel mit Sekundenbruchteilen statt Unix-Zeitstempel
			fh.Modified = time.Time{}
			fh.ModifiedDate, fh.ModifiedTime = 0x5346, 0x1f54
			ntfs := []byte{0x0a, 0x00, 32, 0, 0, 0, 0, 0, 0x01, 0x00, 24, 0}
			for k := 0; k < 3; k++ {
				ntfs = binary.LittleEndian.AppendUint64(ntfs, 134041234567891234+uint64(k))
			}
			fh.Extra = ntfs
		}
		w, err := zw.CreateHeader(fh)
		if err != nil {
			t.Fatal(err)
		}
		io.WriteString(w, d.inhalt)
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

// fahrplan baut eine GTFS-artige Datei mit n Zeilen; aendern verändert einzelne Zeilen und fügt welche ein.
func fahrplan(n int, version int, aendern bool) string {
	var b strings.Builder
	b.WriteString("trip_id,stop_id,arrival_time\r\n")
	for i := 0; i < n; i++ {
		if aendern && i%37 == 5 {
			fmt.Fprintf(&b, "T%d,S%d,%02d:%02d:00 v%d\r\n", i, i%500, i%24, i%60, version)
			continue
		}
		if aendern && i%101 == 7 {
			fmt.Fprintf(&b, "NEU%d-%d,S1,00:00:00\r\n", version, i)
		}
		fmt.Fprintf(&b, "T%d,S%d,%02d:%02d:00\r\n", i, i%500, i%24, i%60)
	}
	return b.String()
}

func fassungen(t *testing.T) [][]byte {
	bin := string([]byte{0, 1, 2, 255, '\n', 0, 0})
	a := baueTestZip(t, "Verbund", testDatei{"agency.txt", "agency_id,name\n1,Verkehr"}, testDatei{"stop_times.txt", fahrplan(3000, 1, false)},
		testDatei{"leer.txt", ""}, testDatei{"bild.bin", bin})
	b := baueTestZip(t, "Verbund", testDatei{"agency.txt", "agency_id,name\n1,Verkehr"}, testDatei{"stop_times.txt", fahrplan(3000, 2, true)},
		testDatei{"leer.txt", ""}, testDatei{"bild.bin", bin}, testDatei{"neu.txt", "nur hier\n"})
	c := baueTestZip(t, "Verbund 2", testDatei{"agency.txt", "agency_id,name\n1,Verkehr\n2,Bus"}, testDatei{"stop_times.txt", fahrplan(3100, 3, true)},
		testDatei{"bild.bin", bin + "x"})
	return [][]byte{a, b, c}
}

// schreibeTage legt für jeden Tag die Datensätze an und liefert sie in Reihenfolge.
func schreibeTage(t *testing.T, wurzel string, tage map[time.Time][]Datensatz) {
	schreibeTageMit(t, wurzel, Dauer1h, tage)
}

// schreibeTageMit: abstand ist rohspeicher.vollstand_abstand; ab 24h verweisen spätere Antworten auf Teile früherer.
func schreibeTageMit(t *testing.T, wurzel string, abstand time.Duration, tage map[time.Time][]Datensatz) {
	t.Helper()
	for tag, ds := range tage {
		s, err := NeuerSchreiber(SchreiberOptionen{Wurzel: wurzel, Quelle: "regional", Zerlegung: "zip", VollstandAbstand: abstand, Kompressor: &Kompressor{}})
		if err != nil {
			t.Fatal(err)
		}
		for i, d := range ds {
			d.Zeit = tag.Add(time.Duration(i+1) * time.Hour)
			if _, err := s.Schreibe(d); err != nil {
				t.Fatal(err)
			}
		}
		s.Schliesse()
	}
}

const Dauer1h = time.Hour

func leseTag(t *testing.T, wurzel string, tag time.Time) []Datensatz {
	t.Helper()
	dek, _ := NeuerDekompressor(nil)
	l, err := OeffneSegment(SegmentPfad(wurzel, "regional", tag), dek)
	if err != nil {
		t.Fatal(err)
	}
	defer l.Schliesse()
	var ds []Datensatz
	for {
		d, err := l.Naechster()
		if errors.Is(err, io.EOF) {
			return ds
		}
		if err != nil {
			t.Fatal(err)
		}
		d.Inhalt = bytes.Clone(d.Inhalt)
		ds = append(ds, d)
	}
}

func pruefeGleich(t *testing.T, vorher, nachher []Datensatz) {
	t.Helper()
	if len(vorher) != len(nachher) {
		t.Fatalf("%d Datensätze statt %d", len(nachher), len(vorher))
	}
	for i := range vorher {
		a, b := vorher[i], nachher[i]
		if !a.Zeit.Equal(b.Zeit) || a.Strom != b.Strom || a.Art != b.Art || a.Status != b.Status || !maps.Equal(a.Meta, b.Meta) {
			t.Fatalf("Datensatz %d: Kopf %+v statt %+v", i, b, a)
		}
		if a.Meta != nil && b.Meta == nil || a.Meta == nil && b.Meta != nil {
			t.Fatalf("Datensatz %d: Meta nil/leer verschieden", i)
		}
		if bytes.Equal(a.Inhalt, b.Inhalt) {
			continue
		}
		if err := gleicheZipInhalte(a.Inhalt, b.Inhalt); err != nil {
			t.Fatalf("Datensatz %d: %v", i, err)
		}
	}
}

func testOptionen(wurzel string, tag time.Time, vollstand int) InhaltOptionen {
	dek, _ := NeuerDekompressor(nil)
	return InhaltOptionen{Wurzel: wurzel, Quelle: "regional", Tag: tag, Stufe: 3, VollstandTage: vollstand,
		Arbeit: wurzel + "/arbeit", Lesen: InhaltLesen{ZipStufe: 1, FensterMiB: 8, MaxKette: 50}, Dek: dek}
}

func TestInhaltRundweg(t *testing.T) {
	for _, vollstand := range []int{7, 1, 2} { // Vorgabe und andere Werte
		t.Run(fmt.Sprint("vollstand_", vollstand), func(t *testing.T) {
			wurzel := t.TempDir()
			f := fassungen(t)
			// Tag 1 (Nummer 20732) ist Vollstand-Tag bei 1 und 2, bei 7 nicht
			t1 := time.Date(2026, 10, 6, 0, 0, 0, 0, time.UTC)
			t2, t3 := t1.AddDate(0, 0, 1), t1.AddDate(0, 0, 2)
			antwort := func(strom string, b []byte, meta map[string]string) Datensatz {
				return Datensatz{Strom: strom, Art: ArtAntwort, Status: 200, Meta: meta, Inhalt: b}
			}
			etag := map[string]string{"ETag": `"abc"`}
			abstand := Dauer1h
			if vollstand == 7 {
				abstand = 48 * time.Hour // Datensätze mit Verweisen auf Teile des Vorgängers
			}
			schreibeTageMit(t, wurzel, abstand, map[time.Time][]Datensatz{
				t1: {antwort("u1", f[0], etag), antwort("u1", f[0], nil), {Strom: "_betrieb", Art: ArtBetrieb, Inhalt: []byte("start")},
					antwort("u2", []byte("kein zip"), nil), antwort("u1", f[1], nil), antwort("u1", f[0], nil),
					{Strom: "u1", Art: ArtFehler, Status: 503, Inhalt: []byte("weg")}},
				t2: {antwort("u1", f[1], nil), antwort("u1", f[2], nil), antwort("u3", f[2], nil)},
				t3: {antwort("u1", f[2], nil)},
			})
			vor1, vor2 := leseTag(t, wurzel, t1), leseTag(t, wurzel, t2)
			dek, _ := NeuerDekompressor(nil)
			if z, err := verweisZiele(SegmentPfad(wurzel, "regional", t1), dek); err != nil || (vollstand == 7) != (len(z) > 0) {
				t.Fatalf("Verweise im Original: %v %v", z, err)
			}
			for _, tag := range []time.Time{t1, t2} {
				a, b, err := LegeInhaltAb(testOptionen(wurzel, tag, vollstand))
				if err != nil {
					t.Fatal(err)
				}
				if b >= a {
					t.Errorf("%s: %d → %d Byte, kleiner erwartet", tag.Format(time.DateOnly), a, b)
				}
			}
			if _, _, err := LegeInhaltAb(testOptionen(wurzel, t1, vollstand)); !errors.Is(err, ErrSchonAbgelegt) {
				t.Fatalf("zweites Umwandeln: %v", err)
			}
			pruefeGleich(t, vor1, leseTag(t, wurzel, t1))
			pruefeGleich(t, vor2, leseTag(t, wurzel, t2))
			// Tag 1, Strom u1: A, A, B, A → voll/delta, gleich, delta/voll, gleich
			arten := artenIm(t, SegmentPfad(wurzel, "regional", t1))
			if arten[inhaltGleich] != 2 || arten[inhaltDelta]+arten[inhaltVoll] != 2 || arten[0] != 3 {
				t.Fatalf("Arten Tag 1: %v", arten)
			}
			// A → B im selben Tag immer Abgleich; B → erster Datensatz von Tag 2 nur ohne Vollstand am Tag 1
			wantDelta := 2
			if tagNummer(t1)%int64(vollstand) == 0 {
				wantDelta = 1
			}
			if arten[inhaltDelta] != wantDelta {
				t.Fatalf("Abgleiche Tag 1: %d, erwartet %d (%v)", arten[inhaltDelta], wantDelta, arten)
			}
			if _, err := os.Stat(wurzel + "/arbeit/regional-2026-10-06"); !os.IsNotExist(err) {
				t.Fatal("Arbeitsverzeichnis bleibt liegen")
			}
		})
	}
}

// Ein veränderter Bezug darf nie still einen falschen Inhalt liefern.
func TestInhaltBezugVeraendert(t *testing.T) {
	wurzel := t.TempDir()
	f := fassungen(t)
	t1 := time.Date(2026, 10, 6, 0, 0, 0, 0, time.UTC)
	t2 := t1.AddDate(0, 0, 1)
	a := Datensatz{Strom: "u1", Art: ArtAntwort, Status: 200}
	a1, a2 := a, a
	a1.Inhalt, a2.Inhalt = f[0], f[1]
	schreibeTage(t, wurzel, map[time.Time][]Datensatz{t1: {a1}, t2: {a2}})
	if _, _, err := LegeInhaltAb(testOptionen(wurzel, t1, 7)); err != nil {
		t.Fatal(err)
	}
	// Folgetag austauschen: gleiche Stelle, anderer Inhalt
	os.Remove(SegmentPfad(wurzel, "regional", t2))
	a2.Inhalt = f[2]
	schreibeTage(t, wurzel, map[time.Time][]Datensatz{t2: {a2}})
	dek, _ := NeuerDekompressor(nil)
	l, err := OeffneSegment(SegmentPfad(wurzel, "regional", t1), dek)
	if err != nil {
		t.Fatal(err)
	}
	defer l.Schliesse()
	if _, err := l.Naechster(); err == nil || !strings.Contains(err.Error(), "wiederherstellen") {
		t.Fatalf("Fehler beim Wiederherstellen erwartet, bekam %v", err)
	}
}

// Abgleich einer Datei: Rundweg mit Einfügen, Löschen, Ändern, doppelten Zeilen, Umstellen und letzter Zeile ohne Umbruch.
func TestKodiereDateiRundweg(t *testing.T) {
	r := rand.New(rand.NewPCG(1, 2))
	var alt []string
	for i := 0; i < 5000; i++ {
		alt = append(alt, fmt.Sprintf("zeile %d,%d\n", i, r.IntN(50)))
	}
	alt = append(alt, "doppelt\n", "doppelt\n")
	var neu []string
	for i, z := range alt {
		switch r.IntN(20) {
		case 0:
			continue
		case 1:
			neu = append(neu, "eingefügt\n")
		case 2:
			z = "geändert " + z
		}
		if i == 4000 {
			neu = append(neu, alt[10:20]...) // zurückliegende Zeilen: nur als Text möglich
		}
		neu = append(neu, z)
	}
	neu = append(neu, "ohne umbruch")
	enc, _ := zstd.NewWriter(nil, zstd.WithEncoderLevel(zstd.SpeedDefault))
	idx, err := baueZeilenIndex(neueZeilen(strings.NewReader(strings.Join(alt, ""))))
	if err != nil {
		t.Fatal(err)
	}
	form, befehle, text, sha, err := kodiereDatei(idx, neueZeilen(strings.NewReader(strings.Join(neu, ""))), enc)
	if err != nil || form != formDelta {
		t.Fatal(form, err)
	}
	a := &aufloeser{o: InhaltLesenVorgabe}
	var zu []func()
	tr, _ := a.entpacker(text, &zu)
	br, _ := a.entpacker(befehle, &zu)
	d := &deltaZeilen{bezug: neueZeilen(strings.NewReader(strings.Join(alt, ""))), befehle: bufio.NewReader(br), text: neueZeilen(tr)}
	var raus bytes.Buffer
	for {
		s, err := d.Zeile()
		if err == io.EOF {
			break
		}
		if err != nil {
			t.Fatal(err)
		}
		raus.Write(s)
	}
	if raus.String() != strings.Join(neu, "") {
		t.Fatal("Rundweg weicht ab")
	}
	if sha == [32]byte{} {
		t.Fatal("SHA fehlt")
	}
	if len(text) > len(strings.Join(neu, ""))/3 {
		t.Errorf("Text %d Byte, kaum Ersparnis", len(text))
	}
}

// artenIm zählt die Arten der Datensätze eines umgewandelten Segments (0: unverändert abgelegt).
func artenIm(t *testing.T, pfad string) map[inhaltArt]int {
	t.Helper()
	dek, _ := NeuerDekompressor(nil)
	l, err := OeffneSegment(pfad, dek)
	if err != nil {
		t.Fatal(err)
	}
	defer l.Schliesse()
	l.ohneHerstellen = true
	n := map[inhaltArt]int{}
	for {
		d, err := l.Naechster()
		if errors.Is(err, io.EOF) {
			return n
		}
		if err != nil {
			t.Fatal(err)
		}
		if d.Meta[inhaltMarke] == "" {
			n[0]++
			continue
		}
		k, err := dekodiereInhalt(d.Inhalt)
		if err != nil {
			t.Fatal(err)
		}
		n[k.Art]++
	}
}
