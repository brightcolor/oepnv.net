package rohspeicher

import (
	"bufio"
	"bytes"
	"errors"
	"fmt"
	"io"
	"os"
)

// ErrSchonVerdichtet meldet ein Segment, das bereits nachverdichtet ist.
var ErrSchonVerdichtet = errors.New("Segment ist bereits nachverdichtet")

// Verdichte packt alle Datensätze eines abgeschlossenen Segments mit komp neu. Das Ergebnis
// entsteht in <pfad>.neu, wird Datensatz für Datensatz gegen das Original geprüft und ersetzt
// es erst danach. Bei jedem Fehler bleibt das Original unverändert.
func Verdichte(pfad string, dek *Dekompressor, komp *Kompressor) (vorher, nachher int64, err error) {
	quelle, err := os.Open(pfad)
	if err != nil {
		return 0, 0, fmt.Errorf("Segment %s lässt sich nicht öffnen: %w", pfad, err)
	}
	defer quelle.Close()
	r := bufio.NewReaderSize(quelle, 1<<20)
	art, err := pruefeKopf(r, pfad)
	if err != nil {
		return 0, 0, err
	}
	if art != kopfLive {
		return 0, 0, ErrSchonVerdichtet
	}

	neuPfad := pfad + ".neu"
	ziel, err := os.OpenFile(neuPfad, os.O_RDWR|os.O_CREATE|os.O_TRUNC, 0o644)
	if err != nil {
		return 0, 0, fmt.Errorf("Zwischendatei %s lässt sich nicht anlegen: %w. Freien Platz und Rechte prüfen.", neuPfad, err)
	}
	abbruch := func(e error) (int64, int64, error) {
		ziel.Close()
		os.Remove(neuPfad)
		return 0, 0, fmt.Errorf("Nachverdichten von %s abgebrochen, das Segment bleibt unverändert: %w", pfad, e)
	}
	if _, err := ziel.Write(verdichtetKopf); err != nil {
		return abbruch(err)
	}
	for {
		rahmen, _, err := leseRahmen(r)
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return abbruch(err)
		}
		roh, err := dek.Entpacke(rahmen)
		if err != nil {
			return abbruch(err)
		}
		pos, err := ziel.Seek(0, io.SeekEnd)
		if err != nil {
			return abbruch(err)
		}
		n, err := schreibeRahmenStrom(ziel, komp, func(w io.Writer) error { _, e := w.Write(roh); return e })
		if err != nil {
			return abbruch(err)
		}
		// Je Datensatz bleibt die kleinere Fassung: ist die neue nicht kleiner, kommt der alte Rahmen unverändert.
		if n-8 >= int64(len(rahmen)) {
			if err := ziel.Truncate(pos); err != nil {
				return abbruch(err)
			}
			if _, err := schreibeRahmenStrom(ziel, &Kompressor{}, func(w io.Writer) error { _, e := w.Write(rahmen); return e }); err != nil {
				return abbruch(err)
			}
		}
	}
	if err := ziel.Sync(); err != nil {
		return abbruch(err)
	}
	if err := vergleiche(pfad, neuPfad, dek); err != nil {
		return abbruch(fmt.Errorf("Prüfung fehlgeschlagen: %w", err))
	}
	infoAlt, err := quelle.Stat()
	if err != nil {
		return abbruch(err)
	}
	infoNeu, err := ziel.Stat()
	if err != nil {
		return abbruch(err)
	}
	ziel.Close()
	quelle.Close()
	if err := os.Rename(neuPfad, pfad); err != nil {
		os.Remove(neuPfad)
		return 0, 0, fmt.Errorf("Nachverdichtetes Segment lässt sich nicht an die Stelle von %s setzen: %w. Das Original bleibt unverändert.", pfad, err)
	}
	return infoAlt.Size(), infoNeu.Size(), nil
}

// vergleiche prüft, ob zwei Segmente dieselben Datensätze in derselben Reihenfolge enthalten.
func vergleiche(a, b string, dek *Dekompressor) error {
	la, err := OeffneSegment(a, dek)
	if err != nil {
		return err
	}
	defer la.Schliesse()
	lb, err := OeffneSegment(b, dek)
	if err != nil {
		return err
	}
	defer lb.Schliesse()
	for i := 0; ; i++ {
		ra, ea := la.NaechsterRoh()
		rb, eb := lb.NaechsterRoh()
		if errors.Is(ea, io.EOF) && errors.Is(eb, io.EOF) {
			return nil
		}
		if ea != nil || eb != nil {
			return fmt.Errorf("Datensatz %d: Original %v, neu %v", i, ea, eb)
		}
		if !bytes.Equal(ra, rb) {
			return fmt.Errorf("Datensatz %d weicht ab", i)
		}
	}
}
