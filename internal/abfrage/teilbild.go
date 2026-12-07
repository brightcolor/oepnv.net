package abfrage

import (
	"bytes"
	"embed"
	"fmt"
	"image"
	"image/color"
	"image/draw"
	"image/png"
	"math"
	"strconv"
	"strings"
	"sync"

	"golang.org/x/image/font"
	"golang.org/x/image/font/opentype"
	"golang.org/x/image/math/fixed"
)

// Vorschaubild eines Teilen-Links (1200 × 630, das Maß, das Netzwerke und Messenger erwarten), in den Farben der
// hellen Anwendung: links Wortmarke, Ort und Zeitraum, der Satz zur Pünktlichkeit und der eigene Text; rechts die
// Orte mit den meisten Halten als Punktkarte in der Farbe ihrer Pünktlichkeit. Schrift Archivo (SIL OFL,
// schrift/OFL.txt), dieselbe wie in der Anwendung.

//go:embed schrift/Archivo-Regular.ttf schrift/Archivo-SemiBold.ttf schrift/Archivo-Bold.ttf
var schriftDateien embed.FS

var schriften struct {
	sync.Once
	normal, halb, fett *opentype.Font
	err                error
}

func ladeSchriften() error {
	schriften.Do(func() {
		lies := func(name string) *opentype.Font {
			b, err := schriftDateien.ReadFile("schrift/" + name)
			if err != nil {
				schriften.err = err
				return nil
			}
			f, err := opentype.Parse(b)
			if err != nil {
				schriften.err = err
			}
			return f
		}
		schriften.normal, schriften.halb, schriften.fett = lies("Archivo-Regular.ttf"), lies("Archivo-SemiBold.ttf"), lies("Archivo-Bold.ttf")
	})
	return schriften.err
}

// Farben der hellen Anwendung (app.css :root)
var (
	farbeGrund  = color.RGBA{0xf6, 0xf7, 0xf5, 0xff}
	farbeTinte  = color.RGBA{0x14, 0x17, 0x1a, 0xff}
	farbeTinte2 = color.RGBA{0x54, 0x5b, 0x64, 0xff}
	farbeTinte3 = color.RGBA{0x6b, 0x72, 0x7b, 0xff}
	farbeLinie  = color.RGBA{0xc9, 0xcd, 0xc8, 0xff}
	farbeGut    = color.RGBA{0x2c, 0x8a, 0x60, 0xff}
	farbeMittel = color.RGBA{0xa8, 0x72, 0x0f, 0xff}
	farbeZaeh   = color.RGBA{0xcf, 0x4a, 0x33, 0xff}
)

func stufenFarbe(v *float64, gutAb, mittelAb int) color.RGBA {
	switch {
	case v == nil:
		return farbeTinte3
	case *v >= float64(gutAb):
		return farbeGut
	case *v >= float64(mittelAb):
		return farbeMittel
	}
	return farbeZaeh
}

func gesicht(f *opentype.Font, groesse float64) font.Face {
	g, _ := opentype.NewFace(f, &opentype.FaceOptions{Size: groesse, DPI: 72, Hinting: font.HintingFull})
	return g
}

// wort ist ein Stück Text mit eigener Farbe; umbrechen setzt Wörter in Zeilen bis zur Breite.
type wort struct {
	text  string
	farbe color.Color
}

func umbrechen(g font.Face, teile []wort, breite int) [][]wort {
	var zeilen [][]wort
	var zeile []wort
	weite := 0
	luecke := font.MeasureString(g, " ").Round()
	for _, t := range teile {
		for _, w := range strings.Fields(t.text) {
			b := font.MeasureString(g, w).Round()
			if len(zeile) > 0 && weite+luecke+b > breite {
				zeilen, zeile, weite = append(zeilen, zeile), nil, 0
			}
			if len(zeile) > 0 {
				weite += luecke
			}
			zeile = append(zeile, wort{w, t.farbe})
			weite += b
		}
	}
	if len(zeile) > 0 {
		zeilen = append(zeilen, zeile)
	}
	return zeilen
}

