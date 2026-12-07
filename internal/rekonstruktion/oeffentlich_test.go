package rekonstruktion

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestOeffentlicherHandler(t *testing.T) {
	a := testAuskunft(t)
	a.e.OeffentlichCSP = "default-src 'self'"
	srv := httptest.NewServer(a.OeffentlicherHandler())
	defer srv.Close()
	client := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	hole := func(pfad string) *http.Response {
		r, err := client.Get(srv.URL + pfad)
		if err != nil {
			t.Fatal(err)
		}
		r.Body.Close()
		return r
	}
	for _, pfad := range []string{"/reise?von=a&nach=b&ab=2026-10-06%2008:00", "/metrics", "/health", "/irgendwas"} {
		if r := hole(pfad); r.StatusCode != 404 {
			t.Fatalf("%s öffentlich: %d, erwartet 404", pfad, r.StatusCode)
		}
	}
	if r := hole("/"); r.StatusCode != 200 {
		t.Fatalf("Startseite: %d", r.StatusCode)
	}
	// frühere Seiten leiten in die Anwendung weiter, ebenfalls mit Sicherheitsköpfen
	for pfad, status := range map[string]int{"/karte": 302, "/editor": 302, "/erkunden": 302, "/karte/konfig": 200, "/karte/lage?zeit=2026-10-06%2008:15": 200} {
		r := hole(pfad)
		if r.StatusCode != status || r.Header.Get("Content-Security-Policy") != "default-src 'self'" || r.Header.Get("X-Content-Type-Options") != "nosniff" {
			t.Fatalf("%s: %d %v", pfad, r.StatusCode, r.Header)
		}
	}
	// Fehlermeldung verständlich
	r, _ := client.Get(srv.URL + "/reise")
	var f map[string]any
	json.NewDecoder(r.Body).Decode(&f)
	r.Body.Close()
	if !strings.Contains(f["fehler"].(string), "/karte") {
		t.Fatalf("404-Meldung soll den Weg zur Karte nennen: %v", f)
	}
}

type zeitraumQuelle struct {
	*testQuelle
	erster time.Time
	abrufe int
}

func (q *zeitraumQuelle) Aufzeichnungsbeginn(context.Context, []string) (time.Time, error) {
	q.abrufe++
	return q.erster, nil
}

func TestAufzeichnungsbeginn(t *testing.T) {
	a := testAuskunft(t)
	heute := a.jetzt().In(a.zone)
	// ohne Zeitraumquelle: Tage im Speicher
	a.e.TageImSpeicher = 5
	if d := a.aufzeichnungsbeginn(context.Background()); d.Format("2006-01-02 15:04") != heute.AddDate(0, 0, -4).Format("2006-01-02")+" 00:00" {
		t.Fatalf("Ersatz bei 5 Tagen im Speicher: %v", d)
	}
	zq := &zeitraumQuelle{testQuelle: a.q.(*testQuelle), erster: time.Date(2026, 10, 6, 0, 9, 3, 0, time.UTC)}
	a.q = zq
	if d := a.aufzeichnungsbeginn(context.Background()); d.Format(time.RFC3339) != "2026-10-06T02:09:03+02:00" {
		t.Fatalf("erster Tag aus der Aufzeichnung: %v", d)
	}
	a.aufzeichnungsbeginn(context.Background())
	if zq.abrufe != 1 {
		t.Fatalf("Zwischenspeicher für auskunft.nachladen erwartet: %d Abrufe", zq.abrufe)
	}
}

func TestZusatzRouten(t *testing.T) {
	a := testAuskunft(t)
	a.MitRouten(func(m *http.ServeMux) {
		m.HandleFunc("GET /editor/verzeichnis", func(w http.ResponseWriter, _ *http.Request) { w.Write([]byte("ok")) })
	})
	for _, h := range []http.Handler{a.Handler(), a.OeffentlicherHandler()} {
		srv := httptest.NewServer(h)
		r, _ := srv.Client().Get(srv.URL + "/editor/verzeichnis")
		r.Body.Close()
		srv.Close()
		if r.StatusCode != 200 {
			t.Fatalf("Zusatzroute: %d", r.StatusCode)
		}
	}
}
