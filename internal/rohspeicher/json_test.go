package rohspeicher

import (
	"bytes"
	"strings"
	"testing"
)

const gbfsBeispiel = `{"last_updated":1,"ttl":60,"data":{"vehicles":[
 {"vehicle_id":"a","lat":50.1,"lon":8.7,"current_range_meters":1200},
 {"vehicle_id":"b \"mit [Klammer]\"","lat":50.2,"lon":8.8,"rental_uris":{"web":"https://x/{y}"}},
 {"vehicle_id":"c","lat":50.3,"lon":8.9,"tags":[1,2,[3]]}
]}}`

func TestJSONJeElement(t *testing.T) {
	a := pruefeLueckenlos(t, "json:vehicles", []byte(gbfsBeispiel))
	var elemente []string
	for _, teil := range a {
		if bytes.HasPrefix(teil, []byte("{\"vehicle_id\"")) {
			elemente = append(elemente, string(teil))
		}
	}
	if len(elemente) != 3 || !strings.HasSuffix(elemente[1], `"web":"https://x/{y}"}}`) || !strings.HasSuffix(elemente[2], `[1,2,[3]]}`) {
		t.Fatalf("Elemente falsch abgegrenzt: %q", elemente)
	}
	b := pruefeLueckenlos(t, "json:vehicles", []byte(strings.Replace(gbfsBeispiel, `"lat":50.3`, `"lat":50.4`, 1)))
	gleich := 0
	for i := range a {
		if i < len(b) && bytes.Equal(a[i], b[i]) {
			gleich++
		}
	}
	if len(a) != len(b) || gleich != len(a)-1 {
		t.Fatalf("nur das geänderte Fahrzeug soll abweichen: %d Teile, %d gleich", len(a), gleich)
	}
}

func TestJSONMehrereListenUndFalscheTreffer(t *testing.T) {
	x := []byte(`{"name":"stations","data":{"stations":[{"id":1},{"id":2}],"bikes":[ {"id":"x"} ],"leer":[]}}`)
	teile := pruefeLueckenlos(t, "json:stations,bikes,leer", x)
	n := 0
	for _, teil := range teile {
		if bytes.HasPrefix(teil, []byte(`{"id"`)) {
			n++
		}
	}
	if n != 3 {
		t.Fatalf("erwartet 3 Elemente als eigene Teile, bekam %d: %q", n, teile)
	}
}

func TestKaputtesJSONBleibtLueckenlos(t *testing.T) {
	for _, s := range []string{`{"vehicles":[{"a":1`, `{"vehicles":`, `{"vehicles":[`, `nicht json`, `{"vehicles":["x\"]}`} {
		pruefeLueckenlos(t, "json:vehicles", []byte(s))
	}
}
