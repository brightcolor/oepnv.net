package verarbeitung

import (
	"strings"
	"testing"
	"time"
)

const autobahnAPI = "https://verkehr.autobahn.de/o/autobahn/"

func TestAutobahnBaustellen(t *testing.T) {
	p := NeuAutobahn()
	roh := testdatei(t, "autobahn_roadworks.json")
	strom := autobahnAPI + "A7/services/roadworks"
	a := verarbeite(t, p, antwort("autobahn", strom, testZeit, roh))
	z := a.z["autobahn_ereignis"]
	if len(z) != 3 {
		t.Fatalf("%d Ereignisse, erwartet 3", len(z))
	}
	e := z[0]
	if e[1] != "roadworks" || e[2] != "A7" || e[3] == "" || e[5] != uint8(1) || e[6] == "" || !strings.HasPrefix(e[7].(string), "A7") {
		t.Fatalf("Schlüssel und Titel: %v", e[:8])
	}
	if strings.HasPrefix(e[8].(string), " ") || !strings.Contains(e[9].(string), "\n") || e[10].(*float64) == nil || e[11].(*float64) == nil {
		t.Fatalf("Untertitel, Beschreibung oder Lage: %v", e[8:12])
	}
	if b := e[14].(*time.Time); b == nil || !b.Equal(time.Date(2026, 8, 24, 5, 0, 0, 0, time.UTC)) {
		t.Fatalf("Beginn: %v", e[14])
	}
	if z[2][14].(*time.Time) != nil || !strings.HasPrefix(e[15].(string), "{") {
		t.Fatalf("ohne startTimestamp kein Beginn, Rohdaten als JSON: %v", z[2][14])
	}

	if a := verarbeite(t, p, antwort("autobahn", strom, testZeit.Add(15*time.Minute), roh)); len(a.z) != 0 {
		t.Fatalf("unverändert soll nichts schreiben: %v", a.z)
	}
	weg := z[0][3].(string)
	ohne := strings.Replace(string(roh), `"identifier":"`+weg+`"`, `"identifier":"neu"`, 1)
	a = verarbeite(t, p, antwort("autobahn", strom, testZeit.Add(30*time.Minute), []byte(ohne)))
	ids := map[string][]any{}
	for _, z := range a.z["autobahn_ereignis"] {
		ids[z[3].(string)] = z
	}
	if len(ids) != 2 || ids[weg][5] != uint8(0) || ids["neu"][5] != uint8(1) {
		t.Fatalf("Wegfall und neues Ereignis erwartet: %v", a.z)
	}
}

func TestAutobahnPunktUndDatum(t *testing.T) {
	a := verarbeite(t, NeuAutobahn(), antwort("autobahn", autobahnAPI+"A7/services/parking_lorry", testZeit, testdatei(t, "autobahn_parking_lorry.json")))
	z := a.z["autobahn_ereignis"]
	if len(z) != 2 || z[0][1] != "parking_lorry" || z[0][10].(*float64) == nil || *z[0][10].(*float64) < 40 || *z[0][11].(*float64) > 20 {
		t.Fatalf("GeoJSON-Punkt (lon, lat) falsch gelesen: %v", z)
	}
	laden := `{"electric_charging_station":[{"identifier":"x","title":"A1 | Rastplatz","subtitle":"","description":["Ladesäule"],"display_type":"ELECTRIC_CHARGING_STATION","isBlocked":"true","future":false,"coordinate":{"lat":"54.6","long":"9.4"},"startTimestamp":"30.03.2026"}]}`
	z = verarbeite(t, NeuAutobahn(), antwort("autobahn", autobahnAPI+"A1/services/electric_charging_station", testZeit, []byte(laden))).z["autobahn_ereignis"]
	if len(z) != 1 || z[0][12] != uint8(1) || *z[0][10].(*float64) != 54.6 || !z[0][14].(*time.Time).Equal(time.Date(2026, 3, 29, 22, 0, 0, 0, time.UTC)) {
		t.Fatalf("Ladesäule: %v", z)
	}
}

func TestAutobahnUebersichtAlsDokument(t *testing.T) {
	p := NeuAutobahn()
	a := verarbeite(t, p, antwort("autobahn", "index:"+autobahnAPI, testZeit, []byte(`{"roads":["A1","A2"]}`)))
	if len(a.z["dokument"]) != 1 {
		t.Fatalf("Liste der Autobahnen als Dokument: %v", a.z)
	}
	if err := p.Verarbeite(antwort("autobahn", autobahnAPI+"A1/services/warning", testZeit, []byte(`{"warning":"kaputt"}`)), &sammler{}); err == nil {
		t.Fatal("Antwort ohne Liste soll in die Quarantäne")
	}
}
