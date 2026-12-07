package verarbeitung

import (
	"archive/zip"
	"encoding/binary"
	"errors"
	"hash/fnv"
	"io"
	"math"
	"slices"
	"strings"
)

// ohneZeitRoh markiert eine leere Ankunfts- oder Abfahrtszeit im Zwischenspeicher.
const ohneZeitRoh = math.MinInt32

// haltzeile ist eine Zeile aus stop_times.txt; stop ist der Index in der Liste der stop_ids.
type haltzeile struct {
	seq, stop uint32
	an, ab    int32
}

// fahrtinhalte liest stop_times.txt und fasst die Halte jeder Fahrt zu einem Inhalt zusammen
// (Hash über stop_sequence, stop_id, Ankunft und Abfahrt). Jeder Inhalt, der in bekannt fehlt,
// geht einmal nach gtfs_fahrtinhalt; Fahrten mit gleichem Inhalt teilen ihn, auch über Versionen.
// Ergebnis ist der Inhalt je trip_id.
//
// Mit streamen liest fahrtinhalte die Datei Fahrt für Fahrt, solange ihre Zeilen nach Fahrt gruppiert
// sind (in allen bekannten Feeds der Fall). Taucht eine Fahrt ein zweites Mal auf, liest es die Datei
// erneut, sammelt alle Zeilen im Speicher und meldet gruppiert = false. Die Inhalte, die bis dahin
// geschrieben wurden, sind Bruchstücke ohne Verweis; der Neuaufbau der Quelle räumt sie ab.
func fahrtinhalte(r *zip.Reader, quelle string, bekannt map[uint64]struct{}, aus Ausgabe, streamen bool) (map[string]uint64, bool, error) {
	if streamen {
		ergebnis, gruppiert, err := leseInhalte(r, quelle, bekannt, aus, true)
		if err != nil || gruppiert {
			return ergebnis, gruppiert, err
		}
	}
	ergebnis, _, err := leseInhalte(r, quelle, bekannt, aus, false)
	return ergebnis, false, err
}

func leseInhalte(r *zip.Reader, quelle string, bekannt map[uint64]struct{}, aus Ausgabe, streamen bool) (map[string]uint64, bool, error) {
	ergebnis := map[string]uint64{}
	var stops []string
	stopNach := map[string]uint32{}
	intern := func(s string) uint32 {
		if i, ok := stopNach[s]; ok {
			return i
		}
		s = strings.Clone(s)
		i := uint32(len(stops))
		stops, stopNach[s] = append(stops, s), i
		return i
	}
	abschliessen := func(fahrt string, zeilen []haltzeile) error {
		slices.SortStableFunc(zeilen, func(a, b haltzeile) int {
			switch {
			case a.seq < b.seq:
				return -1
			case a.seq > b.seq:
				return 1
			}
			return 0
		})
		h, muster := inhaltHash(zeilen, stops)
		ergebnis[fahrt] = h
		if _, ok := bekannt[h]; ok {
			return nil
		}
		bekannt[h] = struct{}{}
		for _, z := range zeilen {
			if err := aus.Fuege("gtfs_fahrtinhalt", quelle, muster, h, z.seq, stops[z.stop], zeitOderNull(z.an), zeitOderNull(z.ab)); err != nil {
				return err
			}
		}
		return nil
	}

	var (
		aktuell   string
		zeilen    []haltzeile
		alle      = map[string][]haltzeile{}
		gruppiert = true
	)
	err := leseCSV(r, "stop_times.txt", func(f func(string) string) error {
		fahrt := f("trip_id")
		z := haltzeile{seq: uint32(zahl(f("stop_sequence"))), stop: intern(f("stop_id")), an: zeitRoh(f("arrival_time")), ab: zeitRoh(f("departure_time"))}
		if !streamen {
			if _, ok := alle[fahrt]; !ok {
				fahrt = strings.Clone(fahrt)
			}
			alle[fahrt] = append(alle[fahrt], z)
			return nil
		}
		if fahrt != aktuell {
			if len(zeilen) > 0 {
				if err := abschliessen(aktuell, zeilen); err != nil {
					return err
				}
			}
			if _, ok := ergebnis[fahrt]; ok {
				gruppiert = false
				return errInhaltUngruppiert
			}
			aktuell, zeilen = strings.Clone(fahrt), zeilen[:0]
		}
		zeilen = append(zeilen, z)
		return nil
	})
	if errors.Is(err, errInhaltUngruppiert) {
		return nil, false, nil
	}
	if err != nil {
		return nil, gruppiert, err
	}
	if streamen {
		if len(zeilen) > 0 {
			if err := abschliessen(aktuell, zeilen); err != nil {
				return nil, true, err
			}
		}
		return ergebnis, true, nil
	}
	for fahrt, z := range alle {
		if err := abschliessen(fahrt, z); err != nil {
			return nil, false, err
		}
	}
	return ergebnis, false, nil
}

// errInhaltUngruppiert bricht das Streamen ab, wenn stop_times.txt nicht nach Fahrt gruppiert ist.
var errInhaltUngruppiert = errors.New("stop_times.txt ist nicht nach Fahrt gruppiert")

// inhaltHash bildet den Hash eines Fahrtinhalts (FNV-1a, 64 Bit; 0 ist reserviert für „ohne Halte“)
// und den Hash seines Haltemusters (nur stop_sequence und stop_id). Das Muster sortiert die Tabelle:
// Fahrten desselben Linienwegs liegen nebeneinander und komprimieren gut.
func inhaltHash(zeilen []haltzeile, stops []string) (inhalt, muster uint64) {
	h, m := fnv.New64a(), fnv.New64a()
	var b [12]byte
	for _, z := range zeilen {
		binary.LittleEndian.PutUint32(b[0:], z.seq)
		binary.LittleEndian.PutUint32(b[4:], uint32(z.an))
		binary.LittleEndian.PutUint32(b[8:], uint32(z.ab))
		h.Write(b[:])
		m.Write(b[:4])
		for _, x := range []io.Writer{h, m} {
			x.Write([]byte(stops[z.stop]))
			x.Write([]byte{0})
		}
	}
	if inhalt = h.Sum64(); inhalt == 0 {
		inhalt = 1
	}
	return inhalt, m.Sum64()
}

func zeitRoh(s string) int32 {
	if t := uhrzeit(s); t != nil {
		return *t
	}
	return ohneZeitRoh
}

func zeitOderNull(t int32) *int32 {
	if t == ohneZeitRoh {
		return nil
	}
	return zeiger(t)
}
