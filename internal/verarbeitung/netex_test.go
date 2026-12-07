package verarbeitung

import (
	"slices"
	"strings"
	"testing"
	"time"
)

const netexStrom = "https://bahnhof.de/daten/netex"

func TestNeTExBahnhof(t *testing.T) {
	p := NeuNeTEx()
	roh := testdatei(t, "netex.xml")
	a := verarbeite(t, p, antwort("openstation_netex", netexStrom, testZeit, roh))
	z := a.z["netex_bahnhof"]
	if len(z) != 1 {
		t.Fatalf("%d Bahnhöfe, erwartet 1", len(z))
	}
	b := z[0]
	if b[1] != "dhid:de:06633:201485:EdB" || b[3] != uint8(1) || b[4] != "Altenhasungen" || *b[5].(*uint32) != 8000530 || b[6] != "FAHN" || b[7] != "102" || b[8] != "railStation" {
		t.Fatalf("Kennungen: %v", b[:9])
	}
	if b[9] != "Wolfhagen" || b[10] != "34466" || b[11] != "Hardtstraße" || b[12].(*float64) != nil {
		t.Fatalf("Adresse oder Lage: %v", b[9:13])
	}
	if !slices.Equal(b[14].([]string), []string{"Bahnsteig 1", "Gleis 1"}) {
		t.Fatalf("Steige: %v", b[14])
	}
	if a := verarbeite(t, p, antwort("openstation_netex", netexStrom, testZeit.Add(24*time.Hour), roh)); len(a.z) != 0 {
		t.Fatalf("unverändert soll nichts schreiben: %v", a.z)
	}
	mitLage := strings.Replace(string(roh), "<PublicUse>all</PublicUse>", "<Centroid><Location><Longitude>9.1</Longitude><Latitude>51.3</Latitude></Location></Centroid><PublicUse>all</PublicUse>", 1)
	z = verarbeite(t, p, antwort("openstation_netex", netexStrom, testZeit.Add(48*time.Hour), []byte(mitLage))).z["netex_bahnhof"]
	if len(z) != 1 || *z[0][12].(*float64) != 51.3 || *z[0][13].(*float64) != 9.1 {
		t.Fatalf("Lage aus Centroid: %v", z)
	}
	leer := `<PublicationDelivery xmlns="http://www.netex.org.uk/netex"><dataObjects><SiteFrame><stopPlaces/></SiteFrame></dataObjects></PublicationDelivery>`
	z = verarbeite(t, p, antwort("openstation_netex", netexStrom, testZeit.Add(72*time.Hour), []byte(leer))).z["netex_bahnhof"]
	if len(z) != 1 || z[0][3] != uint8(0) {
		t.Fatalf("Wegfall erwartet: %v", z)
	}
	if err := p.Verarbeite(antwort("openstation_netex", netexStrom, testZeit, []byte("<PublicationDelivery><StopPlace>")), &sammler{}); err == nil {
		t.Fatal("abgeschnittenes XML soll in die Quarantäne")
	}
}

// Bahnsteige: je Bahnsteig eine Zeile, Kanten als Gleise, Abschnitte (auch unter einer Kante) als Liste;
// Höhe in Metern oder Zentimetern.
func TestNeTExSteige(t *testing.T) {
	p := NeuNeTEx()
	z := verarbeite(t, p, antwort("openstation_netex", netexStrom, testZeit, testdatei(t, "netex_steige.xml"))).z["netex_steig"]
	if len(z) != 2 {
		t.Fatalf("%d Bahnsteige, erwartet 2: %v", len(z), z)
	}
	a := z[0]
	if a[1] != "dhid:de:02000:10950:EdB" || a[2] != "dhid:de:02000:10950:5" || a[4] != "Bahnsteig Gleis 5/6" || a[5] != "railIslandPlatform" {
		t.Fatalf("Kennungen: %v", a[:6])
	}
	if !slices.Equal(a[6].([]string), []string{"5", "6"}) || !slices.Equal(a[7].([]string), []string{"A"}) {
		t.Fatalf("Gleise %v, Abschnitte %v", a[6], a[7])
	}
	if *a[8].(*uint16) != 76 || *a[9].(*float32) != 442 || *a[10].(*float32) != 9 {
		t.Fatalf("Maße: %v %v %v", a[8], a[9], a[10])
	}
	if a[11] != "outdoors" || a[12] != "wellLit" || a[13] != "true" || a[14] != "true" || a[15] != "false" || a[18] != "unknown" || a[19] != uint8(1) {
		t.Fatalf("Ausstattung: %v", a[11:])
	}
	b := z[1]
	if *b[8].(*uint16) != 55 || b[9].(*float32) != nil || b[11] != "covered" || b[19] != uint8(0) || len(b[6].([]string)) != 0 {
		t.Fatalf("Bahnsteig 9: %v", b)
	}
	for s, w := range map[string]any{"0.38": uint16(38), "96": uint16(96), "": nil, "0": nil, "550": nil} {
		g := steigHoehe(s)
		if (w == nil) != (g == nil) || (g != nil && *g != w.(uint16)) {
			t.Errorf("steigHoehe(%q) = %v, erwartet %v", s, g, w)
		}
	}
}
