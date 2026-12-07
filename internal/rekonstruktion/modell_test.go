package rekonstruktion

import "testing"

func TestZugNummer(t *testing.T) {
	for ein, aus := range map[string]string{"005431": "5431", " 597 ": "597", "000": "000", "": "", "SJ1": "SJ1", "0A12": "0A12", "82000": "82000"} {
		if n := ZugNummer(ein); n != aus {
			t.Fatalf("%q: %q, erwartet %q", ein, n, aus)
		}
	}
}
