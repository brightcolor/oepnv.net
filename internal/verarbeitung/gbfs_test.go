package verarbeitung

import (
	"strings"
	"testing"
	"time"
)

const cabSystem = "https://api.mobidata-bw.de/sharing/gbfs/v3/callabike"

func TestGBFSFahrzeugeV3(t *testing.T) {
	p := NeuGBFS()
	roh := testdatei(t, "gbfs3_vehicle_status.json")
	a := verarbeite(t, p, antwort("callabike", cabSystem+"/vehicle_status", testZeit, roh))
	z := a.z["gbfs_fahrzeug"]
	if len(z) != 3 {
		t.Fatalf("%d Fahrzeuge, erwartet 3", len(z))
	}
	f := z[0]
	if f[0] != "callabike" || f[1] != cabSystem || !strings.HasPrefix(f[2].(string), "CAB:Vehicle:") || f[5] != uint8(1) {
		t.Fatalf("Schlüssel: %v", f)
	}
	if fz := f[4].(*time.Time); fz == nil || !fz.Equal(time.Date(2026, 10, 6, 10, 16, 10, 0, time.UTC)) {
		t.Fatalf("Feed-Zeit: %v", f[4])
	}
	if f[6].(*float64) == nil || f[10] == "" || f[13] == "" {
		t.Fatalf("Lage, Typ oder Station fehlt: %v", f)
	}

	// gleicher Inhalt, neuer Zeitstempel: nichts
	gleich := strings.Replace(string(roh), "2026-10-06T10:16:10", "2026-10-06T10:20:10", 1)
	if a := verarbeite(t, p, antwort("callabike", cabSystem+"/vehicle_status", testZeit.Add(4*time.Minute), []byte(gleich))); len(a.z) != 0 {
		t.Fatalf("unverändert soll nichts schreiben: %v", a.z)
	}

	// erstes Fahrzeug fährt weg (fehlt), zweites wird reserviert, ein neues taucht auf
	erstes := z[0][2].(string)
	geaendert := strings.Replace(gleich, `"vehicle_id":"`+erstes+`"`, `"vehicle_id":"weg"`, 1)
	zweites := z[1][2].(string)
	i := strings.Index(geaendert, zweites)
	geaendert = geaendert[:i] + strings.Replace(geaendert[i:], `"is_reserved":false`, `"is_reserved":true`, 1)
	a = verarbeite(t, p, antwort("callabike", cabSystem+"/vehicle_status", testZeit.Add(8*time.Minute), []byte(geaendert)))
	ids := map[string][]any{}
	for _, z := range a.z["gbfs_fahrzeug"] {
		ids[z[2].(string)] = z
	}
	if len(ids) != 3 || ids[erstes][5] != uint8(0) || ids[zweites][8] != uint8(1) || ids["weg"][5] != uint8(1) {
		t.Fatalf("Wegfall, Reservierung und neues Fahrzeug erwartet: %v", a.z["gbfs_fahrzeug"])
	}
	if ids[erstes][6].(*float64) != nil {
		t.Fatal("Wegfall ohne Lage")
	}
}

func TestGBFSFahrzeugeV2(t *testing.T) {
	roh := `{"last_updated":1791240000,"ttl":60,"version":"2.3","data":{"bikes":[
	  {"bike_id":"b1","lat":"52.5","lon":13.4,"is_reserved":0,"is_disabled":1,"vehicle_type_id":"ebike","current_range_meters":12000,"last_reported":1791239990},
	  {"bike_id":"b2","lat":52.6,"lon":13.5,"is_reserved":false,"is_disabled":false,"station_id":"s9"}]}}`
	a := verarbeite(t, NeuGBFS(), antwort("gbfs_de", "https://gbfs.nextbike.net/maps/gbfs/v2/nextbike_bn/de/free_bike_status.json", testZeit, []byte(roh)))
	z := a.z["gbfs_fahrzeug"]
	if len(z) != 2 || z[0][1] != "https://gbfs.nextbike.net/maps/gbfs/v2/nextbike_bn/de" || z[0][2] != "b1" {
		t.Fatalf("v2-Fahrzeuge: %v", z)
	}
	if *z[0][6].(*float64) != 52.5 || z[0][9] != uint8(1) || *z[0][11].(*float32) != 12000 || z[0][14].(*time.Time).Unix() != 1791239990 {
		t.Fatalf("v2-Werte: %v", z[0])
	}
	if z[0][4].(*time.Time).Unix() != 1791240000 || z[1][13] != "s9" || z[1][14].(*time.Time) != nil {
		t.Fatalf("Feed-Zeit oder Station: %v", z[1])
	}
}

