package gleise

import (
	"testing"

	"github.com/paulmach/osm"
)

// Der Filter liest das Merkmal aus Schluessel: highway für Straßen; leer bleibt es bei railway (gespeicherte Netze).
func TestFilterMerkmal(t *testing.T) {
	strasse := &osm.Way{Tags: osm.Tags{{Key: "highway", Value: "residential"}}}
	parkplatz := &osm.Way{Tags: osm.Tags{{Key: "highway", Value: "service"}, {Key: "service", Value: "parking_aisle"}}}
	gleis := &osm.Way{Tags: osm.Tags{{Key: "railway", Value: "rail"}}}
	s := Filter{Schluessel: "highway", Arten: []string{"residential", "service"}, OhneService: []string{"parking_aisle"}}
	if !s.passt(strasse) || s.passt(parkplatz) || s.passt(gleis) {
		t.Fatal("Straßenfilter wählt falsch")
	}
	g := Filter{Arten: []string{"rail"}}
	if !g.passt(gleis) || g.passt(strasse) {
		t.Fatal("ohne Schluessel gilt railway")
	}
}
