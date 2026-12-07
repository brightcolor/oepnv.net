package rohspeicher

import (
	"bufio"
	"bytes"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"os"
	"time"
)

// Leser liest ein Segment von Anfang an und kann einem wachsenden Segment folgen.
// Naechster und NaechsterRoh nicht mischen.
type Leser struct {
	datei  *os.File
	art    kopfArt
	r      *bufio.Reader
	dek    *Dekompressor
	vorher map[string][][]byte
	pos    int64  // Position hinter dem letzten vollständig gelesenen Rahmen
	nr     uint64 // Zahl der vollständig gelesenen Datensätze

	// Teile eines Stroms werden nur gebraucht, solange der Sammler auf sie verweisen kann:
	// höchstens vollstand_abstand nach dem Beginn einer Kette (Datensatz ohne Verweise).
	abstand        time.Duration
	kette          map[string]time.Time
	seitAufraeumen int
	aufraeumenAlle int

	nurKopf      bool // Inhalt nicht wiederherstellen, keine Teile merken
	ohneVerweise bool // Teile nicht merken (Quelle wird stets als Vollstand geschrieben)

	// inhaltsgleich abgelegte ZIP-Antworten (inhalt.go)
	inhalt         InhaltLesen
	aufl           *aufloeser
	cache          map[string]inhaltCache
	ohneHerstellen bool // umgewandelte Datensätze roh liefern (Umwandeln, Auflösen)
	// Antwort-Abgleich (antwort.go): Inhalt der vorigen Antwort je Strom, Bezug der nächsten
	vorInhalt map[string][]byte

	// behalte: Nummern der Datensätze, auf die ein späterer verweist (nil: alle behalten). Spart bei großen
	// Antworten den Speicher der letzten Fassung je Strom (verweisZiele).
	behalte map[uint64]bool
}

// SetzeInhaltLesen legt fest, wie umgewandelte ZIP-Antworten wiederhergestellt werden (rohspeicher.inhalt_*).
func (l *Leser) SetzeInhaltLesen(o InhaltLesen) { l.inhalt = o }

// NurKopf lässt Naechster nur Zeit, Strom, Art, Status und Meta liefern, ohne Inhalt.
// Für Quellen, deren Inhalt nicht verarbeitet wird; spart Speicher und Rechenzeit.
func (l *Leser) NurKopf() { l.nurKopf = true }

// OhneVerweise lässt den Leser keine Teile für spätere Verweise merken. Nur für Quellen, deren
// Intervall mindestens rohspeicher.vollstand_abstand beträgt: Der Sammler schreibt sie stets als Vollstand.
func (l *Leser) OhneVerweise() { l.ohneVerweise = true }

// NaechsteGroesse liefert die Größe des nächsten Rahmens, ohne ihn zu lesen (io.EOF am Ende).
func (l *Leser) NaechsteGroesse() (uint32, error) {
	kopf, err := l.r.Peek(8)
	if err != nil {
		if errors.Is(err, io.EOF) && len(kopf) == 0 {
			return 0, io.EOF
		}
		return 0, ErrAbgeschnitten
	}
	return binary.LittleEndian.Uint32(kopf[:4]), nil
}

func OeffneSegment(pfad string, dek *Dekompressor) (*Leser, error) {
	f, err := os.Open(pfad)
	if err != nil {
		return nil, fmt.Errorf("Segment %s lässt sich nicht öffnen: %w", pfad, err)
	}
	r := bufio.NewReaderSize(f, 1<<20)
	art, err := pruefeKopf(r, pfad)
	if err != nil {
		f.Close()
		return nil, err
	}
	return &Leser{datei: f, art: art, vorInhalt: map[string][]byte{}, r: r, dek: dek, vorher: map[string][][]byte{}, kette: map[string]time.Time{}, aufraeumenAlle: 256, pos: int64(len(segmentKopf)),
		inhalt: InhaltLesenVorgabe}, nil
}

// VergesseNach lässt den Leser die Teile eines Stroms vergessen, sobald dessen Kette älter als
// abstand (rohspeicher.vollstand_abstand) ist. Spart Speicher bei großen, selten geänderten Strömen.
func (l *Leser) VergesseNach(abstand time.Duration) { l.abstand = abstand }

func (l *Leser) raeumeAuf(jetzt time.Time) {
	for s, beginn := range l.kette {
		if jetzt.Sub(beginn) > l.abstand {
			delete(l.kette, s)
			delete(l.vorher, s)
		}
	}
}

// Nummer liefert die Zahl der bisher vollständig gelesenen Datensätze.
func (l *Leser) Nummer() uint64 { return l.nr }

// Fortsetzen liest nach io.EOF oder ErrAbgeschnitten ab dem letzten vollständigen Datensatz weiter,
// etwa wenn der Sammler inzwischen weitergeschrieben hat.
func (l *Leser) Fortsetzen() error {
	if _, err := l.datei.Seek(l.pos, io.SeekStart); err != nil {
		return err
	}
	l.r.Reset(l.datei)
	return nil
}

