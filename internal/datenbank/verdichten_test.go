package datenbank

import (
	"strings"
	"testing"
)

// teile zerlegt einen SELECT-Teil an den Kommas außerhalb von Klammern und Anführungszeichen.
func teile(s string) []string {
	var r []string
	tiefe, start, text := 0, 0, false
	for i, c := range s {
		switch {
		case c == '\'':
			text = !text
		case text:
		case c == '(' || c == '[':
			tiefe++
		case c == ')' || c == ']':
			tiefe--
		case c == ',' && tiefe == 0:
			r = append(r, strings.TrimSpace(s[start:i]))
			start = i + 1
		}
	}
	return append(r, strings.TrimSpace(s[start:]))
}

// Jede verdichtete Tabelle bekommt für jede Spalte genau einen Wert, in der Reihenfolge der Spaltenliste: sonst
// landen Zählwerte in falschen Spalten, ohne dass die Datenbank etwas bemerkt (alle sind Zahlen).
func TestVerdichtungenPassenZuDenSpalten(t *testing.T) {
	gesehen := map[string]bool{}
	for _, v := range Verdichtungen {
		gesehen[v.Tabelle] = true
		werte := teile(v.Schluessel)
		if v.Vorwerte != "" {
			werte = append(werte, teile(v.Vorwerte)...)
		}
		werte = append(werte, teile(zaehlwerte)...)
		if len(werte) != len(Spalten[v.Tabelle]) {
			t.Errorf("%s: %d Werte für %d Spalten: %v", v.Tabelle, len(werte), len(Spalten[v.Tabelle]), werte)
		}
	}
	if !gesehen["ankunft_tag"] {
		t.Fatal("ankunft_tag fehlt in Verdichtungen")
	}
	// ankunft_tag: Tag, Fahrten, ausgefallene Fahrten, dann die gemeinsamen Zählwerte
	for _, v := range Verdichtungen {
		if v.Tabelle != "ankunft_tag" {
			continue
		}
		s := Spalten[v.Tabelle]
		if s[0] != "tag" || s[1] != "fahrten" || s[2] != "fahrten_ausgefallen" || s[len(s)-1] != "verteilung" {
			t.Fatalf("Spalten: %v", s)
		}
		if !strings.Contains(v.Vorwerte, "uniqExact(fahrt)") || !strings.Contains(v.Vorwerte, "uniqExactIf(fahrt") {
			t.Fatalf("Vorwerte: %s", v.Vorwerte)
		}
	}
}
