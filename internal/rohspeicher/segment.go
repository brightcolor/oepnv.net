package rohspeicher

import (
	"bufio"
	"bytes"
	"encoding/binary"
	"errors"
	"fmt"
	"hash"
	"hash/crc32"
	"io"
	"math"
	"os"
	"path/filepath"
	"time"
)

var (
	segmentKopf     = []byte("FSRS0001") // live geschriebenes Segment
	verdichtetKopf  = []byte("FSRV0001") // nachverdichtetes Segment, gleiches Rahmenformat
	inhaltKopfBytes = []byte("FSRI0001") // ZIP-Antworten inhaltsgleich abgelegt (inhalt.go), gleiches Rahmenformat
	antwortKopf     = []byte("FSRA0001") // Antworten als Unterschied zur vorigen (antwort.go), Rahmen mit Form davor
)

type kopfArt int

const (
	kopfLive kopfArt = iota
	kopfVerdichtet
	kopfInhalt
	kopfAntwort
)

// laengeOffen steht im Rahmenkopf, solange ein Datensatz noch geschrieben wird.
const laengeOffen = math.MaxUint32

var castagnoli = crc32.MakeTable(crc32.Castagnoli)

// ErrAbgeschnitten meldet ein Segment, dessen letzter Datensatz unvollständig ist.
var ErrAbgeschnitten = errors.New("Segment endet mit einem unvollständigen oder beschädigten Datensatz (etwa nach einem Absturz beim Schreiben). Alle Datensätze davor sind gültig.")

// SegmentPfad liefert <wurzel>/<quelle>/<JJJJ>/<JJJJ-MM-TT>.seg für den UTC-Tag von tag.
func SegmentPfad(wurzel, quelle string, tag time.Time) string {
	tag = tag.UTC()
	return filepath.Join(wurzel, quelle, tag.Format("2006"), tag.Format(time.DateOnly)+".seg")
}

// pruefeKopf liest den Segmentkopf und meldet seine Art.
func pruefeKopf(r io.Reader, pfad string) (kopfArt, error) {
	kopf := make([]byte, len(segmentKopf))
	if _, err := io.ReadFull(r, kopf); err == nil {
		switch {
		case bytes.Equal(kopf, segmentKopf):
			return kopfLive, nil
		case bytes.Equal(kopf, verdichtetKopf):
			return kopfVerdichtet, nil
		case bytes.Equal(kopf, inhaltKopfBytes):
			return kopfInhalt, nil
		case bytes.Equal(kopf, antwortKopf):
			return kopfAntwort, nil
		}
	}
	return 0, fmt.Errorf("%s ist kein Segment von fahrtenschreiber (Kopf fehlt oder falsch). Datei prüfen; Segmente beginnen mit %q, %q, %q oder %q.", pfad, segmentKopf, verdichtetKopf, inhaltKopfBytes, antwortKopf)
}

// kopfArtVon liest die Art eines Segments aus seinem Kopf.
func kopfArtVon(pfad string) (kopfArt, error) {
	f, err := os.Open(pfad)
	if err != nil {
		return 0, fmt.Errorf("Segment %s lässt sich nicht öffnen: %w", pfad, err)
	}
	defer f.Close()
	return pruefeKopf(f, pfad)
}

type zaehler struct {
	w   io.Writer
	crc hash.Hash32
	n   int64
}

func (z *zaehler) Write(p []byte) (int, error) {
	n, err := z.w.Write(p)
	z.crc.Write(p[:n])
	z.n += int64(n)
	return n, err
}

