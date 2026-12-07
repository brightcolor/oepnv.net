// Package kalender kennt Feiertage und Schulferien je Bundesland (OpenHolidays API) und ordnet Tage einer Tagesart zu.
package kalender

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"
)

// LandVonAGS bildet die ersten zwei Stellen des Gemeindeschlüssels auf ISO 3166-2 ab (Länderschlüssel des AGS).
var LandVonAGS = map[string]string{
	"01": "DE-SH", "02": "DE-HH", "03": "DE-NI", "04": "DE-HB", "05": "DE-NW", "06": "DE-HE", "07": "DE-RP", "08": "DE-BW",
	"09": "DE-BY", "10": "DE-SL", "11": "DE-BE", "12": "DE-BB", "13": "DE-MV", "14": "DE-SN", "15": "DE-ST", "16": "DE-TH",
}

// Tagesarten in der Reihenfolge der Stufen.
const (
	WerktagSchule = "Werktag, Schulzeit"
	WerktagFerien = "Werktag, Schulferien"
	Samstag       = "Samstag"
	Sonntag       = "Sonntag"
	Feiertag      = "Feiertag"
	OhneLand      = "ohne Kalender (Ausland)"
)

// Stufen nennt alle Tagesarten.
var Stufen = []string{WerktagSchule, WerktagFerien, Samstag, Sonntag, Feiertag, OhneLand}

// eintrag ist ein Feiertag oder ein Ferienabschnitt.
type eintrag struct {
	von, bis time.Time // Tage, beide eingeschlossen
	name     string
	landweit bool
	laender  []string // ISO 3166-2, nur ganze Länder
}

// Kalender lädt Jahre bei Bedarf und behält sie.
type Kalender struct {
	feiertageURL, ferienURL, nutzeragent string
	zeitlimit                            time.Duration
	pause                                time.Duration // so lange nach einem Fehler keinen neuen Abruf

	mu        sync.Mutex
	jahre     map[int][2][]eintrag // Jahr → Feiertage, Ferien
	fehlerBis map[int]time.Time
	hole      func(ctx context.Context, url string) ([]eintrag, error)
}

// Neu legt einen Kalender an. Die Adressen enthalten {von} und {bis} (JJJJ-MM-TT).
func Neu(feiertageURL, ferienURL, nutzeragent string, zeitlimit, pause time.Duration) *Kalender {
	k := &Kalender{feiertageURL: feiertageURL, ferienURL: ferienURL, nutzeragent: nutzeragent, zeitlimit: zeitlimit, pause: pause,
		jahre: map[int][2][]eintrag{}, fehlerBis: map[int]time.Time{}}
	k.hole = k.holeHTTP
	return k
}

// Tag nennt die Tagesart, den Namen des Feiertags und den der Ferien für ein Land (ISO 3166-2, leer: Ausland)
// an einem Tag. Ist das Jahr nicht ladbar, liefert Tag einen Fehler; die Angaben bleiben dann leer.
func (k *Kalender) Tag(ctx context.Context, land string, tag time.Time) (art, feiertag, ferien string, err error) {
	if land == "" {
		return OhneLand, "", "", nil
	}
	j, err := k.jahr(ctx, tag.Year())
	if err != nil {
		return "", "", "", err
	}
	tag = time.Date(tag.Year(), tag.Month(), tag.Day(), 0, 0, 0, 0, time.UTC)
	finde := func(l []eintrag) string {
		for _, e := range l {
			if !tag.Before(e.von) && !tag.After(e.bis) && (e.landweit || contains(e.laender, land)) {
				return e.name
			}
		}
		return ""
	}
	feiertag, ferien = finde(j[0]), finde(j[1])
	switch {
	case feiertag != "":
		art = Feiertag
	case tag.Weekday() == time.Sunday:
		art = Sonntag
	case tag.Weekday() == time.Saturday:
		art = Samstag
	case ferien != "":
		art = WerktagFerien
	default:
		art = WerktagSchule
	}
	return art, feiertag, ferien, nil
}

func contains(l []string, s string) bool {
	for _, x := range l {
		if x == s {
			return true
		}
	}
	return false
}

// jahr liefert Feiertage und Ferien eines Jahres; nach einem Fehler erst nach der Pause ein neuer Abruf.
func (k *Kalender) jahr(ctx context.Context, jahr int) ([2][]eintrag, error) {
	k.mu.Lock()
	defer k.mu.Unlock()
	if j, ok := k.jahre[jahr]; ok {
		return j, nil
	}
	if bis, ok := k.fehlerBis[jahr]; ok && time.Now().Before(bis) {
		return [2][]eintrag{}, fmt.Errorf("Kalender %d: der letzte Abruf schlug fehl; neuer Versuch nach editor.kalender_pause", jahr)
	}
	von, bis := fmt.Sprintf("%d-01-01", jahr), fmt.Sprintf("%d-12-31", jahr)
	var j [2][]eintrag
	for i, url := range []string{k.feiertageURL, k.ferienURL} {
		if url == "" {
			continue
		}
		l, err := k.hole(ctx, strings.NewReplacer("{von}", von, "{bis}", bis).Replace(url))
		if err != nil {
			k.fehlerBis[jahr] = time.Now().Add(k.pause)
			return j, fmt.Errorf("Kalender %d: %w", jahr, err)
		}
		j[i] = l
	}
	k.jahre[jahr] = j
	return j, nil
}

func (k *Kalender) holeHTTP(ctx context.Context, url string) ([]eintrag, error) {
	ctx, stop := context.WithTimeout(ctx, k.zeitlimit)
	defer stop()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, fmt.Errorf("Die Adresse %q des Kalenders ist ungültig: %w", url, err)
	}
	req.Header.Set("Accept", "application/json")
	if k.nutzeragent != "" {
		req.Header.Set("User-Agent", k.nutzeragent)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("%s nicht erreichbar: %w", url, err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("%s antwortet mit Status %d", url, resp.StatusCode)
	}
	return lies(resp.Body)
}

// lies liest eine Antwort der OpenHolidays API (PublicHolidays oder SchoolHolidays). Abschnitte, die nur
// einen Teil eines Landes betreffen (etwa DE-BY-AU), zählen nicht.
func lies(r io.Reader) ([]eintrag, error) {
	var roh []struct {
		StartDate  string `json:"startDate"`
		EndDate    string `json:"endDate"`
		Nationwide bool   `json:"nationwide"`
		Name       []struct {
			Language string `json:"language"`
			Text     string `json:"text"`
		} `json:"name"`
		Subdivisions []struct {
			Code string `json:"code"`
		} `json:"subdivisions"`
	}
	if err := json.NewDecoder(r).Decode(&roh); err != nil {
		return nil, fmt.Errorf("Die Antwort des Kalenders ist kein lesbares JSON: %w", err)
	}
	var aus []eintrag
	for _, x := range roh {
		von, e1 := time.Parse("2006-01-02", x.StartDate)
		bis, e2 := time.Parse("2006-01-02", x.EndDate)
		if e1 != nil || e2 != nil {
			return nil, fmt.Errorf("Der Kalender nennt ein ungültiges Datum: %q bis %q", x.StartDate, x.EndDate)
		}
		e := eintrag{von: von, bis: bis, landweit: x.Nationwide}
		for _, n := range x.Name {
			if e.name == "" || n.Language == "DE" {
				e.name = n.Text
			}
		}
		for _, s := range x.Subdivisions {
			if strings.Count(s.Code, "-") == 1 {
				e.laender = append(e.laender, s.Code)
			}
		}
		if e.landweit || len(e.laender) > 0 {
			aus = append(aus, e)
		}
	}
	return aus, nil
}
