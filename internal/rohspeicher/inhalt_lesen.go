package rohspeicher

import (
	"archive/zip"
	"bufio"
	"bytes"
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"time"

	"github.com/klauspost/compress/flate"
	"github.com/klauspost/compress/zstd"
)

// InhaltLesen steuert das Wiederherstellen umgewandelter ZIP-Antworten.
type InhaltLesen struct {
	ZipStufe   int // deflate-Stufe des wiederhergestellten ZIP (0 = ungepackt), rohspeicher.inhalt_zip_stufe
	FensterMiB int // größtes zstd-Fenster beim Entpacken, rohspeicher.inhalt_fenster_mib
	MaxKette   int // höchstens so viele Fassungen hintereinander, Schutz vor beschädigten Verweisen
}

// InhaltLesenVorgabe gilt, solange ein Leser nichts anderes gesetzt bekommt (Werkzeuge ohne Einstellungen).
var InhaltLesenVorgabe = InhaltLesen{ZipStufe: 1, FensterMiB: 32, MaxKette: 400}

// segmentEintrag merkt sich, wo eine Fassung eines Stroms im Segment steht.
type segmentEintrag struct {
	pos            int64 // Beginn des Rahmens
	selbststaendig bool  // ohne Verweise auf vorige Datensätze
}

type segmentIndex struct {
	pfad  string
	fass  map[string]map[[32]byte]segmentEintrag // Strom → SHA-256 → erste eigenständige Fassung
	erste map[string][32]byte                    // Strom → SHA-256 der ersten Antwort
}

// aufloeser findet Fassungen in den Segmenten einer Quelle und baut sie zusammen.
type aufloeser struct {
	quelleDir string            // <wurzel>/<quelle>
	ersatz    map[string]string // Tag → anderer Pfad (Prüfung einer umgewandelten Zwischendatei)
	dek       *Dekompressor
	o         InhaltLesen
	index     map[string]*segmentIndex
}

func neuerAufloeser(segmentPfad string, dek *Dekompressor, o InhaltLesen) *aufloeser {
	return &aufloeser{quelleDir: filepath.Dir(filepath.Dir(segmentPfad)), dek: dek, o: o, index: map[string]*segmentIndex{}, ersatz: map[string]string{}}
}

func (a *aufloeser) pfad(tag string) string {
	if p, ok := a.ersatz[tag]; ok {
		return p
	}
	return filepath.Join(a.quelleDir, tag[:4], tag+".seg")
}

// segment liest einmal je Tag, welche Fassungen wo stehen (umgewandelte: aus dem Kopf; andere: SHA-256 des Inhalts).
func (a *aufloeser) segment(tag string) (*segmentIndex, error) {
	if x := a.index[tag]; x != nil {
		return x, nil
	}
	if len(tag) != 10 {
		return nil, fmt.Errorf("Verweis auf den Tag %q ist ungültig", tag)
	}
	p := a.pfad(tag)
	f, err := os.Open(p)
	if err != nil {
		return nil, fmt.Errorf("Segment %s für einen Verweis fehlt: %w. Ohne dieses Segment lassen sich frühere Tage dieser Quelle nicht wiederherstellen.", p, err)
	}
	defer f.Close()
	r := bufio.NewReaderSize(f, 1<<20)
	if _, err := pruefeKopf(r, p); err != nil {
		return nil, err
	}
	x := &segmentIndex{pfad: p, fass: map[string]map[[32]byte]segmentEintrag{}, erste: map[string][32]byte{}}
	pos := int64(len(segmentKopf))
	vorher := map[string][][]byte{}
	ziele, err := verweisZiele(p, a.dek)
	if err != nil {
		return nil, err
	}
	for nr := uint64(1); ; nr++ {
		rahmen, n, err := leseRahmen(r)
		if err != nil {
			break // Ende oder unvollständiger letzter Datensatz (laufendes Segment)
		}
		roh, err := a.dek.Entpacke(rahmen)
		if err != nil {
			return nil, err
		}
		d, teile, verweise, err := dekodiereMitVerweisen(roh, func(s string) [][]byte { return vorher[s] }, true)
		if err != nil {
			return nil, fmt.Errorf("%s: %w", p, err)
		}
		if d.Art == ArtAntwort {
			if ziele[nr] {
				vorher[d.Strom] = teile
			} else {
				delete(vorher, d.Strom)
			}
			var sha [32]byte
			eigen, gleich := verweise == 0, false
			if d.Meta[inhaltMarke] != "" {
				k, err := dekodiereInhalt(Verbinde(teile))
				if err != nil {
					return nil, fmt.Errorf("%s: %w", p, err)
				}
				sha, gleich = k.SHA, k.Art == inhaltGleich
			} else {
				sha = sha256.Sum256(Verbinde(teile))
			}
			if _, ok := x.erste[d.Strom]; !ok {
				x.erste[d.Strom] = sha
			}
			if x.fass[d.Strom] == nil {
				x.fass[d.Strom] = map[[32]byte]segmentEintrag{}
			}
			// erste Fassung je SHA; eine ohne Verweise auf vorige Datensätze ist schneller zu lesen
			if alt, ok := x.fass[d.Strom][sha]; !gleich && (!ok || (!alt.selbststaendig && eigen)) {
				x.fass[d.Strom][sha] = segmentEintrag{pos: pos, selbststaendig: eigen}
			}
		}
		pos += n
	}
	a.index[tag] = x
	return x, nil
}

