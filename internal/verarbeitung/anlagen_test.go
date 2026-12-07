package verarbeitung

import (
	"strings"
	"testing"
	"time"
)

const siriStrom = "https://bahnhof.de/daten/siri-lite/fm.xml"

func TestSIRIFMStatus(t *testing.T) {
	p := NeuSIRIFM()
	roh := testdatei(t, "siri_fm.xml")
	a := verarbeite(t, p, antwort("openstation_siri", siriStrom, testZeit, roh))
	z := a.z["anlage_status"]
	if len(z) != 4 {
		t.Fatalf("%d Anlagen, erwartet 4", len(z))
	}
	if z[0][0] != "openstation_siri" || !strings.HasPrefix(z[0][1].(string), "diid:") || z[0][3] != uint8(1) || z[0][4] != "available" || z[0][5] != "available" {
		t.Fatalf("erste Anlage: %v", z[0])
	}
	if z[3][4] != "notAvailable" || z[3][5] != "under maintenance" {
		t.Fatalf("gestörte Anlage: %v", z[3])
	}
	if a := verarbeite(t, p, antwort("openstation_siri", siriStrom, testZeit.Add(time.Minute), roh)); len(a.z) != 0 {
		t.Fatalf("unverändert soll nichts schreiben: %v", a.z)
	}
	erste := z[0][1].(string)
	s := strings.Replace(string(roh), "<Status>available</Status>", "<Status>notAvailable</Status>", 1)
	i := strings.Index(s, z[1][1].(string))
	j := strings.LastIndex(s[:i], "<FacilityCondition>")
	k := strings.Index(s[i:], "</FacilityCondition>") + i + len("</FacilityCondition>")
	s = s[:j] + s[k:] // zweite Anlage fehlt
	a = verarbeite(t, p, antwort("openstation_siri", siriStrom, testZeit.Add(2*time.Minute), []byte(s)))
	ids := map[string][]any{}
	for _, z := range a.z["anlage_status"] {
		ids[z[1].(string)] = z
	}
	if len(ids) != 2 || ids[erste][4] != "notAvailable" || ids[z[1][1].(string)][3] != uint8(0) {
		t.Fatalf("Statuswechsel und Wegfall erwartet: %v", a.z)
	}
	if err := p.Verarbeite(antwort("openstation_siri", siriStrom, testZeit, []byte("<Siri><kaputt")), &sammler{}); err == nil {
		t.Fatal("unlesbares XML soll in die Quarantäne")
	}
}

func TestFaSta(t *testing.T) {
	p := NeuFaSta()
	roh := testdatei(t, "fasta.json")
	a := verarbeite(t, p, antwort("fasta", "https://apis.deutschebahn.com/db-api-marketplace/apis/fasta/v2/facilities", testZeit, roh))
	s, st := a.z["anlage_status"], a.z["anlage"]
	if len(s) != 1 || s[0][1] != "10354589" || s[0][4] != "INACTIVE" || s[0][5] != "under construction" {
		t.Fatalf("Status: %v", s)
	}
	if len(st) != 1 || st[0][4] != "ELEVATOR" || st[0][5] != "zu Gleis 2/3" || *st[0][6].(*float64) != 49.27456564 || *st[0][7].(*float64) != 7.110397291 || st[0][8] != "5942" || st[0][9] != "DB InfraGO" {
		t.Fatalf("Stammdaten: %v", st)
	}
	aktiv := strings.Replace(strings.Replace(string(roh), `"INACTIVE"`, `"ACTIVE"`, 1), `"under construction"`, `null`, 1)
	a = verarbeite(t, p, antwort("fasta", "https://apis.deutschebahn.com/db-api-marketplace/apis/fasta/v2/facilities", testZeit.Add(5*time.Minute), []byte(aktiv)))
	if len(a.z["anlage_status"]) != 1 || a.z["anlage_status"][0][4] != "ACTIVE" || a.z["anlage_status"][0][5] != "" || len(a.z["anlage"]) != 0 {
		t.Fatalf("nur Statuswechsel erwartet: %v", a.z)
	}
}
