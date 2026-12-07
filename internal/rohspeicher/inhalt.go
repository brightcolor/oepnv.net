package rohspeicher

// Inhaltsgleiche Ablage von ZIP-Antworten (seit 08.10.2026, Entscheidung des Maintainers).
//
// Verbünde liefern ihre GTFS-ZIPs täglich neu gepackt; die deflate-Bytes lassen sich nicht bitgenau
// nachbauen. Nachts wandelt der Sammler abgeschlossene Segmente solcher Quellen um: jede Datei im ZIP
// wird Zeile für Zeile mit derselben Datei der nächsten Fassung des Stroms abgeglichen. Gleiche Zeilen
// werden Verweise, der Rest wird mit zstd gepackt. Der Abgleich hält die Reihenfolge ein (Verweise nur
// vorwärts), so lässt sich jede Datei in einem Durchgang ohne Zwischendateien wiederherstellen.
//
// Beim Lesen entsteht wieder ein ZIP: jede Datei Byte für Byte gleich (geprüft per SHA-256), Namen,
// Reihenfolge, Zeitstempel, Kommentare und Attribute wie im Original. Die gepackten Bytes des ZIP
// weichen ab; SHA-256 und Größe des Original-ZIP stehen im Datensatz.
//
// Verweise zeigen immer auf eine spätere Fassung (Rückwärts-Differenz). An jedem Tag, dessen Nummer
// durch rohspeicher.inhalt_vollstand_tage teilbar ist, steht die letzte Fassung je Strom vollständig;
// das begrenzt die Kette beim Lesen.

import (
	"archive/zip"
	"bufio"
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"errors"
	"fmt"
	"hash/crc32"
	"hash/maphash"
	"io"
	"sort"

	"github.com/klauspost/compress/zstd"
)

// inhaltMarke steht in Meta jedes umgewandelten Datensatzes (Wert: Formatversion). Lesen entfernt sie wieder.
const (
	inhaltMarke   = "fahrtenschreiber-inhalt"
	inhaltVersion = "1"
)

type inhaltArt byte

const (
	inhaltVoll   inhaltArt = 1 // alle Dateien vollständig (zstd)
	inhaltDelta  inhaltArt = 2 // Dateien als Abgleich zur Bezugsfassung
	inhaltGleich inhaltArt = 3 // gleiches ZIP wie die Bezugsfassung im selben Segment
)

type dateiForm byte

const (
	formVoll  dateiForm = 1
	formDelta dateiForm = 2
)

// inhaltDatei ist eine Datei im ZIP mit den Angaben, die das wiederhergestellte ZIP trägt.
type inhaltDatei struct {
	Name, Kommentar string
	DOSZeit         uint16 // Zeitstempel roh wie im Original: MS-DOS-Felder und Zusatzfelder
	DOSDatum        uint16 // (NTFS, Unix), so bleiben auch Sekundenbruchteile erhalten
	Extra           []byte // Zusatzfelder des Originals ohne ZIP64 (das schreibt der Packer selbst)
	Attribute       uint32
	Methode         uint16
	CRC32           uint32
	Groesse         uint64
	SHA             [32]byte
	Form            dateiForm
	Befehle         []byte // zstd: Folge von Kopieren (Anzahl, ab Zeile) und Text (Anzahl)
	Text            []byte // zstd: neue Zeilen hintereinander
}

// inhaltKopf ist ein umgewandelter Datensatz.
type inhaltKopf struct {
	Art       inhaltArt
	SHA       [32]byte // SHA-256 des Original-ZIP
	Groesse   uint64   // Größe des Original-ZIP
	BezugTag  string   // JJJJ-MM-TT, bei Delta und Gleich
	BezugSHA  [32]byte
	Kommentar string
	Dateien   []inhaltDatei
}