// datensatz liest den Datensatz einer Fassung: direkt an seiner Stelle, sonst durch Lesen ab Segmentbeginn.
func (a *aufloeser) datensatz(tag, strom string, sha [32]byte) (Datensatz, error) {
	x, err := a.segment(tag)
	if err != nil {
		return Datensatz{}, err
	}
	e, ok := x.fass[strom][sha]
	if !ok {
		return Datensatz{}, fmt.Errorf("Segment %s enthält die Fassung %x von %s nicht. Das Segment wurde verändert oder ist beschädigt.", x.pfad, sha[:6], strom)
	}
	f, err := os.Open(x.pfad)
	if err != nil {
		return Datensatz{}, err
	}
	defer f.Close()
	if _, err := f.Seek(e.pos, io.SeekStart); err != nil {
		return Datensatz{}, err
	}
	r := bufio.NewReaderSize(f, 1<<20)
	if e.selbststaendig {
		rahmen, _, err := leseRahmen(r)
		if err != nil {
			return Datensatz{}, fmt.Errorf("%s an Stelle %d: %w", x.pfad, e.pos, err)
		}
		roh, err := a.dek.Entpacke(rahmen)
		if err != nil {
			return Datensatz{}, err
		}
		d, teile, err := dekodiere(roh, func(string) [][]byte { return nil })
		if err != nil {
			return Datensatz{}, err
		}
		d.Inhalt = Verbinde(teile)
		return d, nil
	}
	// mit Verweisen auf vorige Datensätze: von vorn lesen
	l, err := OeffneSegment(x.pfad, a.dek)
	if err != nil {
		return Datensatz{}, err
	}
	defer l.Schliesse()
	l.ohneHerstellen = true
	if err := l.NurVerweisZiele(); err != nil {
		return Datensatz{}, err
	}
	for {
		start := l.pos
		d, err := l.Naechster()
		if err != nil {
			return Datensatz{}, fmt.Errorf("%s: Fassung nicht gefunden: %w", x.pfad, err)
		}
		if start == e.pos {
			return d, nil
		}
	}
}

// fassung ist eine Fassung eines ZIP: Original oder umgewandelt mit Bezug.
type fassung struct {
	zr    *zip.Reader
	k     *inhaltKopf
	bezug *fassung
}

func (a *aufloeser) fassung(tag, strom string, sha [32]byte, tiefe int) (*fassung, error) {
	if tiefe > a.o.MaxKette {
		return nil, fmt.Errorf("Kette der Verweise von %s ist länger als %d Fassungen. Das Segment ist beschädigt.", strom, a.o.MaxKette)
	}
	d, err := a.datensatz(tag, strom, sha)
	if err != nil {
		return nil, err
	}
	return a.fassungAus(d, tiefe)
}

func (a *aufloeser) fassungAus(d Datensatz, tiefe int) (*fassung, error) {
	if d.Meta[inhaltMarke] == "" {
		zr, err := zip.NewReader(bytes.NewReader(d.Inhalt), int64(len(d.Inhalt)))
		if err != nil {
			return nil, fmt.Errorf("Bezugsfassung von %s ist kein lesbares ZIP: %w", d.Strom, err)
		}
		return &fassung{zr: zr}, nil
	}
	k, err := dekodiereInhalt(d.Inhalt)
	if err != nil {
		return nil, err
	}
	v := &fassung{k: k}
	switch k.Art {
	case inhaltGleich:
		return a.fassung(k.BezugTag, d.Strom, k.BezugSHA, tiefe+1)
	case inhaltDelta:
		if v.bezug, err = a.fassung(k.BezugTag, d.Strom, k.BezugSHA, tiefe+1); err != nil {
			return nil, err
		}
	}
	return v, nil
}

