package rekonstruktion

import (
	"testing"
	"time"
)

// irisPlan: ICE 100 A 8:00 → B 9:00/9:02 → C 10:00, ICE 200 A 8:00 → C 9:30, Bus 100 A 9:00 → D 9:20 (andere
// Klasse, gleiche Nummer), RE 300 zweimal mit gleicher Nummer und Zeit (mehrdeutig).
func irisPlan(t *testing.T) *Fahrplan {
	t.Helper()
	zone, _ := time.LoadLocation("Europe/Berlin")
	p := &Fahrplan{Quelle: "delfi_original_gtfs", Version: "test", Zone: zone}
	p.Halte = []Halt{{ID: "A", Name: "A", Station: -1}, {ID: "B", Name: "B", Station: -1}, {ID: "C", Name: "C", Station: -1}, {ID: "D", Name: "D", Station: -1}}
	p.Linien = []Linie{{ID: "L1", Name: "ICE 1", Typ: 101}, {ID: "L2", Name: "Bus", Typ: 3}, {ID: "L3", Name: "RE3", Typ: 106}}
	p.Kalender = []Kalender{{ID: "immer", Tage: 0x7f, Von: testTag - 30, Bis: testTag + 30}}
	fahrt := func(id, nummer string, linie int32, halte []int32, an, ab []int32) {
		seq := make([]uint32, len(halte))
		for i := range seq {
			seq[i] = uint32(i + 1)
		}
		p.FuegeFahrt(Fahrt{ID: id, Nummer: nummer, Linie: linie, Kalender: 0}, halte, seq, an, ab)
	}
	fahrt("F1", "100", 0, []int32{0, 1, 2}, []int32{uhr(8, 0), uhr(9, 0), uhr(10, 0)}, []int32{uhr(8, 0), uhr(9, 2), uhr(10, 0)})
	fahrt("F2", "200", 0, []int32{0, 2}, []int32{uhr(8, 0), uhr(9, 30)}, []int32{uhr(8, 0), uhr(9, 30)})
	fahrt("F3", "100", 1, []int32{0, 3}, []int32{uhr(9, 0), uhr(9, 20)}, []int32{uhr(9, 0), uhr(9, 20)})
	fahrt("F4", "300", 2, []int32{0, 3}, []int32{uhr(7, 0), uhr(7, 30)}, []int32{uhr(7, 0), uhr(7, 30)})
	fahrt("F5", "300", 2, []int32{0, 3}, []int32{uhr(7, 0), uhr(7, 30)}, []int32{uhr(7, 0), uhr(7, 30)})
	hashes := make([]uint64, len(p.Fahrten))
	for i := range hashes {
		hashes[i] = uint64(2000 + i)
	}
	p.Indexe(hashes)
	return p
}

// Meldungen aus IRIS finden ihre Fahrt über Zugnummer und Soll-Minute: Ankunft und Abfahrt getrennt, Ausfall eines
// Halts als ausgelassen, mehrdeutige Schlüssel und andere Verkehrsklassen bleiben ohne Fahrt. Eine Fahrt mit
// Echtzeit einer Quelle mit höherem Rang behält diese.
func TestIRISEchtzeit(t *testing.T) {
	p := irisPlan(t)
	idx := irisIndex(p, testTag, []string{"zug"})
	z := NeueZeitleiste(testTag)
	z.SetzeVorrang([]string{"delfi_original_rt", "iris"})
	abruf := uint32(zeit(p, 9, 30))
	zeilen := []irisZeile{
		{zug: "100", soll: zeit(p, 9, 0), ist: zeit(p, 9, 7), t: abruf},                // F1 Ankunft B +7
		{zug: "100", soll: zeit(p, 9, 2), ist: zeit(p, 9, 9), t: abruf, abfahrt: true}, // F1 Abfahrt B +7
		{zug: "100", soll: zeit(p, 10, 0), t: abruf, ausfall: true},                    // F1 C fällt aus
		{zug: "200", soll: zeit(p, 9, 30), ist: zeit(p, 9, 45), t: abruf},              // F2 Ankunft C +15
		{zug: "300", soll: zeit(p, 7, 30), ist: zeit(p, 7, 35), t: abruf},              // mehrdeutig
		{zug: "999", soll: zeit(p, 9, 0), ist: zeit(p, 9, 1), t: abruf},                // unbekannt
	}
	// F2 hat schon DELFI-Echtzeit: IRIS weicht
	z.FuegePositionen(p, "delfi_original_rt", 1, []int32{1}, []uint32{abruf}, []int64{zeit(p, 9, 33)}, []int64{0}, []uint8{0}, []uint8{0})
	e := z.fuegeIRIS(p, "iris", idx, zeilen)
	if e.Zugeordnet != 4 || e.Mehrdeutig != 1 || e.OhneFahrt != 1 {
		t.Fatalf("Ergebnis: %+v", e)
	}
	var l Lage
	basis := testTag.Basis(p.Zone)
	z.Lage(p, 0, basis, Ist, &l)
	if z.QuelleVon(0) != "iris" || !l.Echtzeit || l.An[1] != zeit(p, 9, 7) || l.Ab[1] != zeit(p, 9, 9) || l.Bedient[2] {
		t.Fatalf("F1: Quelle %q, %+v", z.QuelleVon(0), l)
	}
	z.Lage(p, 1, basis, Ist, &l)
	if z.QuelleVon(1) != "delfi_original_rt" || l.An[1] != zeit(p, 9, 33) {
		t.Fatalf("F2 behält DELFI: Quelle %q, %+v", z.QuelleVon(1), l)
	}
	if z.HatEchtzeit(2) || z.HatEchtzeit(3) || z.HatEchtzeit(4) {
		t.Fatal("Bus und mehrdeutige Fahrten ohne Echtzeit")
	}
	// mit Bussen als Klasse findet der Bus seine Meldung (gleiche Nummer, andere Minute als der ICE)
	if idx := irisIndex(p, testTag, []string{"zug", "bus"}); idx[irisSchluessel{"100", zeit(p, 9, 20) / 60}].f != 2 {
		t.Fatalf("Bus im Index: %+v", idx)
	}
}