func (k *inhaltKopf) kodiere() []byte {
	b := []byte{1, byte(k.Art)}
	b = append(b, k.SHA[:]...)
	b = binary.AppendUvarint(b, k.Groesse)
	if k.Art != inhaltVoll {
		b = appendBytes(b, []byte(k.BezugTag))
		b = append(b, k.BezugSHA[:]...)
	}
	if k.Art == inhaltGleich {
		return b
	}
	b = appendBytes(b, []byte(k.Kommentar))
	b = binary.AppendUvarint(b, uint64(len(k.Dateien)))
	for _, d := range k.Dateien {
		b = appendBytes(b, []byte(d.Name))
		b = appendBytes(b, []byte(d.Kommentar))
		b = binary.AppendUvarint(b, uint64(d.DOSZeit))
		b = binary.AppendUvarint(b, uint64(d.DOSDatum))
		b = appendBytes(b, d.Extra)
		b = binary.AppendUvarint(b, uint64(d.Attribute))
		b = binary.AppendUvarint(b, uint64(d.Methode))
		b = binary.AppendUvarint(b, uint64(d.CRC32))
		b = binary.AppendUvarint(b, d.Groesse)
		b = append(b, d.SHA[:]...)
		b = append(b, byte(d.Form))
		b = appendBytes(b, d.Befehle)
		b = appendBytes(b, d.Text)
	}
	return b
}

func (r *leseHilfe) sha() (s [32]byte) {
	if r.err != nil || len(r.b) < 32 {
		r.err = errKurz
		return
	}
	copy(s[:], r.b)
	r.b = r.b[32:]
	return
}

func dekodiereInhalt(b []byte) (*inhaltKopf, error) {
	r := &leseHilfe{b: b}
	if v := r.byte(); v != 1 && r.err == nil {
		return nil, fmt.Errorf("Umgewandelter Datensatz hat Formatversion %d, dieses Programm kennt 1. Neuere Programmversion verwenden.", v)
	}
	k := &inhaltKopf{Art: inhaltArt(r.byte()), SHA: r.sha(), Groesse: r.uvarint()}
	if k.Art != inhaltVoll {
		k.BezugTag = string(r.bytes())
		k.BezugSHA = r.sha()
	}
	if k.Art != inhaltGleich {
		k.Kommentar = string(r.bytes())
		n := r.uvarint()
		for i := uint64(0); i < n && r.err == nil; i++ {
			var d inhaltDatei
			d.Name = string(r.bytes())
			d.Kommentar = string(r.bytes())
			d.DOSZeit = uint16(r.uvarint())
			d.DOSDatum = uint16(r.uvarint())
			d.Extra = r.bytes()
			d.Attribute = uint32(r.uvarint())
			d.Methode = uint16(r.uvarint())
			d.CRC32 = uint32(r.uvarint())
			d.Groesse = r.uvarint()
			d.SHA = r.sha()
			d.Form = dateiForm(r.byte())
			d.Befehle = r.bytes()
			d.Text = r.bytes()
			k.Dateien = append(k.Dateien, d)
		}
	}
	if r.err != nil {
		return nil, fmt.Errorf("Umgewandelter Datensatz ist beschädigt: %w", r.err)
	}
	if k.Art < inhaltVoll || k.Art > inhaltGleich {
		return nil, fmt.Errorf("Umgewandelter Datensatz hat die unbekannte Art %d", k.Art)
	}
	return k, nil
}

// --- Zeilen ---

// zeilenLeser liefert die Zeilen einer Datei samt Zeilenende; io.EOF am Ende. Die Zeile gilt bis zum nächsten Aufruf.
type zeilenLeser interface {
	Zeile() ([]byte, error)
}

type bufZeilen struct {
	r     *bufio.Reader
	lang  []byte
	nachE func() error // nach io.EOF aufrufen (Prüfung)
}

func neueZeilen(r io.Reader) *bufZeilen { return &bufZeilen{r: bufio.NewReaderSize(r, 1<<20)} }

func (z *bufZeilen) Zeile() ([]byte, error) {
	s, err := z.r.ReadSlice('\n')
	if err == bufio.ErrBufferFull {
		z.lang = append(z.lang[:0], s...)
		for err == bufio.ErrBufferFull {
			s, err = z.r.ReadSlice('\n')
			z.lang = append(z.lang, s...)
		}
		s = z.lang
	}
	if len(s) > 0 {
		if err == io.EOF {
			err = nil
		}
		return s, err
	}
	if err == io.EOF && z.nachE != nil {
		if e := z.nachE(); e != nil {
			return nil, e
		}
	}
	return nil, err
}

// zeilenIndex ordnet den Prüfsummen der Zeilen einer Bezugsdatei ihre Nummern zu (sortiert nach Summe, dann Nummer).
// Je Zeile 12 Byte; 25 Mio. Zeilen (shapes.txt des VRR) belegen rund 300 MB.
type zeilenIndex struct {
	seed maphash.Seed
	h    []uint64
	i    []uint32
}

