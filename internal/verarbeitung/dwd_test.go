package verarbeitung

import (
	"strings"
	"testing"
	"time"
)

const dwdStrom = "https://opendata.dwd.de/weather/alerts/cap/COMMUNEUNION_DWD_STAT/Z_CAP_C_EDZW_LATEST_PVW_STATUS_PREMIUMDWD_COMMUNEUNION_DE.zip"

func TestDWDWarnungen(t *testing.T) {
	p := NeuDWD()
	roh := testdatei(t, "dwd_cap.zip")
	a := verarbeite(t, p, antwort("dwd_warnungen", dwdStrom, testZeit, roh))
	z := a.z["dwd_warnung"]
	if len(z) != 39 {
		t.Fatalf("%d Warnungen, erwartet 39", len(z))
	}
	updates := 0
	for _, w := range z {
		if w[5] == "Update" {
			updates++
			if len(w[6].([]string)) == 0 || strings.Contains(w[6].([]string)[0], ",") {
				t.Fatalf("Update ohne lesbaren Bezug: %v", w[6])
			}
		}
		if !strings.HasPrefix(w[1].(string), "2.49.0.0.276.0.DWD.PVW.1791166260000.be6a34a1") {
			continue
		}
		if !w[3].(time.Time).Equal(time.Date(2026, 10, 5, 2, 11, 0, 0, time.UTC)) || w[4] != "Actual" || w[5] != "Alert" || w[7] != "STARKREGEN" {
			t.Fatalf("Kopf: %v", w[:8])
		}
		if *w[8].(*uint16) != 61 || strings.Join(w[9].([]string), ",") != "RAIN" || w[10] != "Moderate" || w[11] != "Immediate" || w[12] != "Likely" {
			t.Fatalf("Einstufung: %v", w[8:13])
		}
		if !w[14].(*time.Time).Equal(time.Date(2026, 10, 5, 2, 15, 0, 0, time.UTC)) || !w[15].(*time.Time).Equal(time.Date(2026, 10, 5, 5, 0, 0, 0, time.UTC)) {
			t.Fatalf("Beginn oder Ende: %v %v", w[14], w[15])
		}
		if w[16] != "Amtliche WARNUNG vor STARKREGEN" || !strings.Contains(w[18].(string), "Handlungsempfehlungen") {
			t.Fatalf("Texte: %v", w[16:19])
		}
		if len(w[19].([]string)) == 0 || len(w[20].([]uint64)) != 15 || w[21].(map[string]string)["precipitation"] == "" {
			t.Fatalf("Gebiete, Warnzellen oder Parameter: %v %v %v", w[19], w[20], w[21])
		}
	}
	if updates != 23 {
		t.Fatalf("%d Updates, erwartet 23", updates)
	}
	if a := verarbeite(t, p, antwort("dwd_warnungen", strings.Replace(dwdStrom, "LATEST", "20261005", 1), testZeit.Add(5*time.Minute), roh)); len(a.z) != 0 {
		t.Fatalf("bekannte Warnungen sollen nicht erneut erscheinen: %d", len(a.z["dwd_warnung"]))
	}
	if err := p.Verarbeite(antwort("dwd_warnungen", dwdStrom, testZeit, []byte("kein zip")), &sammler{}); err == nil {
		t.Fatal("unlesbare Datei soll in die Quarantäne")
	}
}
