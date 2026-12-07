package rekonstruktion

import (
	"context"
	"fmt"
	"maps"
	"slices"
	"strings"
	"time"
)

// sollQuelle liefert Sollfahrten einer GTFS-Quelle zu Liniennamen (ClickHouse oder eine Fälschung in Tests).
type sollQuelle interface {
	SollFahrten(ctx context.Context, quelle string, linien []string, behalte func(*FremdeFahrt) bool) ([]*FremdeFahrt, error)
	FremdeHalte(ctx context.Context, quelle string, ids []string, stichtag time.Time) ([]FremderHalt, error)
}

// sollSchluessel ordnet Fahrten nach Linienname und Minute der ersten Abfahrt.
type sollSchluessel struct {
	linie  string
	minute int32
}

func linienName(s string) string { return strings.ToLower(strings.ReplaceAll(s, " ", "")) }

// erstesAb liefert die erste Abfahrt einer fremden Fahrt (ohneZeit ohne Angabe).
func erstesAb(f *FremdeFahrt) int32 {
	if len(f.Halte) == 0 {
		return ohneZeit
	}
	if h := f.Halte[0]; h.Ab != ohneZeit {
		return h.Ab
	}
	return f.Halte[0].An
}

// ErsetzeSollzeiten übernimmt für Fahrten ohne Sollzeiten die Zeiten einer passenden Fahrt aus den Quellen
// auskunft.sollzeiten_ersatz: gleicher Linienname, erste Abfahrt höchstens auskunft.sollzeiten_toleranz
// entfernt, gleicher erster Halt. Mindestens auskunft.sollzeiten_anteil Prozent der Halte müssen sich in der
// Ersatzfahrt finden; Lücken dazwischen werden linear aufgefüllt. Liefert die Zahl ersetzter Fahrten.
//
// Fahrten mit gleichem Inhalt teilen ihre Positionen, auch über Linien hinweg (DELFI: Linie 4 und N4 der VBN). Jede
// Fahrt sucht ihren Ersatz deshalb zu den unveränderten Zeiten, und erst danach werden die Zeiten geschrieben (siehe
// schreibeSollzeiten). So hängt das Ergebnis weder von der Reihenfolge der Fahrten noch von der einer Map ab, und
// Positionen und Sollzeiten bleiben bei jedem Laden derselben Fahrplanversion gleich (Abdruck der Tagesdateien).
func ErsetzeSollzeiten(ctx context.Context, p *Fahrplan, q sollQuelle, quellen []string, r Zuordnungsregeln, toleranz int32, anteil int) (int, error) {
	gesucht := map[sollSchluessel][]int32{}
	linien := map[string]bool{}
	for f := range p.Fahrten {
		if !p.Fahrten[f].OhneSollzeiten {
			continue
		}
		a, _ := p.Positionen(int32(f))
		name := p.Linien[p.Fahrten[f].Linie].Name
		k := sollSchluessel{linienName(name), p.Ab[a] / 60}
		gesucht[k] = append(gesucht[k], int32(f))
		linien[name] = true
	}
	if len(gesucht) == 0 {
		return 0, nil
	}
	spanne := (toleranz + 59) / 60
	passt := func(ff *FremdeFahrt) bool {
		ab := erstesAb(ff)
		if ab == ohneZeit {
			return false
		}
		for d := -spanne; d <= spanne; d++ {
			if _, ok := gesucht[sollSchluessel{linienName(ff.Linie), ab/60 + d}]; ok {
				return true
			}
		}
		return false
	}
	gefunden := map[int32]sollErsatz{}
	for _, quelle := range quellen {
		ersatz, err := q.SollFahrten(ctx, quelle, slices.Sorted(maps.Keys(linien)), passt)
		if err != nil {
			return 0, err
		}
		// Halte der Ersatzfahrten auf Halte des Fahrplans abbilden
		ids := map[string]bool{}
		for _, ff := range ersatz {
			for _, h := range ff.Halte {
				ids[h.StopID] = true
			}
		}
		halt := map[string][]int32{}
		liste := slices.Sorted(maps.Keys(ids))
		for teil := range slices.Chunk(liste, max(r.Stapel, 1)) {
			hs, err := q.FremdeHalte(ctx, quelle, teil, time.Time{}) // Sollfahrten kommen aus der neuesten Fassung
			if err != nil {
				return 0, err
			}
			for _, h := range hs {
				halt[h.ID] = p.bildeHalt(h, r)
			}
		}
		// je gesuchter Fahrt die erste Ersatzfahrt mit gleichem erstem Halt und genug gefundenen Halten
		jeSchluessel := map[sollSchluessel][]*FremdeFahrt{}
		for _, ff := range ersatz {
			k := sollSchluessel{linienName(ff.Linie), erstesAb(ff) / 60}
			jeSchluessel[k] = append(jeSchluessel[k], ff)
		}
		for k, fahrten := range gesucht {
			for _, f := range fahrten {
				if _, ok := gefunden[f]; ok {
					continue // in einer früheren Quelle gefunden
				}
				a, _ := p.Positionen(f)
			suche:
				for d := -spanne; d <= spanne; d++ {
					for _, ff := range jeSchluessel[sollSchluessel{k.linie, k.minute + d}] {
						if abs64(int64(erstesAb(ff)-p.Ab[a])) > int64(toleranz) || !slices.Contains(halt[ff.Halte[0].StopID], p.HaltIdx[a]) {
							continue
						}
						if an, ab, ok, _ := sollzeitenAus(p, f, ff, halt, anteil); ok {
							gefunden[f] = sollErsatz{an, ab}
							break suche
						}
					}
				}
			}
		}
	}
	ersetzt, eigene := schreibeSollzeiten(p, gesucht, gefunden)
	p.eigenePositionen = eigene
	p.ohneSollzeiten -= ersetzt
	return ersetzt, nil
}