// NaechsterRoh liefert den entpackten, noch kodierten Datensatz (Proben für das Wörterbuch). Im Antwort-Abgleich
// ist das der wiederhergestellte Datensatz, kodiert ohne Verweise.
func (l *Leser) NaechsterRoh() ([]byte, error) {
	if l.art == kopfAntwort {
		d, teile, err := l.naechsterAntwort()
		if err != nil {
			return nil, err
		}
		var b bytes.Buffer
		if _, _, _, err := kodiereNach(&b, d, teile, nil); err != nil {
			return nil, err
		}
		return b.Bytes(), nil
	}
	rahmen, n, err := leseRahmen(l.r)
	if err != nil {
		return nil, err
	}
	roh, err := l.dek.Entpacke(rahmen)
	if err != nil {
		return nil, fmt.Errorf("Datensatz lässt sich nicht entpacken: %w. Fehlt das passende Wörterbuch in rohspeicher.woerterbuch_pfad?", err)
	}
	l.pos += n
	l.nr++
	return roh, nil
}

// Naechster liefert den nächsten Datensatz mit vollständig wiederhergestelltem Inhalt.
func (l *Leser) Naechster() (Datensatz, error) {
	d, teile, err := l.NaechsterTeile()
	if err == nil && teile != nil {
		d.Inhalt = Verbinde(teile)
	}
	return d, err
}

// Verbinde setzt die Teile eines Datensatzes zum Inhalt zusammen.
func Verbinde(teile [][]byte) []byte {
	if len(teile) == 1 {
		return teile[0]
	}
	return bytes.Join(teile, nil)
}

// NaechsterTeile liefert den nächsten Datensatz ohne Inhalt, dafür seine Teile. Wer den Inhalt nur
// manchmal braucht (Überspringen im Verarbeiter), spart das Zusammensetzen; Verbinde holt es nach.
func (l *Leser) NaechsterTeile() (Datensatz, [][]byte, error) {
	if l.art == kopfAntwort {
		d, teile, err := l.naechsterAntwort()
		if err == nil && teile == nil && !l.nurKopf {
			teile = [][]byte{}
		}
		return d, teile, err
	}
	roh, err := l.NaechsterRoh()
	if err != nil {
		return Datensatz{}, nil, err
	}
	if l.nurKopf {
		d, err := dekodiereKopf(roh)
		if !l.ohneHerstellen {
			ohneMarke(&d)
		}
		return d, nil, err
	}
	// Teile, die der Leser für Verweise aufhebt, bekommen eigenen Speicher; sonst hielte jedes noch
	// gebrauchte Teil den ganzen entpackten Puffer seines Datensatzes fest (am 06.10.2026 über 1 GB).
	d, teile, verweise, err := dekodiereMitVerweisen(roh, func(s string) [][]byte { return l.vorher[s] }, !l.ohneVerweise)
	if err != nil {
		return Datensatz{}, nil, err
	}
	if d.Art == ArtAntwort && !l.ohneVerweise {
		if l.behalte != nil && !l.behalte[l.nr] {
			delete(l.vorher, d.Strom)
		} else {
			l.vorher[d.Strom] = teile
		}
		if verweise == 0 {
			l.kette[d.Strom] = d.Zeit
		}
		if l.abstand > 0 {
			if l.seitAufraeumen++; l.seitAufraeumen >= l.aufraeumenAlle {
				l.seitAufraeumen = 0
				l.raeumeAuf(d.Zeit)
			}
		}
	}
	if d.Art == ArtAntwort && d.Meta[inhaltMarke] != "" && !l.ohneHerstellen {
		if l.aufl == nil {
			l.aufl = neuerAufloeser(l.datei.Name(), l.dek, l.inhalt)
		}
		if l.cache == nil {
			l.cache = map[string]inhaltCache{}
		}
		d.Inhalt = Verbinde(teile)
		b, err := l.aufl.stelleHer(d, l.cache)
		if err != nil {
			return Datensatz{}, nil, fmt.Errorf("Datensatz von %s um %s lässt sich nicht wiederherstellen: %w", d.Strom, d.Zeit.Format(time.RFC3339), err)
		}
		d.Inhalt = nil
		ohneMarke(&d)
		teile = [][]byte{b}
	}
	if teile == nil {
		teile = [][]byte{}
	}
	return d, teile, nil
}

// ohneMarke entfernt die Marke umgewandelter Datensätze aus Meta; ohne weitere Einträge ist Meta wieder nil.
func ohneMarke(d *Datensatz) {
	if _, ok := d.Meta[inhaltMarke]; !ok {
		return
	}
	delete(d.Meta, inhaltMarke)
	if len(d.Meta) == 0 {
		d.Meta = nil
	}
}

// Rest liefert die Bytes hinter dem letzten vollständig gelesenen Datensatz.
func (l *Leser) Rest() (int64, error) {
	info, err := l.datei.Stat()
	if err != nil {
		return 0, err
	}
	return info.Size() - l.pos, nil
}

