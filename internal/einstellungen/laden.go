package einstellungen

import (
	"fmt"
	"os"
	"reflect"
	"sort"
	"strconv"
	"strings"

	"github.com/pelletier/go-toml/v2"
)

// UmgebungsPraefix leitet Umgebungsvariablen ein, die Einstellungen überschreiben.
// FS__QUELLEN__IRIS__INTERVALL=2s setzt quellen.iris.intervall.
const UmgebungsPraefix = "FS__"

var (
	dauerTyp  = reflect.TypeOf(Dauer(0))
	quelleTyp = reflect.TypeOf(Quelle{})
)

// Lade beginnt mit den Vorgaben, wendet die Konfigurationsdatei (falls pfad gesetzt) und danach
// die FS__-Umgebungsvariablen an und prüft das Ergebnis.
func Lade(pfad string, umgebung []string) (Einstellungen, error) {
	e := Vorgaben()
	ziel := reflect.ValueOf(&e).Elem()
	if pfad != "" {
		b, err := os.ReadFile(pfad)
		if err != nil {
			return e, fmt.Errorf("Konfigurationsdatei %s lässt sich nicht lesen: %w. Pfad prüfen (-konfig oder FAHRTENSCHREIBER_KONFIG).", pfad, err)
		}
		var baum map[string]any
		if err := toml.Unmarshal(b, &baum); err != nil {
			return e, fmt.Errorf("Konfigurationsdatei %s ist kein gültiges TOML: %w", pfad, err)
		}
		err = durchlaufe(nil, baum, func(p []string, w any) error {
			return setze(ziel, p, w, strings.Join(p, "."))
		})
		if err != nil {
			return e, err
		}
	}
	for _, kv := range umgebung {
		name, wert, ok := strings.Cut(kv, "=")
		if !ok || !strings.HasPrefix(name, UmgebungsPraefix) {
			continue
		}
		p := strings.Split(strings.ToLower(strings.TrimPrefix(name, UmgebungsPraefix)), "__")
		if err := setze(ziel, p, wert, "Umgebungsvariable "+name); err != nil {
			return e, err
		}
	}
	return e, e.Pruefe()
}

func durchlaufe(praefix []string, m map[string]any, f func([]string, any) error) error {
	schluessel := make([]string, 0, len(m))
	for k := range m {
		schluessel = append(schluessel, k)
	}
	sort.Strings(schluessel)
	for _, k := range schluessel {
		p := append(append([]string{}, praefix...), k)
		if unter, ok := m[k].(map[string]any); ok {
			if err := durchlaufe(p, unter, f); err != nil {
				return err
			}
			continue
		}
		if err := f(p, m[k]); err != nil {
			return err
		}
	}
	return nil
}

func unbekannt(name string) error {
	return fmt.Errorf("%s ist eine unbekannte Einstellung. Schreibweise prüfen; alle Einstellungen stehen in deploy/fahrtenschreiber.beispiel.toml.", name)
}

func setze(ziel reflect.Value, pfad []string, wert any, name string) error {
	if len(pfad) == 0 {
		return setzeBlatt(ziel, wert, name)
	}
	switch ziel.Kind() {
	case reflect.Struct:
		f, ok := feldNachTag(ziel, pfad[0])
		if !ok {
			return unbekannt(name)
		}
		return setze(f, pfad[1:], wert, name)
	case reflect.Map:
		if ziel.IsNil() {
			ziel.Set(reflect.MakeMap(ziel.Type()))
		}
		k := reflect.ValueOf(pfad[0])
		v := reflect.New(ziel.Type().Elem()).Elem()
		if alt := ziel.MapIndex(k); alt.IsValid() {
			v.Set(alt)
		} else if ziel.Type().Elem() == quelleTyp {
			v.Set(reflect.ValueOf(NeueQuelleVorlage()))
		}
		if err := setze(v, pfad[1:], wert, name); err != nil {
			return err
		}
		ziel.SetMapIndex(k, v)
		return nil
	}
	return unbekannt(name)
}

