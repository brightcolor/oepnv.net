package abfrage

import (
	"bytes"
	"encoding/json"
	"regexp"
	"strconv"
	"time"
)

// Prüfung eines Teilen-Links: Der Zustand im Pfad ist fremde Eingabe. Die Teilen-Seite gibt der Anwendung nur
// bekannte Felder in der erwarteten Form weiter (Ziel „/#…“); ungültige Filter und unbekannte Felder fallen weg.
// Die Anwendung prüft das Fragment noch einmal (web/gestalt/address.js), damit auch ein direkt gebauter Link nichts
// Fremdes ins HTML bringt.

// shareKey ist die Form von Sichten, Kennzahlen und Dimensionen.
var shareKey = regexp.MustCompile(`^[a-z][a-z0-9_]*$`)

// shareOperators sind die Vergleiche der Filter (siehe sql.go).
var shareOperators = map[string]bool{"ist": true, "ist_nicht": true}

// cleanShareState liefert den geprüften Zustand für die Anwendung und die Filter für die Abfrage.
func cleanShareState(raw map[string]json.RawMessage) (map[string]any, []Filter) {
	out := map[string]any{}
	var s, k, v, b string
	if json.Unmarshal(raw["s"], &s) == nil && shareKey.MatchString(s) {
		out["s"] = s
	}
	if json.Unmarshal(raw["k"], &k) == nil && shareKey.MatchString(k) {
		out["k"] = k
	}
	for name, ziel := range map[string]*string{"v": &v, "b": &b} {
		if json.Unmarshal(raw[name], ziel) == nil {
			if _, err := time.Parse(time.DateOnly, *ziel); err == nil {
				out[name] = *ziel
			}
		}
	}
	var tol int
	if json.Unmarshal(raw["t"], &tol) == nil && tol >= 0 {
		out["t"] = tol
	}
	var x any
	if json.Unmarshal(raw["x"], &x) == nil && (x == true || x == float64(1)) {
		out["x"] = 1
	}
	if m := bytes.TrimSpace(raw["m"]); len(m) > 0 && m[0] == '{' && json.Valid(m) {
		out["m"] = json.RawMessage(m) // Merkzettel der Sichten: nur als Objekt; die Sichten prüfen ihre Felder
	}
	appFilters, filters := cleanShareFilters(raw["f"])
	out["f"] = appFilters
	return out, filters
}

// cleanShareFilters behält gültige Filter: bekannter Operator, Dimension als Schlüssel, mindestens ein Wert, jeder
// Wert ein Text oder eine Zahl. Für die Anwendung bleibt die Form erhalten, für die Abfrage werden Zahlen zu Text.
func cleanShareFilters(raw json.RawMessage) ([]map[string]any, []Filter) {
	var list []json.RawMessage
	app, query := []map[string]any{}, []Filter{}
	if json.Unmarshal(raw, &list) != nil {
		return app, query
	}
	for _, item := range list {
		var f struct {
			Dimension string            `json:"dimension"`
			Operator  string            `json:"operator"`
			Werte     []json.RawMessage `json:"werte"`
		}
		if json.Unmarshal(item, &f) != nil || !shareKey.MatchString(f.Dimension) || !shareOperators[f.Operator] || len(f.Werte) == 0 {
			continue
		}
		values, texts, ok := []any{}, []string{}, true
		for _, w := range f.Werte {
			var text string
			var number float64
			switch {
			case json.Unmarshal(w, &text) == nil:
				values, texts = append(values, text), append(texts, text)
			case json.Unmarshal(w, &number) == nil:
				values, texts = append(values, number), append(texts, strconv.FormatFloat(number, 'f', -1, 64))
			default:
				ok = false
			}
		}
		if !ok {
			continue
		}
		app = append(app, map[string]any{"dimension": f.Dimension, "operator": f.Operator, "werte": values})
		query = append(query, Filter{Dimension: f.Dimension, Operator: f.Operator, Werte: texts})
	}
	return app, query
}