// setzeZeilen schreibt Zeilen ab (x, y) (y ist die Grundlinie der ersten Zeile) und liefert die Grundlinie der nächsten.
// Mehr als max Zeilen enden mit „…“.
func setzeZeilen(bild draw.Image, g font.Face, zeilen [][]wort, x, y, abstand, max int) int {
	luecke := font.MeasureString(g, " ")
	for i, z := range zeilen {
		if i == max {
			break
		}
		if i == max-1 && len(zeilen) > max {
			z[len(z)-1].text += " …"
		}
		d := &font.Drawer{Dst: bild, Face: g, Dot: fixed.P(x, y)}
		for j, w := range z {
			if j > 0 {
				d.Dot.X += luecke
			}
			d.Src = image.NewUniform(w.farbe)
			d.DrawString(w.text)
		}
		y += abstand
	}
	return y
}

// kreis füllt einen Kreis mit weicher Kante (4 × 4 Stichproben je Bildpunkt); ring > 0 zeichnet nur den Rand.
func kreis(bild *image.RGBA, cx, cy, r, ring float64, c color.RGBA) {
	x0, x1 := int(math.Floor(cx-r-1)), int(math.Ceil(cx+r+1))
	y0, y1 := int(math.Floor(cy-r-1)), int(math.Ceil(cy+r+1))
	for y := y0; y <= y1; y++ {
		for x := x0; x <= x1; x++ {
			treffer := 0
			for sy := 0; sy < 4; sy++ {
				for sx := 0; sx < 4; sx++ {
					dx, dy := float64(x)+(float64(sx)+.5)/4-cx, float64(y)+(float64(sy)+.5)/4-cy
					d := math.Hypot(dx, dy)
					if d <= r && (ring <= 0 || d >= r-ring) {
						treffer++
					}
				}
			}
			if treffer == 0 || !(image.Point{x, y}.In(bild.Rect)) {
				continue
			}
			a := float64(treffer) / 16
			alt := bild.RGBAAt(x, y)
			misch := func(n, o uint8) uint8 { return uint8(float64(n)*a + float64(o)*(1-a) + .5) }
			bild.SetRGBA(x, y, color.RGBA{misch(c.R, alt.R), misch(c.G, alt.G), misch(c.B, alt.B), 0xff})
		}
	}
}

func rechteck(bild *image.RGBA, x0, y0, x1, y1 int, c color.RGBA) {
	draw.Draw(bild, image.Rect(x0, y0, x1, y1), image.NewUniform(c), image.Point{}, draw.Src)
}