// sollErsatz sind die übernommenen Ankunfts- und Abfahrtszeiten einer Fahrt.
type sollErsatz struct{ an, ab []int32 }

// schreibeSollzeiten schreibt die gefundenen Zeiten in den Fahrplan und liefert die Zahl ersetzter Fahrten und
// derer, die dafür eigene Positionen bekamen. Bekommen alle Fahrten, die sich Positionen teilen, dieselben Zeiten,
// werden diese an Ort und Stelle ersetzt. Sonst bekommt jede Fahrt mit Ersatz Positionen am Ende der Listen
// (Fahrten mit gleichen Zeiten gemeinsam), und Fahrten ohne Ersatz behalten die alten. Die neuen Positionen
// entstehen in der Reihenfolge der alten und darin der kleinsten Fahrt, also bei jedem Laden gleich.
func schreibeSollzeiten(p *Fahrplan, gesucht map[sollSchluessel][]int32, gefunden map[int32]sollErsatz) (int, int) {
	// Fahrten mit gleichen Positionen haben gleiche Zeiten; sind sie flach, stehen sie alle in gesucht
	jePosition := map[int32][]int32{}
	for _, fahrten := range gesucht {
		for _, f := range fahrten {
			jePosition[p.Start[f]] = append(jePosition[p.Start[f]], f)
		}
	}
	type neueFolge struct {
		von     int32 // alte Positionen (Halte, stop_sequence)
		e       sollErsatz
		fahrten []int32
	}
	var neu []neueFolge
	extra := 0
	for _, a := range slices.Sorted(maps.Keys(jePosition)) {
		fahrten := jePosition[a]
		slices.Sort(fahrten)
		erste, ok := gefunden[fahrten[0]]
		gleich := ok
		for _, f := range fahrten[1:] {
			x, ok := gefunden[f]
			gleich = gleich && ok && slices.Equal(x.an, erste.an) && slices.Equal(x.ab, erste.ab)
		}
		if gleich {
			copy(p.An[a:], erste.an)
			copy(p.Ab[a:], erste.ab)
			continue
		}
		var hier []neueFolge
	fahrt:
		for _, f := range fahrten {
			x, ok := gefunden[f]
			if !ok {
				continue
			}
			for i := range hier {
				if slices.Equal(hier[i].e.an, x.an) && slices.Equal(hier[i].e.ab, x.ab) {
					hier[i].fahrten = append(hier[i].fahrten, f)
					continue fahrt
				}
			}
			hier = append(hier, neueFolge{a, x, []int32{f}})
			extra += len(x.an)
		}
		neu = append(neu, hier...)
	}
	eigene := 0
	if len(neu) > 0 {
		p.HaltIdx, p.Seq = slices.Grow(p.HaltIdx, extra), slices.Grow(p.Seq, extra)
		p.An, p.Ab = slices.Grow(p.An, extra), slices.Grow(p.Ab, extra)
		for _, n := range neu {
			a, l := n.von, int32(len(n.e.an))
			start := int32(len(p.HaltIdx))
			p.HaltIdx = append(p.HaltIdx, p.HaltIdx[a:a+l]...)
			p.Seq = append(p.Seq, p.Seq[a:a+l]...)
			p.An, p.Ab = append(p.An, n.e.an...), append(p.Ab, n.e.ab...)
			for _, f := range n.fahrten {
				p.Start[f], p.Ende[f] = start, start+l
			}
			eigene += len(n.fahrten)
		}
		// Grow rundet auf; ohne Reserve wie nach Straffe, ohne die Listen ein zweites Mal zu kopieren
		p.HaltIdx, p.Seq, p.An, p.Ab = slices.Clip(p.HaltIdx), slices.Clip(p.Seq), slices.Clip(p.An), slices.Clip(p.Ab)
	}
	for f := range gefunden {
		p.Fahrten[f].OhneSollzeiten = false
	}
	return len(gefunden), eigene
}