func feldNachTag(v reflect.Value, name string) (reflect.Value, bool) {
	t := v.Type()
	for i := 0; i < t.NumField(); i++ {
		tag, _, _ := strings.Cut(t.Field(i).Tag.Get("toml"), ",")
		if tag == name {
			return v.Field(i), true
		}
	}
	return reflect.Value{}, false
}

// setzeZahlen liest eine Liste ganzer Zahlen, aus TOML oder als Text "2, 5, 10" (Umgebungsvariable).
func setzeZahlen(f reflect.Value, wert any, name string) error {
	fehler := fmt.Errorf("%s: erwartet eine Liste ganzer Zahlen, etwa [2, 5, 10].", name)
	var liste []int
	switch w := wert.(type) {
	case []any:
		for _, x := range w {
			n, ok := x.(int64)
			if !ok {
				return fehler
			}
			liste = append(liste, int(n))
		}
	case string:
		for _, s := range strings.Split(w, ",") {
			if s = strings.TrimSpace(s); s != "" {
				n, err := strconv.Atoi(s)
				if err != nil {
					return fehler
				}
				liste = append(liste, n)
			}
		}
	default:
		return fehler
	}
	f.Set(reflect.ValueOf(liste))
	return nil
}

func setzeBlatt(f reflect.Value, wert any, name string) error {
	if f.Type() == dauerTyp {
		s, ok := wert.(string)
		if !ok {
			return fmt.Errorf("%s: erwartet eine Zeitspanne als Text in Anführungszeichen, etwa \"10s\" oder \"5m\".", name)
		}
		var d Dauer
		if err := d.UnmarshalText([]byte(s)); err != nil {
			return fmt.Errorf("%s: %w", name, err)
		}
		f.Set(reflect.ValueOf(d))
		return nil
	}
	switch f.Kind() {
	case reflect.String:
		s, ok := wert.(string)
		if !ok {
			return fmt.Errorf("%s: erwartet Text in Anführungszeichen.", name)
		}
		f.SetString(s)
	case reflect.Bool:
		switch w := wert.(type) {
		case bool:
			f.SetBool(w)
		case string:
			b, err := strconv.ParseBool(strings.TrimSpace(w))
			if err != nil {
				return fmt.Errorf("%s: erwartet true oder false.", name)
			}
			f.SetBool(b)
		default:
			return fmt.Errorf("%s: erwartet true oder false.", name)
		}
	case reflect.Int, reflect.Int64:
		switch w := wert.(type) {
		case int64:
			f.SetInt(w)
		case string:
			n, err := strconv.ParseInt(strings.TrimSpace(w), 10, 64)
			if err != nil {
				return fmt.Errorf("%s: erwartet eine ganze Zahl.", name)
			}
			f.SetInt(n)
		default:
			return fmt.Errorf("%s: erwartet eine ganze Zahl.", name)
		}
	case reflect.Float64:
		switch w := wert.(type) {
		case float64:
			f.SetFloat(w)
		case int64:
			f.SetFloat(float64(w))
		case string:
			x, err := strconv.ParseFloat(strings.ReplaceAll(strings.TrimSpace(w), ",", "."), 64)
			if err != nil {
				return fmt.Errorf("%s: erwartet eine Zahl, etwa 2 oder 2.5.", name)
			}
			f.SetFloat(x)
		default:
			return fmt.Errorf("%s: erwartet eine Zahl, etwa 2 oder 2.5.", name)
		}
	case reflect.Slice:
		if f.Type().Elem().Kind() == reflect.Int {
			return setzeZahlen(f, wert, name)
		}
		var liste []string
		switch w := wert.(type) {
		case []any:
			for _, x := range w {
				s, ok := x.(string)
				if !ok {
					return fmt.Errorf("%s: erwartet eine Liste aus Texten.", name)
				}
				liste = append(liste, s)
			}
		case string:
			for _, s := range strings.Split(w, ",") {
				if s = strings.TrimSpace(s); s != "" {
					liste = append(liste, s)
				}
			}
		default:
			return fmt.Errorf("%s: erwartet eine Liste aus Texten.", name)
		}
		f.Set(reflect.ValueOf(liste))
	default:
		return fmt.Errorf("%s ist ein Abschnitt und braucht Unterschlüssel.", name)
	}
	return nil
}
