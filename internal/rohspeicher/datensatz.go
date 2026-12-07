package rohspeicher

import (
	"bufio"
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"sort"
	"time"
)

// Art beschreibt, was ein Datensatz enthält.
type Art uint8

const (
	ArtAntwort      Art = 1 // vollständige Antwort der Quelle
	ArtUnveraendert Art = 2 // Quelle meldet 304, Inhalt wie zuvor
	ArtFehler       Art = 3 // endgültig gescheiterter Abruf, Inhalt = Fehlerantwort (falls vorhanden)
	ArtBetrieb      Art = 4 // Start, Stopp, Beginn und Ende einer Lücke
)

// Datensatz ist ein Abruf mit Zeitpunkt, Strom und Antwort.
type Datensatz struct {
	Zeit   time.Time
	Strom  string
	Art    Art
	Status int
	Meta   map[string]string
	Inhalt []byte
}

// Statistik beschreibt, was beim Schreiben eines Datensatzes passiert ist.
type Statistik struct {
	RohBytes         int
	GespeichertBytes int
	NeueTeile        int
	BekannteTeile    int
}

const formatVersion = 1

type teilHash [16]byte

func hashTeil(t []byte) teilHash {
	s := sha256.Sum256(t)
	var h teilHash
	copy(h[:], s[:16])
	return h
}

func appendBytes(b, x []byte) []byte {
	b = binary.AppendUvarint(b, uint64(len(x)))
	return append(b, x...)
}

// kodiereNach schreibt d mit seinen Teilen nach w. Teile, die in vorher stehen, werden als
// Verweis geschrieben. Neue Teile gehen ohne Zwischenkopie in den Writer.
func kodiereNach(w io.Writer, d Datensatz, teile [][]byte, vorher map[teilHash]int) (hashes []teilHash, neu, bekannt int, err error) {
	bw := bufio.NewWriterSize(w, 64<<10)
	b := make([]byte, 0, 256)
	b = append(b, formatVersion)
	b = binary.AppendVarint(b, d.Zeit.UnixNano())
	b = appendBytes(b, []byte(d.Strom))
	b = append(b, byte(d.Art))
	b = binary.AppendUvarint(b, uint64(d.Status))
	schluessel := make([]string, 0, len(d.Meta))
	for k := range d.Meta {
		schluessel = append(schluessel, k)
	}
	sort.Strings(schluessel)
	b = binary.AppendUvarint(b, uint64(len(schluessel)))
	for _, k := range schluessel {
		b = appendBytes(b, []byte(k))
		b = appendBytes(b, []byte(d.Meta[k]))
	}
	b = binary.AppendUvarint(b, uint64(len(teile)))
	if _, err = bw.Write(b); err != nil {
		return
	}
	hashes = make([]teilHash, len(teile))
	for i, t := range teile {
		h := hashTeil(t)
		hashes[i] = h
		b = b[:0]
		if idx, ok := vorher[h]; ok {
			b = binary.AppendUvarint(b, uint64(idx)+1)
			bekannt++
			if _, err = bw.Write(b); err != nil {
				return
			}
			continue
		}
		b = binary.AppendUvarint(b, 0)
		b = binary.AppendUvarint(b, uint64(len(t)))
		neu++
		if _, err = bw.Write(b); err != nil {
			return
		}
		if _, err = bw.Write(t); err != nil {
			return
		}
	}
	err = bw.Flush()
	return
}

type leseHilfe struct {
	b   []byte
	err error
}

var errKurz = errors.New("Datensatz endet vorzeitig")

func (r *leseHilfe) byte() byte {
	if r.err != nil || len(r.b) < 1 {
		r.err = errKurz
		return 0
	}
	x := r.b[0]
	r.b = r.b[1:]
	return x
}

func (r *leseHilfe) uvarint() uint64 {
	if r.err != nil {
		return 0
	}
	x, n := binary.Uvarint(r.b)
	if n <= 0 {
		r.err = errKurz
		return 0
	}
	r.b = r.b[n:]
	return x
}

func (r *leseHilfe) varint() int64 {
	if r.err != nil {
		return 0
	}
	x, n := binary.Varint(r.b)
	if n <= 0 {
		r.err = errKurz
		return 0
	}
	r.b = r.b[n:]
	return x
}