// zeilen öffnet eine Datei der Fassung als Zeilenfolge. schliessen gibt Entpacker frei.
func (a *aufloeser) zeilen(v *fassung, name string, schliessen *[]func()) (zeilenLeser, error) {
	if v.zr != nil {
		for _, f := range v.zr.File {
			if f.Name == name {
				rc, err := f.Open()
				if err != nil {
					return nil, err
				}
				*schliessen = append(*schliessen, func() { rc.Close() })
				z := neueZeilen(rc)
				return z, nil
			}
		}
		return nil, fmt.Errorf("Bezugsfassung enthält %s nicht", name)
	}
	for i := range v.k.Dateien {
		d := &v.k.Dateien[i]
		if d.Name != name {
			continue
		}
		text, err := a.entpacker(d.Text, schliessen)
		if err != nil {
			return nil, err
		}
		var z zeilenLeser = neueZeilen(text)
		if d.Form == formDelta {
			if v.bezug == nil {
				return nil, fmt.Errorf("%s verweist auf eine Bezugsfassung, die fehlt", name)
			}
			bz, err := a.zeilen(v.bezug, name, schliessen)
			if err != nil {
				return nil, err
			}
			befehle, err := a.entpacker(d.Befehle, schliessen)
			if err != nil {
				return nil, err
			}
			z = &deltaZeilen{bezug: bz, befehle: bufio.NewReader(befehle), text: neueZeilen(text)}
		}
		return neuePruefung(z, d), nil
	}
	return nil, fmt.Errorf("Fassung enthält %s nicht", name)
}

func (a *aufloeser) entpacker(b []byte, schliessen *[]func()) (io.Reader, error) {
	if len(b) == 0 {
		return bytes.NewReader(nil), nil
	}
	dec, err := zstd.NewReader(bytes.NewReader(b), zstd.WithDecoderConcurrency(1), zstd.WithDecoderLowmem(true),
		zstd.WithDecoderMaxWindow(uint64(a.o.FensterMiB)<<20))
	if err != nil {
		return nil, err
	}
	*schliessen = append(*schliessen, dec.Close)
	return dec, nil
}

// baueZip stellt das ZIP einer umgewandelten Fassung wieder her und prüft jede Datei gegen das Original.
func (a *aufloeser) baueZip(v *fassung) ([]byte, error) {
	var puffer bytes.Buffer
	zw := zip.NewWriter(&puffer)
	stufe := a.o.ZipStufe
	zw.RegisterCompressor(zip.Deflate, func(w io.Writer) (io.WriteCloser, error) { return flate.NewWriter(w, stufe) })
	if err := zw.SetComment(v.k.Kommentar); err != nil {
		return nil, err
	}
	for i := range v.k.Dateien {
		d := &v.k.Dateien[i]
		methode := zip.Store
		if d.Methode != zip.Store && stufe > 0 {
			methode = zip.Deflate
		}
		// Modified bleibt leer: dann übernimmt der Packer die Zeitfelder und Zusatzfelder des Originals unverändert
		w, err := zw.CreateHeader(&zip.FileHeader{Name: d.Name, Comment: d.Kommentar, ModifiedTime: d.DOSZeit, ModifiedDate: d.DOSDatum,
			Extra: d.Extra, ExternalAttrs: d.Attribute, Method: methode})
		if err != nil {
			return nil, err
		}
		var schliessen []func()
		z, err := a.zeilen(v, d.Name, &schliessen)
		if err == nil {
			for {
				s, e := z.Zeile()
				if e == io.EOF {
					break
				}
				if e != nil {
					err = e
					break
				}
				if _, e := w.Write(s); e != nil {
					err = e
					break
				}
			}
		}
		for _, f := range schliessen {
			f()
		}
		if err != nil {
			return nil, fmt.Errorf("%s lässt sich nicht wiederherstellen: %w", d.Name, err)
		}
	}
	if err := zw.Close(); err != nil {
		return nil, err
	}
	return puffer.Bytes(), nil
}

// stelleHer liefert den Inhalt eines umgewandelten Datensatzes als ZIP. cache hält je Strom die zuletzt
// hergestellte Fassung; gleiche Fassungen im Segment kommen von dort.
func (a *aufloeser) stelleHer(d Datensatz, cache map[string]inhaltCache) ([]byte, error) {
	k, err := dekodiereInhalt(d.Inhalt)
	if err != nil {
		return nil, err
	}
	if c, ok := cache[d.Strom]; ok && c.sha == k.SHA {
		return c.zip, nil
	}
	v, err := a.fassungAus(d, 0)
	if err != nil {
		return nil, err
	}
	var b []byte
	if v.zr != nil {
		// gleich zu einem Original: dessen Bytes
		e, err := a.datensatz(k.BezugTag, d.Strom, k.BezugSHA)
		if err != nil {
			return nil, err
		}
		b = e.Inhalt
	} else if b, err = a.baueZip(v); err != nil {
		return nil, err
	}
	clear(cache) // höchstens eine Fassung im Speicher halten
	cache[d.Strom] = inhaltCache{sha: k.SHA, zip: b}
	return b, nil
}

type inhaltCache struct {
	sha [32]byte
	zip []byte
}

// ErrSchonAbgelegt meldet ein Segment, das bereits inhaltsgleich abgelegt ist.
var ErrSchonAbgelegt = errors.New("Segment ist bereits inhaltsgleich abgelegt")

// tagNummer zählt Tage seit 1970-01-01 (UTC).
func tagNummer(t time.Time) int64 { return t.UTC().Unix() / 86400 }