// schreibeRahmenStrom hängt einen Rahmen an f an. inhalt schreibt den unkomprimierten Datensatz;
// er läuft durch den Kompressor direkt in die Datei. Länge und Prüfsumme werden danach im
// Rahmenkopf eingetragen. Bei einem Fehler wird f auf den vorigen Stand gekürzt.
func schreibeRahmenStrom(f *os.File, k *Kompressor, inhalt func(io.Writer) error) (int64, error) {
	start, err := f.Seek(0, io.SeekEnd)
	if err != nil {
		return 0, err
	}
	zurueck := func(e error) (int64, error) {
		f.Truncate(start)
		f.Seek(start, io.SeekStart)
		return 0, e
	}
	var kopf [8]byte
	binary.LittleEndian.PutUint32(kopf[:4], laengeOffen)
	if _, err := f.Write(kopf[:]); err != nil {
		return zurueck(err)
	}
	z := &zaehler{w: f, crc: crc32.New(castagnoli)}
	w := k.schreiberFuer(z)
	if err := inhalt(w); err != nil {
		w.Close()
		return zurueck(err)
	}
	if err := w.Close(); err != nil {
		return zurueck(err)
	}
	if z.n >= laengeOffen {
		return zurueck(fmt.Errorf("Datensatz belegt nach der Kompression %d Byte, ein Rahmen fasst höchstens %d Byte. abruf.max_antwort_groesse senken.", z.n, int64(laengeOffen)-1))
	}
	binary.LittleEndian.PutUint32(kopf[:4], uint32(z.n))
	binary.LittleEndian.PutUint32(kopf[4:], z.crc.Sum32())
	if _, err := f.WriteAt(kopf[:], start); err != nil {
		return zurueck(err)
	}
	return z.n + 8, nil
}

// leseRahmen liefert io.EOF am sauberen Ende und ErrAbgeschnitten bei unvollständigem,
// offenem oder beschädigtem Rahmen.
func leseRahmen(r *bufio.Reader) ([]byte, int64, error) {
	var kopf [8]byte
	if _, err := io.ReadFull(r, kopf[:]); err != nil {
		if errors.Is(err, io.EOF) {
			return nil, 0, io.EOF
		}
		return nil, 0, ErrAbgeschnitten
	}
	laenge := binary.LittleEndian.Uint32(kopf[:4])
	if laenge == laengeOffen {
		return nil, 0, ErrAbgeschnitten
	}
	rahmen := make([]byte, laenge)
	if _, err := io.ReadFull(r, rahmen); err != nil {
		return nil, 0, ErrAbgeschnitten
	}
	if crc32.Checksum(rahmen, castagnoli) != binary.LittleEndian.Uint32(kopf[4:]) {
		return nil, 0, ErrAbgeschnitten
	}
	return rahmen, 8 + int64(laenge), nil
}

// gueltigesEnde liefert die Position hinter dem letzten vollständigen Rahmen.
func gueltigesEnde(f *os.File) (int64, error) {
	if _, err := f.Seek(0, io.SeekStart); err != nil {
		return 0, err
	}
	r := bufio.NewReaderSize(f, 1<<20)
	if _, err := pruefeKopf(r, f.Name()); err != nil {
		return 0, err
	}
	pos := int64(len(segmentKopf))
	for {
		n, err := ueberspringeRahmen(r)
		if err != nil {
			return pos, nil
		}
		pos += n
	}
}

// ueberspringeRahmen prüft einen Rahmen beim Durchlesen, ohne ihn in den Speicher zu laden.
func ueberspringeRahmen(r *bufio.Reader) (int64, error) {
	var kopf [8]byte
	if _, err := io.ReadFull(r, kopf[:]); err != nil {
		if errors.Is(err, io.EOF) {
			return 0, io.EOF
		}
		return 0, ErrAbgeschnitten
	}
	laenge := binary.LittleEndian.Uint32(kopf[:4])
	if laenge == laengeOffen {
		return 0, ErrAbgeschnitten
	}
	pruef := crc32.New(castagnoli)
	if _, err := io.CopyN(pruef, r, int64(laenge)); err != nil {
		return 0, ErrAbgeschnitten
	}
	if pruef.Sum32() != binary.LittleEndian.Uint32(kopf[4:]) {
		return 0, ErrAbgeschnitten
	}
	return 8 + int64(laenge), nil
}