func (r *leseHilfe) bytes() []byte {
	n := r.uvarint()
	if r.err != nil {
		return nil
	}
	if n > uint64(len(r.b)) {
		r.err = errKurz
		return nil
	}
	x := r.b[:n]
	r.b = r.b[n:]
	return x
}

// dekodiere liest einen Datensatz. vorher liefert die Teile des vorigen Antwort-Datensatzes eines Stroms.
func dekodiere(b []byte, vorher func(strom string) [][]byte) (Datensatz, [][]byte, error) {
	d, teile, _, err := dekodiereMitVerweisen(b, vorher, false)
	return d, teile, err
}

// dekodiereMitVerweisen liefert zusätzlich die Zahl der Teile, die auf den vorigen Datensatz verweisen.
// Mit kopiere bekommt jedes neue Teil einen eigenen Speicher. Wer Teile über den Datensatz hinaus
// aufhebt (Leser für Verweise), hält damit nur diese Teile fest und nicht den ganzen entpackten Puffer.
func dekodiereMitVerweisen(b []byte, vorher func(strom string) [][]byte, kopiere bool) (Datensatz, [][]byte, int, error) {
	r := &leseHilfe{b: b}
	if v := r.byte(); v != formatVersion {
		return Datensatz{}, nil, 0, fmt.Errorf("Datensatz hat Formatversion %d, dieses Programm kennt %d. Neuere Programmversion verwenden.", v, formatVersion)
	}
	var d Datensatz
	d.Zeit = time.Unix(0, r.varint()).UTC()
	d.Strom = string(r.bytes())
	d.Art = Art(r.byte())
	d.Status = int(r.uvarint())
	if n := r.uvarint(); n > 0 && r.err == nil {
		d.Meta = make(map[string]string, min(n, uint64(len(b))))
		for i := uint64(0); i < n && r.err == nil; i++ {
			k := string(r.bytes())
			d.Meta[k] = string(r.bytes())
		}
	}
	anzahl := r.uvarint()
	verweise := 0
	teile := make([][]byte, 0, min(anzahl, uint64(len(b))))
	var alt [][]byte
	geladen := false
	for i := uint64(0); i < anzahl && r.err == nil; i++ {
		code := r.uvarint()
		if code == 0 {
			t := r.bytes()
			if kopiere {
				t = bytes.Clone(t)
			}
			teile = append(teile, t)
			continue
		}
		if !geladen {
			alt, geladen = vorher(d.Strom), true
		}
		verweise++
		idx := int(code - 1)
		if idx >= len(alt) {
			return Datensatz{}, nil, 0, fmt.Errorf("Datensatz von Strom %q verweist auf Teil %d, der vorige Datensatz hat nur %d. Das Segment ist beschädigt oder wurde nicht von Anfang an gelesen.", d.Strom, idx, len(alt))
		}
		teile = append(teile, alt[idx])
	}
	if r.err != nil {
		return Datensatz{}, nil, 0, fmt.Errorf("Datensatz ist beschädigt: %w", r.err)
	}
	return d, teile, verweise, nil
}

// dekodiereKopf liest nur die Kopfdaten eines Datensatzes, ohne die Teile.
func dekodiereKopf(b []byte) (Datensatz, error) {
	r := &leseHilfe{b: b}
	if v := r.byte(); v != formatVersion {
		return Datensatz{}, fmt.Errorf("Datensatz hat Formatversion %d, dieses Programm kennt %d. Neuere Programmversion verwenden.", v, formatVersion)
	}
	var d Datensatz
	d.Zeit = time.Unix(0, r.varint()).UTC()
	d.Strom = string(r.bytes())
	d.Art = Art(r.byte())
	d.Status = int(r.uvarint())
	if n := r.uvarint(); n > 0 && r.err == nil {
		d.Meta = make(map[string]string, min(n, uint64(len(b))))
		for i := uint64(0); i < n && r.err == nil; i++ {
			k := string(r.bytes())
			d.Meta[k] = string(r.bytes())
		}
	}
	if r.err != nil {
		return Datensatz{}, fmt.Errorf("Datensatz ist beschädigt: %w", r.err)
	}
	return d, nil
}