func (l *Leser) Schliesse() error { return l.datei.Close() }

// verweisZiele liefert die Nummern (ab 1, wie Nummer) der Antworten eines Segments, auf deren Teile ein späterer
// Datensatz desselben Stroms verweist. Liest nur Köpfe und Teilcodes, ohne Inhalte zusammenzusetzen.
func verweisZiele(pfad string, dek *Dekompressor) (map[uint64]bool, error) {
	f, err := os.Open(pfad)
	if err != nil {
		return nil, fmt.Errorf("Segment %s lässt sich nicht öffnen: %w", pfad, err)
	}
	defer f.Close()
	r := bufio.NewReaderSize(f, 1<<20)
	if _, err := pruefeKopf(r, pfad); err != nil {
		return nil, err
	}
	ziele := map[uint64]bool{}
	letzte := map[string]uint64{}
	for nr := uint64(1); ; nr++ {
		rahmen, _, err := leseRahmen(r)
		if err != nil {
			return ziele, nil
		}
		roh, err := dek.Entpacke(rahmen)
		if err != nil {
			return nil, err
		}
		d, err := dekodiereKopf(roh)
		if err != nil {
			return nil, err
		}
		if d.Art != ArtAntwort {
			continue
		}
		if verweistZurueck(roh) {
			ziele[letzte[d.Strom]] = true
		}
		letzte[d.Strom] = nr
	}
}

// verweistZurueck meldet, ob ein kodierter Datensatz Teile seines Vorgängers nutzt.
func verweistZurueck(b []byte) bool {
	r := &leseHilfe{b: b}
	r.byte()
	r.varint()
	r.bytes()
	r.byte()
	r.uvarint()
	for n := r.uvarint(); n > 0 && r.err == nil; n-- {
		r.bytes()
		r.bytes()
	}
	for n := r.uvarint(); n > 0 && r.err == nil; n-- {
		if code := r.uvarint(); code != 0 {
			return true
		}
		r.bytes()
	}
	return false
}

// NurVerweisZiele lässt den Leser nur die Datensätze für Verweise merken, auf die später wirklich verwiesen
// wird (Vorlauf über das Segment). Für Segmente mit großen Antworten, die meist vollständig gespeichert sind.
func (l *Leser) NurVerweisZiele() error {
	if l.art == kopfAntwort { // ohne Verweise auf Teile
		l.behalte = map[uint64]bool{}
		return nil
	}
	z, err := verweisZiele(l.datei.Name(), l.dek)
	if err != nil {
		return err
	}
	l.behalte = z
	return nil
}

// naechsterAntwort liest einen Rahmen eines Segments im Antwort-Abgleich (antwort.go). Mit NurKopf bleibt der
// Inhalt gepackt; der Leser braucht ihn dann nie, auch nicht als Bezug.
func (l *Leser) naechsterAntwort() (Datensatz, [][]byte, error) {
	rahmen, n, err := leseRahmen(l.r)
	if err != nil {
		return Datensatz{}, nil, err
	}
	if len(rahmen) == 0 {
		return Datensatz{}, nil, errors.New("Rahmen im Antwort-Abgleich ist leer. Das Segment ist beschädigt.")
	}
	var d Datensatz
	var teile [][]byte
	switch rahmen[0] {
	case formGewoehnlich:
		roh, err := l.dek.Entpacke(rahmen[1:])
		if err != nil {
			return Datensatz{}, nil, fmt.Errorf("Datensatz lässt sich nicht entpacken: %w", err)
		}
		if l.nurKopf {
			d, err = dekodiereKopf(roh)
		} else {
			d, teile, err = dekodiere(roh, func(string) [][]byte { return nil })
		}
		if err != nil {
			return Datensatz{}, nil, err
		}
	case formAntwort:
		r := &leseHilfe{b: rahmen[1:]}
		kopf := r.bytes()
		if r.err != nil {
			return Datensatz{}, nil, fmt.Errorf("Kopf einer Antwort im Antwort-Abgleich ist beschädigt: %w", r.err)
		}
		if d, err = dekodiereKopf(kopf); err != nil {
			return Datensatz{}, nil, err
		}
		if !l.nurKopf {
			inhalt, err := entpackeGegen(r.b, l.vorInhalt[d.Strom], l.dek.antwortFenster)
			if err != nil {
				return Datensatz{}, nil, fmt.Errorf("Antwort von %s um %s lässt sich nicht entpacken: %w. Das Segment muss von Anfang an gelesen werden; rohspeicher.antwort_fenster_mib prüfen.",
					d.Strom, d.Zeit.Format(time.RFC3339), err)
			}
			l.vorInhalt[d.Strom] = inhalt
			teile = [][]byte{inhalt}
		}
	default:
		return Datensatz{}, nil, fmt.Errorf("Rahmen im Antwort-Abgleich hat die unbekannte Form %d. Neuere Programmversion verwenden.", rahmen[0])
	}
	l.pos += n
	l.nr++
	return d, teile, nil
}
