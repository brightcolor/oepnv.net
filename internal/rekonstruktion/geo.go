package rekonstruktion

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// Ort ist Start oder Ziel einer Reise.
type Ort struct {
	Eingabe  string  `json:"eingabe"`
	Name     string  `json:"name"`
	Lat      float64 `json:"lat"`
	Lon      float64 `json:"lon"`
	Halt     int32   `json:"-"`        // Halt aus halt:<stop_id>, sonst -1
	Herkunft string  `json:"herkunft"` // halt, koordinate oder photon
}

// Geo löst Orte auf: halt:<stop_id>, Koordinate lat,lon oder Adresse über Photon.
type Geo struct {
	URL         string
	Parameter   string
	Nutzeragent string
	Client      *http.Client
}

func NeueGeo(photonURL, parameter, nutzeragent string, zeitlimit time.Duration) *Geo {
	return &Geo{URL: photonURL, Parameter: parameter, Nutzeragent: nutzeragent, Client: &http.Client{Timeout: zeitlimit}}
}

var koordinate = regexp.MustCompile(`^\s*(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$`)

var adressMerkmal = regexp.MustCompile(`[0-9,]`)

// Finde löst einen Ort auf. Namen ohne Ziffern und Komma sucht zuerst unter den Haltestellen
// (suche), Adressen über Photon. Fehler nennen die Ursache und was zu tun ist.
func (g *Geo) Finde(ctx context.Context, text string, p *Fahrplan, suche func(string) (int32, bool)) (Ort, error) {
	text = strings.TrimSpace(text)
	o := Ort{Eingabe: text, Halt: -1}
	if text == "" {
		return o, fmt.Errorf("Ort fehlt. Adresse, Koordinate (lat,lon) oder halt:<stop_id> angeben.")
	}
	if id, ok := strings.CutPrefix(text, "halt:"); ok {
		h, gefunden := p.HaltNach[id]
		if !gefunden {
			return o, fmt.Errorf("Halt %q ist im Fahrplan %s unbekannt. stop_id aus gtfs_haltestelle verwenden.", id, p.Version)
		}
		o.Halt, o.Name, o.Lat, o.Lon, o.Herkunft = h, p.Halte[h].Name, p.Halte[h].Lat, p.Halte[h].Lon, "halt"
		return o, nil
	}
	if m := koordinate.FindStringSubmatch(text); m != nil {
		lat, _ := strconv.ParseFloat(m[1], 64)
		lon, _ := strconv.ParseFloat(m[2], 64)
		if lat < -90 || lat > 90 || lon < -180 || lon > 180 {
			return o, fmt.Errorf("Koordinate %q liegt außerhalb der Erde. Form: Breite,Länge, etwa 51.3184,9.4891.", text)
		}
		o.Name, o.Lat, o.Lon, o.Herkunft = text, lat, lon, "koordinate"
		return o, nil
	}
	if suche != nil && !adressMerkmal.MatchString(text) {
		if h, ok := suche(text); ok {
			o.Halt, o.Name, o.Lat, o.Lon, o.Herkunft = h, p.Halte[h].Name, p.Halte[h].Lat, p.Halte[h].Lon, "haltestelle"
			return o, nil
		}
	}
	return g.photon(ctx, o)
}

type photonAntwort struct {
	Features []struct {
		Geometry struct {
			Coordinates []float64 `json:"coordinates"`
		} `json:"geometry"`
		Properties map[string]any `json:"properties"`
	} `json:"features"`
}

func (g *Geo) photon(ctx context.Context, o Ort) (Ort, error) {
	q, _ := url.ParseQuery(g.Parameter)
	q.Set("q", o.Eingabe)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, g.URL+"?"+q.Encode(), nil)
	if err != nil {
		return o, fmt.Errorf("Anfrage an die Geokodierung lässt sich nicht bauen: %w. auskunft.photon_url prüfen.", err)
	}
	req.Header.Set("User-Agent", g.Nutzeragent)
	resp, err := g.Client.Do(req)
	if err != nil {
		return o, fmt.Errorf("Die Geokodierung (%s) ist nicht erreichbar: %v. Später erneut versuchen oder den Ort als Koordinate lat,lon angeben.", g.URL, err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return o, fmt.Errorf("Die Geokodierung antwortet mit Status %d. Später erneut versuchen oder den Ort als Koordinate lat,lon angeben.", resp.StatusCode)
	}
	var a photonAntwort
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&a); err != nil {
		return o, fmt.Errorf("Die Antwort der Geokodierung ist nicht lesbar: %v. Später erneut versuchen oder den Ort als Koordinate angeben.", err)
	}
	if len(a.Features) == 0 || len(a.Features[0].Geometry.Coordinates) < 2 {
		return o, fmt.Errorf("Ort %q nicht gefunden. Schreibweise prüfen, genauer angeben (Straße, Ort) oder eine Koordinate lat,lon verwenden.", o.Eingabe)
	}
	f := a.Features[0]
	o.Lon, o.Lat, o.Herkunft = f.Geometry.Coordinates[0], f.Geometry.Coordinates[1], "photon"
	o.Name = photonName(f.Properties)
	return o, nil
}

// photonName setzt einen lesbaren Namen zusammen: Name, Straße Hausnummer, PLZ Ort.
func photonName(p map[string]any) string {
	s := func(k string) string { v, _ := p[k].(string); return v }
	var teile []string
	if n := s("name"); n != "" {
		teile = append(teile, n)
	}
	if st := strings.TrimSpace(s("street") + " " + s("housenumber")); st != "" {
		teile = append(teile, st)
	}
	if ort := strings.TrimSpace(s("postcode") + " " + s("city")); ort != "" {
		teile = append(teile, ort)
	}
	return strings.Join(teile, ", ")
}
