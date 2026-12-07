package rohspeicher

import (
	"archive/zip"
	"bytes"
	"crypto/rand"
	"fmt"
	"testing"
	"time"

	"google.golang.org/protobuf/encoding/protowire"
)

func protobufFeld(nr protowire.Number, inhalt []byte) []byte {
	b := protowire.AppendTag(nil, nr, protowire.BytesType)
	return protowire.AppendBytes(b, inhalt)
}

func zufall(t *testing.T, n int) []byte {
	t.Helper()
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		t.Fatal(err)
	}
	return b
}

func baueZip(t *testing.T, dateien [][2]string) []byte {
	t.Helper()
	var buf bytes.Buffer
	w := zip.NewWriter(&buf)
	for _, d := range dateien {
		f, err := w.CreateHeader(&zip.FileHeader{Name: d[0], Method: zip.Deflate, Modified: time.Date(2026, 10, 5, 0, 0, 0, 0, time.UTC)})
		if err != nil {
			t.Fatal(err)
		}
		if _, err := f.Write([]byte(d[1])); err != nil {
			t.Fatal(err)
		}
	}
	if err := w.Close(); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func pruefeLueckenlos(t *testing.T, art string, b []byte) [][]byte {
	t.Helper()
	teile := Zerlege(art, b)
	if !bytes.Equal(bytes.Join(teile, nil), b) {
		t.Fatalf("%s: Teile ergeben zusammengesetzt nicht die Eingabe", art)
	}
	return teile
}

func TestKeinerLiefertEinTeil(t *testing.T) {
	if n := len(pruefeLueckenlos(t, "keiner", zufall(t, 1000))); n != 1 {
		t.Fatalf("%d Teile, erwartet 1", n)
	}
	if Zerlege("keiner", nil) != nil {
		t.Fatal("leere Eingabe soll nil liefern")
	}
}

func TestProtobufJeOberstesFeld(t *testing.T) {
	var b []byte
	b = append(b, protobufFeld(1, []byte("kopf"))...)
	b = append(b, protobufFeld(2, zufall(t, 300))...)
	b = append(b, protobufFeld(2, zufall(t, 300))...)
	if n := len(pruefeLueckenlos(t, "protobuf", b)); n != 3 {
		t.Fatalf("%d Teile, erwartet 3", n)
	}
}

func TestUngueltigesProtobufBleibtGanz(t *testing.T) {
	b := append(protobufFeld(1, []byte("kopf")), 0xff, 0xff, 0xff)
	if n := len(pruefeLueckenlos(t, "protobuf", b)); n != 1 {
		t.Fatalf("%d Teile, erwartet 1", n)
	}
}

func TestIRISJeHalt(t *testing.T) {
	x := []byte(`<?xml version='1.0' encoding='UTF-8'?><timetable station="Hamburg Hbf"><s id="a-1"><ar ct="2610051230"/></s><s id="b-2"><dp ct="2610051240"/></s></timetable>`)
	teile := pruefeLueckenlos(t, "iris-xml", x)
	if len(teile) != 4 {
		t.Fatalf("%d Teile, erwartet 4 (Anfang, zwei Halte, Ende)", len(teile))
	}
	if string(teile[1]) != `<s id="a-1"><ar ct="2610051230"/></s>` {
		t.Fatalf("zweites Teil = %q", teile[1])
	}
}

func TestZipJeDatei(t *testing.T) {
	a := baueZip(t, [][2]string{{"stops.txt", "stop_id\n1\n"}, {"trips.txt", "trip_id\nx\n"}, {"routes.txt", "route_id\nr\n"}})
	b := baueZip(t, [][2]string{{"stops.txt", "stop_id\n1\n"}, {"trips.txt", "trip_id\ny\n"}, {"routes.txt", "route_id\nr\n"}})
	ta := pruefeLueckenlos(t, "zip", a)
	tb := pruefeLueckenlos(t, "zip", b)
	if len(ta) < 3 {
		t.Fatalf("%d Teile, erwartet mindestens 3", len(ta))
	}
	if !bytes.Equal(ta[0], tb[0]) {
		t.Fatal("unveränderte erste Datei soll ein gleiches Teil ergeben")
	}
}

func TestKaputtesZipBleibtGanz(t *testing.T) {
	if n := len(pruefeLueckenlos(t, "zip", []byte("kein zip"))); n != 1 {
		t.Fatalf("%d Teile, erwartet 1", n)
	}
}

const siriBeispiel = `<?xml version="1.0" encoding="UTF-8"?>
<Siri><ServiceDelivery><FacilityMonitoringDelivery>
<FacilityCondition><FacilityRef>diid:1</FacilityRef><FacilityStatus><Status>available</Status></FacilityStatus></FacilityCondition>
<FacilityCondition><FacilityRef>diid:2</FacilityRef><FacilityStatus><Status>%s</Status></FacilityStatus></FacilityCondition>
<FacilityCondition><FacilityRef>diid:3</FacilityRef><FacilityStatus><Status>available</Status></FacilityStatus></FacilityCondition>
</FacilityMonitoringDelivery></ServiceDelivery></Siri>`

func TestXMLJeElement(t *testing.T) {
	a := pruefeLueckenlos(t, "xml:FacilityCondition", []byte(fmt.Sprintf(siriBeispiel, "available")))
	b := pruefeLueckenlos(t, "xml:FacilityCondition", []byte(fmt.Sprintf(siriBeispiel, "notAvailable")))
	gleich := 0
	for i := range a {
		if i < len(b) && bytes.Equal(a[i], b[i]) {
			gleich++
		}
	}
	if len(a) < 5 || len(a) != len(b) || gleich != len(a)-1 {
		t.Fatalf("erwartet: nur das Teil der geänderten Anlage weicht ab; %d Teile, %d gleich", len(a), gleich)
	}
	for _, teil := range a {
		if bytes.HasPrefix(teil, []byte("<FacilityCondition>")) && !bytes.HasSuffix(teil, []byte("</FacilityCondition>")) {
			t.Fatalf("Element nicht sauber abgegrenzt: %q", teil)
		}
	}
}

func TestXMLMehrereElementeUndAehnlicheNamen(t *testing.T) {
	x := []byte(`<r><StopPlaceRef ref="x"/><StopPlace id="1"><Quay id="q"/></StopPlace><Quay id="2">a</Quay><StopPlace id="3"/></r>`)
	teile := pruefeLueckenlos(t, "xml:StopPlace,Quay", x)
	want := []string{`<r><StopPlaceRef ref="x"/>`, `<StopPlace id="1">`, `<Quay id="q"/></StopPlace>`, `<Quay id="2">a</Quay>`, `<StopPlace id="3"/></r>`}
	if len(teile) != len(want) {
		t.Fatalf("%d Teile %q, erwartet %q", len(teile), teile, want)
	}
	for i := range want {
		if string(teile[i]) != want[i] {
			t.Fatalf("Teil %d = %q, erwartet %q", i, teile[i], want[i])
		}
	}
}