// zeichneTeilbild malt das Vorschaubild; name ist editor.ansicht_name, adresse der Host aus editor.seo_adresse,
// motto der Leitsatz aus editor.seo_motto.
func zeichneTeilbild(k teilKarte, name, adresse, motto string, gutAb, mittelAb int) ([]byte, error) {
	if err := ladeSchriften(); err != nil {
		return nil, fmt.Errorf("Schrift für das Vorschaubild: %w", err)
	}
	const breite, hoehe, rand, textBreite = 1200, 630, 64, 600
	bild := image.NewRGBA(image.Rect(0, 0, breite, hoehe))
	rechteck(bild, 0, 0, breite, hoehe, farbeGrund)

	// Wortmarke: „ÖPNV“ klein und gesperrt, dann „Fahrten“ fett und der Rest normal (wie im Kopf der Anwendung)
	klein, marke, markeFett := gesicht(schriften.halb, 19), gesicht(schriften.normal, 34), gesicht(schriften.fett, 34)
	vor, rest, _ := strings.Cut(name, " ")
	if rest == "" {
		vor, rest = "", name
	}
	x := rand
	if vor != "" {
		d := &font.Drawer{Dst: bild, Face: klein, Src: image.NewUniform(farbeTinte2), Dot: fixed.P(x, rand+30)}
		for _, c := range vor {
			d.DrawString(string(c))
			d.Dot.X += fixed.I(2)
		}
		x = d.Dot.X.Round() + 10
	}
	fett, normal := rest, ""
	if i := strings.Index(rest, "schreiber"); i > 0 {
		fett, normal = rest[:i], rest[i:]
	}
	d := &font.Drawer{Dst: bild, Face: markeFett, Src: image.NewUniform(farbeTinte), Dot: fixed.P(x, rand+30)}
	d.DrawString(fett)
	d.Face = marke
	d.DrawString(normal)

	// Ort und Zeitraum, darunter der Satz mit der farbigen Zahl
	y := rand + 108
	ort := gesicht(schriften.halb, 28)
	y = setzeZeilen(bild, ort, umbrechen(ort, []wort{{k.Ort + " · " + k.Zeitraum, farbeTinte2}}, textBreite), rand, y, 36, 2) + 34
	stufe := stufenFarbe(k.Wert, gutAb, mittelAb)
	satz := gesicht(schriften.fett, 50)
	teile := []wort{{k.Satz, farbeTinte}}
	if k.Anteil != "" {
		teile = []wort{{k.Anteil, stufe}, {k.Satz, farbeTinte}}
	}
	y = setzeZeilen(bild, satz, umbrechen(satz, teile, textBreite), rand, y, 58, 4)
	if k.Wert != nil {
		zahlen := gesicht(schriften.halb, 22)
		y = setzeZeilen(bild, zahlen, [][]wort{{{fmt.Sprintf("%s · %s Halte", k.Genauer, deutsch(float64(k.Halte), 0)), farbeTinte3}}}, rand, y-8, 30, 1)
	}

	// eigener Text: abgesetzt mit Kante, als Notiz dessen, der teilt
	if k.Text != "" {
		y += 22
		notiz := gesicht(schriften.normal, 27)
		zeilen := umbrechen(notiz, []wort{{"„" + k.Text + "“", farbeTinte}}, textBreite-24)
		n := min(len(zeilen), 3)
		rechteck(bild, rand, y-24, rand+4, y-24+n*36, farbeLinie)
		setzeZeilen(bild, notiz, zeilen, rand+24, y, 36, 3)
	}

	// Fußzeile: Adresse und Herkunft der Zahlen
	fuss, fussFett := gesicht(schriften.normal, 21), gesicht(schriften.fett, 21)
	d = &font.Drawer{Dst: bild, Face: fussFett, Src: image.NewUniform(farbeTinte), Dot: fixed.P(rand, hoehe-rand+6)}
	d.DrawString(adresse)
	d.Face, d.Src = fuss, image.NewUniform(farbeTinte3)
	d.DrawString("   " + motto)

	// Punktkarte: Länge gestaucht wie auf der Karte in 51° Breite, eingepasst in das rechte Feld
	if len(k.Orte) > 0 {
		feld := image.Rect(728, rand-10, breite-rand+10, hoehe-rand+10)
		stauch := math.Cos(51 * math.Pi / 180)
		minX, maxX, minY, maxY := math.Inf(1), math.Inf(-1), math.Inf(1), math.Inf(-1)
		for _, o := range k.Orte {
			px, py := float64(o.Lon)*stauch, -float64(o.Lat)
			minX, maxX, minY, maxY = math.Min(minX, px), math.Max(maxX, px), math.Min(minY, py), math.Max(maxY, py)
		}
		mass := math.Min(float64(feld.Dx())/math.Max(maxX-minX, 1e-6), float64(feld.Dy())/math.Max(maxY-minY, 1e-6))
		ox := float64(feld.Min.X) + (float64(feld.Dx())-(maxX-minX)*mass)/2
		oy := float64(feld.Min.Y) + (float64(feld.Dy())-(maxY-minY)*mass)/2
		groesster := math.Max(1, float64(k.Orte[0].Halte))
		lage := func(o Ort) (float64, float64) {
			return ox + (float64(o.Lon)*stauch-minX)*mass, oy + (-float64(o.Lat)-minY)*mass
		}
		for i := len(k.Orte) - 1; i >= 0; i-- { // kleine zuerst, große darüber
			o := k.Orte[i]
			x, y := lage(o)
			kreis(bild, x, y, 2.2+8*math.Sqrt(float64(o.Halte)/groesster), 0, stufenFarbe(o.Puenktlichkeit, gutAb, mittelAb))
		}
		for _, o := range k.Orte {
			if k.Markiert != "" && (o.Name == k.Markiert || o.Bahnhof == k.Markiert) {
				x, y := lage(o)
				kreis(bild, x, y, 13+8*math.Sqrt(float64(o.Halte)/groesster), 3, farbeTinte)
				break
			}
		}
	}
	var b bytes.Buffer
	if err := (&png.Encoder{CompressionLevel: png.BestSpeed}).Encode(&b, bild); err != nil {
		return nil, err
	}
	return b.Bytes(), nil
}

// deutsch schreibt eine Zahl mit Komma und Tausenderpunkten: 93,4 und 12.345.
func deutsch(x float64, stellen int) string {
	s := strconv.FormatFloat(x, 'f', stellen, 64)
	ganz, rest, _ := strings.Cut(s, ".")
	var b strings.Builder
	for i, c := range ganz {
		if i > 0 && (len(ganz)-i)%3 == 0 && c != '-' {
			b.WriteByte('.')
		}
		b.WriteRune(c)
	}
	if rest != "" {
		b.WriteString("," + rest)
	}
	return b.String()
}