func (x *zeilenIndex) Len() int { return len(x.h) }
func (x *zeilenIndex) Less(a, b int) bool {
	return x.h[a] < x.h[b] || (x.h[a] == x.h[b] && x.i[a] < x.i[b])
}
func (x *zeilenIndex) Swap(a, b int) {
	x.h[a], x.h[b] = x.h[b], x.h[a]
	x.i[a], x.i[b] = x.i[b], x.i[a]
}

func baueZeilenIndex(z zeilenLeser) (*zeilenIndex, error) {
	x := &zeilenIndex{seed: maphash.MakeSeed()}
	for {
		s, err := z.Zeile()
		if err == io.EOF {
			break
		}
		if err != nil {
			return nil, err
		}
		if len(x.h) >= 1<<32-1 {
			return nil, errors.New("Bezugsdatei hat mehr als 4 Mrd. Zeilen")
		}
		x.h = append(x.h, maphash.Bytes(x.seed, s))
		x.i = append(x.i, uint32(len(x.i)))
	}
	sort.Sort(x)
	return x, nil
}

// ab liefert die kleinste Zeilennummer ab zeiger mit Prüfsumme h.
func (x *zeilenIndex) ab(h uint64, zeiger uint32) (uint32, bool) {
	k := sort.Search(len(x.h), func(k int) bool { return x.h[k] > h || (x.h[k] == h && x.i[k] >= zeiger) })
	if k < len(x.h) && x.h[k] == h {
		return x.i[k], true
	}
	return 0, false
}

// kodiereDatei gleicht neu Zeile für Zeile mit bezug ab (nil: vollständig). Kopierte Abschnitte stehen als
// Verweis auf Zeilen der Bezugsdatei, nur vorwärts; alle anderen Zeilen gehen gepackt in Text.
func kodiereDatei(bezug *zeilenIndex, neu zeilenLeser, enc *zstd.Encoder) (form dateiForm, befehle, text []byte, sha [32]byte, err error) {
	var tb bytes.Buffer
	enc.Reset(&tb)
	summe := sha256.New()
	var ops []byte
	var laufStart, laufLen, textZeilen uint64
	var naechste, zeiger uint32
	beende := func() {
		if laufLen > 0 {
			ops = binary.AppendUvarint(ops, laufLen<<1|1)
			ops = binary.AppendUvarint(ops, laufStart)
			laufLen = 0
		}
		if textZeilen > 0 {
			ops = binary.AppendUvarint(ops, textZeilen<<1)
			textZeilen = 0
		}
	}
	for {
		s, e := neu.Zeile()
		if e == io.EOF {
			break
		}
		if e != nil {
			return 0, nil, nil, sha, e
		}
		summe.Write(s)
		if bezug != nil {
			h := maphash.Bytes(bezug.seed, s)
			if idx, ok := bezug.ab(h, zeiger); ok {
				if laufLen > 0 && idx == naechste {
					laufLen++
				} else {
					beende()
					laufStart, laufLen = uint64(idx), 1
				}
				naechste, zeiger = idx+1, idx+1
				continue
			}
		}
		if laufLen > 0 {
			beende()
		}
		textZeilen++
		if _, e := enc.Write(s); e != nil {
			return 0, nil, nil, sha, e
		}
	}
	beende()
	if e := enc.Close(); e != nil {
		return 0, nil, nil, sha, e
	}
	copy(sha[:], summe.Sum(nil))
	if bezug == nil {
		return formVoll, nil, tb.Bytes(), sha, nil
	}
	return formDelta, enc.EncodeAll(ops, nil), tb.Bytes(), sha, nil
}

// deltaZeilen stellt eine Datei aus Befehlen, Text und den Zeilen der Bezugsdatei wieder her.
type deltaZeilen struct {
	bezug    zeilenLeser
	pos      uint64 // Nummer der nächsten Zeile der Bezugsdatei
	befehle  *bufio.Reader
	text     *bufZeilen
	kopieren uint64 // restliche Zeilen des laufenden Abschnitts
	textRest uint64
}