// uebertrage setzt die Zeiten der Fahrt f aus der Ersatzfahrt ff, Halt für Halt in Reihenfolge, und nennt bei
// einem Fehlschlag den Grund. Fahrten mit denselben Positionen bekommen dieselben Zeiten.
func uebertrage(p *Fahrplan, f int32, ff *FremdeFahrt, halt map[string][]int32, anteil int) (bool, string) {
	an, ab, ok, grund := sollzeitenAus(p, f, ff, halt, anteil)
	if !ok {
		return false, grund
	}
	a, e := p.Positionen(f)
	copy(p.An[a:e], an)
	copy(p.Ab[a:e], ab)
	p.Fahrten[f].OhneSollzeiten = false
	return true, ""
}

// sollzeitenAus berechnet die Zeiten der Fahrt f aus der Ersatzfahrt ff, ohne den Fahrplan zu ändern.
func sollzeitenAus(p *Fahrplan, f int32, ff *FremdeFahrt, halt map[string][]int32, anteil int) ([]int32, []int32, bool, string) {
	a, e := p.Positionen(f)
	n := int(e - a)
	an, ab, gesetzt := make([]int32, n), make([]int32, n), make([]bool, n)
	// Ausrichtung mit den meisten passenden Halten in Reihenfolge (längste gemeinsame Teilfolge); so
	// verrutscht eine Ringlinie, die Halte zweimal anfährt, nicht auf das zweite Vorkommen
	m := len(ff.Halte)
	passt := func(k, j int) bool {
		x := ff.Halte[j]
		return (x.An != ohneZeit || x.Ab != ohneZeit) && slices.Contains(halt[x.StopID], p.HaltIdx[a+int32(k)])
	}
	l := make([][]int32, n+1)
	for k := range l {
		l[k] = make([]int32, m+1)
	}
	for k := n - 1; k >= 0; k-- {
		for j := m - 1; j >= 0; j-- {
			switch {
			case passt(k, j):
				l[k][j] = l[k+1][j+1] + 1
			case l[k+1][j] >= l[k][j+1]:
				l[k][j] = l[k+1][j]
			default:
				l[k][j] = l[k][j+1]
			}
		}
	}
	gefunden := 0
	for k, j := 0, 0; k < n && j < m; {
		switch {
		case passt(k, j) && l[k][j] == l[k+1][j+1]+1:
			x := ff.Halte[j]
			an[k], ab[k] = x.An, x.Ab
			if an[k] == ohneZeit {
				an[k] = ab[k]
			}
			if ab[k] == ohneZeit {
				ab[k] = an[k]
			}
			gesetzt[k], gefunden = true, gefunden+1
			k, j = k+1, j+1
		case l[k+1][j] >= l[k][j+1]:
			k++
		default:
			j++
		}
	}
	if !gesetzt[0] || !gesetzt[n-1] || gefunden*100 < anteil*n {
		return nil, nil, false, fmt.Sprintf("erster Halt gefunden %v, letzter %v, %d von %d Halten", gesetzt[0], gesetzt[n-1], gefunden, n)
	}
	// Lücken linear nach Position auffüllen, Zeiten müssen fortschreiten
	for k := 0; k < n; {
		if gesetzt[k] {
			k++
			continue
		}
		vor, nach := k-1, k
		for !gesetzt[nach] {
			nach++
		}
		for i := k; i < nach; i++ {
			t := ab[vor] + (an[nach]-ab[vor])*int32(i-vor)/int32(nach-vor)
			an[i], ab[i] = t, t
		}
		k = nach
	}
	for k := 1; k < n; k++ {
		if an[k] < ab[k-1] || ab[k] < an[k] {
			return nil, nil, false, fmt.Sprintf("Zeiten laufen rückwärts an Position %d: %d nach %d", k, an[k], ab[k-1])
		}
	}
	return an, ab, true, ""
}
