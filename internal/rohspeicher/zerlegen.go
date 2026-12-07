// Package rohspeicher speichert jede Antwort einer Quelle verlustfrei, abgeglichen und komprimiert.
package rohspeicher

import (
	"archive/zip"
	"bytes"
	"sort"
	"strings"

	"google.golang.org/protobuf/encoding/protowire"
)

// Zerlege teilt b an formatabhängigen Stellen in lückenlos aneinandergrenzende Teilstücke.
// Hintereinandergehängt ergeben sie exakt b. Lässt sich das Format nicht lesen, bleibt b ein Teil.
// art: keiner, protobuf, zip, xml:<Element>[,<Element>…], json:<Liste>[,<Liste>…] oder iris-xml (gleichbedeutend mit xml:s).
func Zerlege(art string, b []byte) [][]byte {
	if len(b) == 0 {
		return nil
	}
	var schnitte []int
	switch art {
	case "protobuf":
		schnitte = schnitteProtobuf(b)
	case "iris-xml":
		schnitte = schnitteXML(b, []string{"s"})
	case "zip":
		schnitte = schnitteZip(b)
	default:
		if namen, ok := strings.CutPrefix(art, "xml:"); ok {
			schnitte = schnitteXML(b, strings.Split(namen, ","))
		}
		if namen, ok := strings.CutPrefix(art, "json:"); ok {
			schnitte = schnitteJSON(b, strings.Split(namen, ","))
		}
	}
	return teile(b, schnitte)
}

func teile(b []byte, schnitte []int) [][]byte {
	sort.Ints(schnitte)
	var t [][]byte
	start := 0
	for _, s := range schnitte {
		if s <= start || s >= len(b) {
			continue
		}
		t = append(t, b[start:s])
		start = s
	}
	return append(t, b[start:])
}

// schnitteProtobuf schneidet nach jedem Feld der obersten Ebene (bei GTFS-RT: Kopf und je FeedEntity).
func schnitteProtobuf(b []byte) []int {
	var s []int
	for pos := 0; pos < len(b); {
		_, _, n := protowire.ConsumeField(b[pos:])
		if n < 0 {
			return nil
		}
		pos += n
		s = append(s, pos)
	}
	return s
}

// schnitteXML schneidet vor jedem Anfang und hinter jedem Ende der genannten Elemente.
// So wird jedes Element ein eigenes Teil; ähnliche Namen (StopPlaceRef zu StopPlace) zählen nicht.
func schnitteXML(b []byte, namen []string) []int {
	var s []int
	for _, name := range namen {
		anfang := []byte("<" + name)
		for i := 0; ; {
			j := bytes.Index(b[i:], anfang)
			if j < 0 {
				break
			}
			pos := i + j
			if nach := pos + len(anfang); nach < len(b) && strings.IndexByte(" \t\r\n>/", b[nach]) >= 0 {
				s = append(s, pos)
			}
			i = pos + len(anfang)
		}
		ende := []byte("</" + name + ">")
		for i := 0; ; {
			j := bytes.Index(b[i:], ende)
			if j < 0 {
				break
			}
			i += j + len(ende)
			s = append(s, i)
		}
	}
	return s
}

// schnitteZip schneidet hinter den komprimierten Daten jeder Datei im Archiv.
func schnitteZip(b []byte) []int {
	r, err := zip.NewReader(bytes.NewReader(b), int64(len(b)))
	if err != nil {
		return nil
	}
	var s []int
	for _, f := range r.File {
		off, err := f.DataOffset()
		if err != nil {
			return nil
		}
		s = append(s, int(off+int64(f.CompressedSize64)))
	}
	return s
}
