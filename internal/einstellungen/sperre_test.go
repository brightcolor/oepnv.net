package einstellungen

import (
	"testing"
	"time"
)

// Länder-Sperre: Vorgaben, eigene Werte und verständliche Fehler.
func TestLaenderSperre(t *testing.T) {
	a := Vorgaben().Auskunft
	if len(a.SperrLaender) != 0 || a.SperrAuffrischen.D() != 24*time.Hour || a.SperrWiederholen.D() != 15*time.Minute || a.SperrMaxMB != 8 || a.SperrIPKopf != "X-Real-Ip" || a.SperrText == "" {
		t.Fatalf("Vorgaben: %+v", a)
	}
	e, err := Lade(schreibeDatei(t, "[auskunft]\nsperr_laender = [\"cn\", \"ru\"]\nsperr_auffrischen = \"6h\"\nsperr_wiederholen = \"2m\"\nsperr_zeitlimit = \"10s\"\nsperr_max_mb = 20\nsperr_ordner = \"/tage/sperren\"\nsperr_ausnahmen = [\"10.0.0.0/8\", \"203.0.113.7\", \"2001:db8::/32\"]\nsperr_ip_kopf = \"\"\nsperr_text = \"Gesperrt: {land}\"\nsperr_quelle_v4 = \"https://example.org/{land}4.txt\"\nsperr_quelle_v6 = \"https://example.org/{land}6.txt\"\n"), nil)
	if err != nil {
		t.Fatalf("eigene Werte: %v", err)
	}
	g := e.Auskunft
	if len(g.SperrLaender) != 2 || g.SperrAuffrischen.D() != 6*time.Hour || g.SperrWiederholen.D() != 2*time.Minute || g.SperrZeitlimit.D() != 10*time.Second || g.SperrMaxMB != 20 ||
		g.SperrOrdner != "/tage/sperren" || len(g.SperrAusnahmen) != 3 || g.SperrIPKopf != "" || g.SperrText != "Gesperrt: {land}" {
		t.Fatalf("eigene Werte gelesen: %+v", g)
	}
	_, err = Lade(schreibeDatei(t, "[auskunft]\nsperr_laender = [\"CN\", \"china\"]\nsperr_auffrischen = \"1m\"\nsperr_wiederholen = \"1s\"\nsperr_zeitlimit = \"0s\"\nsperr_max_mb = 0\nsperr_ausnahmen = [\"kein Netz\"]\nsperr_ip_kopf = \"X Real\"\nsperr_text = \"\"\nsperr_quelle_v4 = \"https://example.org/liste.txt\"\nsperr_quelle_v6 = \"ftp://example.org/{land}\"\n"), nil)
	erwarteFehler(t, err, "auskunft.sperr_laender enthält \"CN\"", "auskunft.sperr_laender enthält \"china\"", "auskunft.sperr_auffrischen", "auskunft.sperr_wiederholen", "auskunft.sperr_zeitlimit",
		"auskunft.sperr_max_mb", "auskunft.sperr_ausnahmen enthält \"kein Netz\"", "auskunft.sperr_ip_kopf", "auskunft.sperr_text", "auskunft.sperr_quelle_v4", "auskunft.sperr_quelle_v6")
}