func (d *deltaZeilen) Zeile() ([]byte, error) {
	for d.kopieren == 0 && d.textRest == 0 {
		op, err := binary.ReadUvarint(d.befehle)
		if err == io.EOF {
			return nil, io.EOF
		}
		if err != nil {
			return nil, fmt.Errorf("Befehle der Datei beschädigt: %w", err)
		}
		if op&1 == 0 {
			d.textRest = op >> 1
			continue
		}
		ab, err := binary.ReadUvarint(d.befehle)
		if err != nil {
			return nil, fmt.Errorf("Befehle der Datei beschädigt: %w", err)
		}
		if ab < d.pos {
			return nil, fmt.Errorf("Befehl verweist rückwärts auf Zeile %d (Bezug steht bei %d)", ab, d.pos)
		}
		for d.pos < ab {
			if _, err := d.bezug.Zeile(); err != nil {
				return nil, fmt.Errorf("Bezugsdatei endet vor Zeile %d: %w", ab, err)
			}
			d.pos++
		}
		d.kopieren = op >> 1
	}
	if d.kopieren > 0 {
		s, err := d.bezug.Zeile()
		if err != nil {
			return nil, fmt.Errorf("Bezugsdatei endet vor Zeile %d: %w", d.pos, err)
		}
		d.pos++
		d.kopieren--
		return s, nil
	}
	s, err := d.text.Zeile()
	if err != nil {
		if err == io.EOF {
			err = io.ErrUnexpectedEOF
		}
		return nil, fmt.Errorf("Text der Datei endet zu früh: %w", err)
	}
	d.textRest--
	return s, nil
}

// pruefZeilen zählt mit und meldet am Ende, ob Größe, CRC32 und SHA-256 zum Original passen.
type pruefZeilen struct {
	z      zeilenLeser
	d      *inhaltDatei
	sha    hashMitSumme
	crc    uint32
	n      uint64
	fertig bool
}

type hashMitSumme interface {
	io.Writer
	Sum([]byte) []byte
}

func neuePruefung(z zeilenLeser, d *inhaltDatei) *pruefZeilen {
	return &pruefZeilen{z: z, d: d, sha: sha256.New()}
}

func (p *pruefZeilen) Zeile() ([]byte, error) {
	s, err := p.z.Zeile()
	if err == nil {
		p.sha.Write(s)
		p.crc = crc32.Update(p.crc, crc32.IEEETable, s)
		p.n += uint64(len(s))
		return s, nil
	}
	if err == io.EOF && !p.fertig {
		p.fertig = true
		var sha [32]byte
		copy(sha[:], p.sha.Sum(nil))
		if p.n != p.d.Groesse || p.crc != p.d.CRC32 || sha != p.d.SHA {
			return nil, fmt.Errorf("%s weicht vom Original ab (Größe %d statt %d oder Prüfsumme falsch). Das Segment ist beschädigt.", p.d.Name, p.n, p.d.Groesse)
		}
	}
	return nil, err
}

// zipKopf liest die ZIP-Angaben, die das wiederhergestellte ZIP tragen soll. Doppelte Namen gelten als nicht umwandelbar.
func zipKopf(zr *zip.Reader) ([]inhaltDatei, error) {
	gesehen := map[string]bool{}
	var d []inhaltDatei
	for _, f := range zr.File {
		if gesehen[f.Name] {
			return nil, fmt.Errorf("ZIP enthält %s doppelt", f.Name)
		}
		gesehen[f.Name] = true
		d = append(d, inhaltDatei{Name: f.Name, Kommentar: f.Comment, DOSZeit: f.ModifiedTime, DOSDatum: f.ModifiedDate, Extra: ohneZip64(f.Extra), Attribute: f.ExternalAttrs,
			Methode: f.Method, CRC32: f.CRC32, Groesse: f.UncompressedSize64})
	}
	return d, nil
}

// ohneZip64 entfernt das ZIP64-Zusatzfeld (Kennung 0x0001); Größen und Stellen trägt der Packer beim Wiederherstellen neu ein.
func ohneZip64(extra []byte) []byte {
	var raus []byte
	for len(extra) >= 4 {
		id := binary.LittleEndian.Uint16(extra)
		n := int(binary.LittleEndian.Uint16(extra[2:])) + 4
		if n > len(extra) {
			return append(raus, extra...) // unvollständig: unverändert lassen
		}
		if id != 0x0001 {
			raus = append(raus, extra[:n]...)
		}
		extra = extra[n:]
	}
	return append(raus, extra...)
}
