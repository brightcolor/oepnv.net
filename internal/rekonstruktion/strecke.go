package rekonstruktion

import (
	"container/heap"
	"slices"
	"sync"
)

// Streckennetz kennt je Fahrplan die Abschnitte zwischen zwei aufeinanderfolgenden Halten der Bahn
// (Verkehrsklassen aus auskunft.karte_strecke_klassen). Ein langer Abschnitt ohne Halt dazwischen
// (ICE Hamburg – Berlin-Spandau) folgt auf der Karte den Bahnhöfen, die andere Züge auf dem Weg bedienen.
type Streckennetz struct {
	p        *Fahrplan
	nachbarn map[int32][]streckenKante // Station → Nachbarn
	ab       float64                   // Meter: kürzere Abschnitte bleiben gerade
	umweg    float64                   // Faktor: der Weg darf so viel länger sein als die Luftlinie

	mu   sync.Mutex
	wege map[[2]int32][]int32 // (von, nach) mit von < nach → Stationen dazwischen (nil: kein Weg, gerade)
}

type streckenKante struct {
	nach  int32
	meter float64
}

// NeuesStreckennetz sammelt die Abschnitte der Fahrten in den Verkehrsklassen klassen.
func NeuesStreckennetz(p *Fahrplan, klassen []string, abMeter float64, umwegProzent int) *Streckennetz {
	n := &Streckennetz{p: p, nachbarn: map[int32][]streckenKante{}, ab: abMeter, umweg: float64(umwegProzent) / 100, wege: map[[2]int32][]int32{}}
	gesehen := map[[2]int32]bool{}
	linieOk := make([]bool, len(p.Linien))
	for i, l := range p.Linien {
		linieOk[i] = slices.Contains(klassen, Verkehrsklasse(l.Typ))
	}
	for f := range p.Fahrten {
		if !linieOk[p.Fahrten[f].Linie] {
			continue
		}
		a, e := p.Positionen(int32(f))
		for k := a + 1; k < e; k++ {
			x, y := ort(p, p.HaltIdx[k-1]), ort(p, p.HaltIdx[k])
			if x == y {
				continue
			}
			s := [2]int32{min(x, y), max(x, y)}
			if gesehen[s] {
				continue
			}
			gesehen[s] = true
			m := n.meter(x, y)
			n.nachbarn[x] = append(n.nachbarn[x], streckenKante{y, m})
			n.nachbarn[y] = append(n.nachbarn[y], streckenKante{x, m})
		}
	}
	return n
}

func (n *Streckennetz) meter(x, y int32) float64 {
	a, b := n.p.Halte[x], n.p.Halte[y]
	return entfernung(a.Lat, a.Lon, b.Lat, b.Lon)
}

// Weg liefert die Stationen zwischen von und nach (ohne beide), in Richtung von → nach. Ohne passenden
// Weg oder für kurze Abschnitte nil: Der Abschnitt bleibt eine gerade Linie.
func (n *Streckennetz) Weg(von, nach int32) []int32 {
	if n == nil || von == nach {
		return nil
	}
	s := [2]int32{min(von, nach), max(von, nach)}
	n.mu.Lock()
	w, ok := n.wege[s]
	n.mu.Unlock()
	if !ok {
		w = n.suche(s[0], s[1])
		// lange Sprünge auf dem Weg (etwa ein IC-Abschnitt) selbst über ihre Bahnhöfe führen; jeder Teil
		// nutzt nur noch kürzere Abschnitte, die Rekursion endet
		if w != nil {
			kette := append(append([]int32{s[0]}, w...), s[1])
			fein := []int32{}
			for i := 1; i < len(kette); i++ {
				if i > 1 {
					fein = append(fein, kette[i-1])
				}
				fein = append(fein, n.Weg(kette[i-1], kette[i])...)
			}
			w = ohneSchleifen(s[0], s[1], fein)
		}
		n.mu.Lock()
		n.wege[s] = w
		n.mu.Unlock()
	}
	if w == nil || von == s[0] {
		return w
	}
	r := slices.Clone(w)
	slices.Reverse(r)
	return r
}

// suche findet den kürzesten Weg über kürzere Abschnitte als die Luftlinie selbst, höchstens umweg-mal so lang.
func (n *Streckennetz) suche(von, nach int32) []int32 {
	luft := n.meter(von, nach)
	if luft < n.ab {
		return nil
	}
	grenze := luft * n.umweg
	dist := map[int32]float64{von: 0}
	vor := map[int32]int32{}
	h := &streckenHeap{{von, 0}}
	for h.Len() > 0 {
		x := heap.Pop(h).(streckenEintrag)
		if x.d > dist[x.h] {
			continue
		}
		if x.h == nach {
			break
		}
		for _, k := range n.nachbarn[x.h] {
			if k.meter >= luft { // nur feinere Abschnitte, sonst wäre der Weg der Abschnitt selbst
				continue
			}
			d := x.d + k.meter
			// Rest-Luftlinie als untere Grenze: Wege über die Grenze lohnen nicht
			if d+n.meter(k.nach, nach) > grenze {
				continue
			}
			if alt, ok := dist[k.nach]; !ok || d < alt {
				dist[k.nach], vor[k.nach] = d, x.h
				heap.Push(h, streckenEintrag{k.nach, d})
			}
		}
	}
	if _, ok := dist[nach]; !ok {
		return nil
	}
	var weg []int32
	for x := vor[nach]; x != von; x = vor[x] {
		weg = append(weg, x)
	}
	slices.Reverse(weg)
	if len(weg) == 0 {
		return nil
	}
	return weg
}

type streckenEintrag struct {
	h int32
	d float64
}

type streckenHeap []streckenEintrag

func (h streckenHeap) Len() int           { return len(h) }
func (h streckenHeap) Less(i, j int) bool { return h[i].d < h[j].d }
func (h streckenHeap) Swap(i, j int)      { h[i], h[j] = h[j], h[i] }
func (h *streckenHeap) Push(x any)        { *h = append(*h, x.(streckenEintrag)) }
func (h *streckenHeap) Pop() any {
	a := *h
	x := a[len(a)-1]
	*h = a[:len(a)-1]
	return x
}

// ohneSchleifen entfernt Umwege, die beim Verfeinern entstehen: Kommt ein Bahnhof zweimal vor (Osnabrück Hbf →
// Osnabrück Altstadt → Osnabrück Hbf), fällt alles zwischen dem ersten und dem letzten Vorkommen weg.
func ohneSchleifen(von, nach int32, weg []int32) []int32 {
	kette := append(append([]int32{von}, weg...), nach)
	letzte := map[int32]int{}
	for i, h := range kette {
		letzte[h] = i
	}
	aus := []int32{}
	for i := 0; i < len(kette); i = letzte[kette[i]] + 1 {
		aus = append(aus, kette[i])
	}
	if len(aus) <= 2 {
		return nil
	}
	return aus[1 : len(aus)-1]
}
