package rekonstruktion

import (
	"fmt"
	"strings"
)

// Text stellt eine Antwort lesbar dar (Befehl reise).
func Text(a *Antwort) string {
	var b strings.Builder
	fmt.Fprintf(&b, "Reise: %s → %s\n", a.Von.Name, a.Nach.Name)
	fmt.Fprintf(&b, "Abfahrt: %s · Fahrplan %s\n\n", a.Abfahrt.Format("02.01.2006 15:04"), a.Fahrplan)
	zeile := func(titel string, f Fassung, zusatz string) {
		if !f.Erreicht {
			fmt.Fprintf(&b, "%-14s nicht erreicht%s\n", titel, zusatz)
			return
		}
		um := fmt.Sprintf("%d Umstiege", f.Umstiege)
		if f.Umstiege == 1 {
			um = "1 Umstieg"
		}
		fmt.Fprintf(&b, "%-14s Ankunft %s (%d min, %s)%s\n", titel, f.Ankunft.Format("15:04"), f.DauerMin, um, zusatz)
	}
	gegen := func(f Fassung) string {
		if f.GegenSollMin == nil {
			return ""
		}
		return fmt.Sprintf(", %+d min gegenüber Soll", *f.GegenSollMin)
	}
	zeile("Soll:", a.Soll, "")
	real := gegen(a.Realistisch)
	if a.Realistisch.Neuplanungen > 0 {
		real += fmt.Sprintf(", %d Neuplanungen", a.Realistisch.Neuplanungen)
	}
	if a.Realistisch.VerpassteAnschluesse > 0 {
		real += fmt.Sprintf(", %d verpasste Anschlüsse", a.Realistisch.VerpassteAnschluesse)
	}
	if !a.Realistisch.Erreicht && a.Realistisch.LetzterHalt != nil {
		real += ", zuletzt in " + a.Realistisch.LetzterHalt.Name
	}
	zeile("Realistisch:", a.Realistisch, real)
	zeile("Rückblickend:", a.Rueckblickend, gegen(a.Rueckblickend))
	for _, h := range a.Hinweise {
		fmt.Fprintf(&b, "Hinweis: %s\n", h)
	}
	abschnitte := func(titel string, f Fassung) {
		if len(f.Abschnitte) == 0 {
			return
		}
		fmt.Fprintf(&b, "\n%s\n", titel)
		for _, x := range f.Abschnitte {
			name := func(h *HaltAusgabe, ort Ort) string {
				if h == nil {
					return ort.Name
				}
				return h.Name
			}
			if x.Art == "fussweg" && x.Von != nil && x.Nach != nil && x.Von.Name == x.Nach.Name {
				fmt.Fprintf(&b, "  %s–%s  Umstieg in %s\n", x.Ab.Format("15:04"), x.An.Format("15:04"), x.Von.Name)
				continue
			}
			if x.Art == "fussweg" {
				fmt.Fprintf(&b, "  %s–%s  zu Fuß von %s nach %s\n", x.Ab.Format("15:04"), x.An.Format("15:04"), name(x.Von, a.Von), name(x.Nach, a.Nach))
				continue
			}
			soll := ""
			if x.SollAb != nil && (!x.SollAb.Equal(x.Ab) || !x.SollAn.Equal(x.An)) {
				soll = fmt.Sprintf(" (Soll %s–%s)", x.SollAb.Format("15:04"), x.SollAn.Format("15:04"))
			}
			echt := ""
			if !x.Echtzeit {
				echt = ", ohne Echtzeit"
			}
			nummer := ""
			if x.Nummer != "" {
				nummer = " (Nr. " + x.Nummer + ")"
			}
			if x.Ausgefallen {
				echt += ", fiel aus"
			}
			von, nach := name(x.Von, a.Von), name(x.Nach, a.Nach)
			if n := len(x.Halte); n > 0 {
				von, nach = von+platformText(x.Halte[0]), nach+platformText(x.Halte[n-1])
			}
			fmt.Fprintf(&b, "  %s–%s  %s %s%s Richtung %s, %s → %s%s%s\n", x.Ab.Format("15:04"), x.An.Format("15:04"), x.Verkehrsmittel, x.Linie, nummer, x.Richtung, von, nach, soll, echt)
			for i, h := range x.Halte {
				if i == 0 || i == len(x.Halte)-1 {
					continue // Einstieg und Ausstieg stehen schon in der Zeile darüber
				}
				zeit := "     "
				if h.SollAn != nil {
					zeit = h.SollAn.Format("15:04")
				}
				ist := ""
				if h.IstAn != nil && h.SollAn != nil && !h.IstAn.Equal(*h.SollAn) {
					ist = " (Ist " + h.IstAn.Format("15:04") + ")"
				}
				if h.Ausgelassen {
					ist = " (entfiel)"
				}
				fmt.Fprintf(&b, "        %s  %s%s%s\n", zeit, h.Name, platformText(h), ist)
			}
			for _, m := range x.Meldungen {
				if m.Art == "stoerung" {
					fmt.Fprintf(&b, "      Störung: %s\n", m.Kopf)
				}
			}
		}
	}
	abschnitte("Realistisch im Einzelnen:", a.Realistisch)
	if len(a.Realistisch.Ereignisse) > 0 {
		fmt.Fprintf(&b, "\nEreignisse:\n")
		for _, e := range a.Realistisch.Ereignisse {
			fmt.Fprintf(&b, "  %s  %s\n", e.Zeit.Format("15:04:05"), e.Text)
		}
	}
	abschnitte("Soll im Einzelnen:", a.Soll)
	abschnitte("Rückblickend im Einzelnen:", a.Rueckblickend)
	return b.String()
}

// platformText nennt das Gleis eines Halts, bei einem Wechsel das neue mit dem geplanten in Klammern.
func platformText(h HaltZeit) string {
	switch {
	case h.PlatformActual != "":
		return fmt.Sprintf(" (Gl. %s, geplant %s)", h.PlatformActual, h.Platform)
	case h.Platform != "":
		return " (Gl. " + h.Platform + ")"
	}
	return ""
}
