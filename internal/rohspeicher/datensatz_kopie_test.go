package rohspeicher

import (
	"bytes"
	"testing"
	"time"
)

func TestKopierteTeileHaengenNichtAmPuffer(t *testing.T) {
	var b bytes.Buffer
	d := Datensatz{Zeit: time.Date(2026, 10, 6, 0, 0, 0, 0, time.UTC), Strom: "s", Art: ArtAntwort, Inhalt: []byte("abcdef")}
	if _, _, _, err := kodiereNach(&b, d, [][]byte{[]byte("abc"), []byte("def")}, nil); err != nil {
		t.Fatal(err)
	}
	for _, kopiere := range []bool{false, true} {
		puffer := bytes.Clone(b.Bytes())
		_, teile, _, err := dekodiereMitVerweisen(puffer, func(string) [][]byte { return nil }, kopiere)
		if err != nil || len(teile) != 2 {
			t.Fatalf("Teile: %v %v", teile, err)
		}
		for i := range puffer {
			puffer[i] = 'x'
		}
		if unveraendert := string(teile[0])+string(teile[1]) == "abcdef"; unveraendert != kopiere {
			t.Errorf("kopiere=%v: Teile %q", kopiere, teile)
		}
	}
}