func TestGBFSStationen(t *testing.T) {
	p := NeuGBFS()
	roh := testdatei(t, "gbfs3_station_status.json")
	a := verarbeite(t, p, antwort("callabike", cabSystem+"/station_status", testZeit, roh))
	z := a.z["gbfs_station_status"]
	if len(z) != 3 || z[0][5] != uint8(1) || *z[0][6].(*uint32) != 2 || *z[0][7].(*uint32) != 38 || z[0][8] != uint8(1) || !strings.Contains(z[0][11].(string), "count") {
		t.Fatalf("Stationsstatus: %v", z)
	}
	nur := strings.ReplaceAll(string(roh), `"last_reported":"2026-10-06T10:16:10.000+00:00"`, `"last_reported":"2026-10-06T10:20:10.000+00:00"`)
	if a := verarbeite(t, p, antwort("callabike", cabSystem+"/station_status", testZeit.Add(4*time.Minute), []byte(nur))); len(a.z) != 0 {
		t.Fatalf("nur last_reported geändert soll nichts schreiben: %v", a.z)
	}

	a = verarbeite(t, p, antwort("callabike_stammdaten", cabSystem+"/station_information", testZeit, testdatei(t, "gbfs3_station_information.json")))
	s := a.z["gbfs_station"]
	if len(s) != 3 || s[0][5] != "Jelbi S+U Jungfernheide / Max-Dohrn-Straße" || s[0][6].(*float64) == nil || !strings.HasPrefix(s[0][9].(string), "{") {
		t.Fatalf("Stationsstammdaten: %v", s)
	}
	v2 := `{"last_updated":1,"data":{"stations":[{"station_id":"s1","name":"Markt","lat":1,"lon":2,"capacity":12}]}}`
	s = verarbeite(t, p, antwort("gbfs_de", "https://x/gbfs/station_information.json", testZeit, []byte(v2))).z["gbfs_station"]
	if len(s) != 1 || s[0][5] != "Markt" || *s[0][8].(*uint32) != 12 {
		t.Fatalf("v2-Stammdaten: %v", s)
	}
}

func TestGBFSUebrigeFeedsAlsDokument(t *testing.T) {
	p := NeuGBFS()
	info := `{"last_updated":"2026-10-06T06:00:00Z","data":{"system_id":"cab","name":"Call a Bike"}}`
	a := verarbeite(t, p, antwort("callabike_stammdaten", cabSystem+"/system_information", testZeit, []byte(info)))
	if len(a.z["dokument"]) != 1 {
		t.Fatalf("system_information als Dokument: %v", a.z)
	}
	info2 := strings.Replace(info, "06:00:00", "07:00:00", 1)
	if a := verarbeite(t, p, antwort("callabike_stammdaten", cabSystem+"/system_information", testZeit.Add(time.Hour), []byte(info2))); len(a.z) != 0 {
		t.Fatalf("nur last_updated geändert: %v", a.z)
	}
	if a := verarbeite(t, p, antwort("gbfs_de", "gbfs:https://x/gbfs.json", testZeit, []byte(`{"data":{}}`))); len(a.z["dokument"]) != 1 {
		t.Fatalf("Discovery als Dokument: %v", a.z)
	}
	if a := verarbeite(t, p, antwort("gbfs_de", "index:https://raw.githubusercontent.com/MobilityData/gbfs/master/systems.csv", testZeit, []byte("Country Code,Name\n"))); len(a.z["dokument"]) != 1 {
		t.Fatalf("Katalog als Dokument: %v", a.z)
	}
	if err := p.Verarbeite(antwort("callabike", cabSystem+"/vehicle_status", testZeit, []byte("<html>")), &sammler{}); err == nil {
		t.Fatal("unlesbares JSON soll in die Quarantäne")
	}
}
