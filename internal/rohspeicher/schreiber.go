package rohspeicher

import (
	"fmt"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"sync"
	"time"
)

// SchreiberOptionen beschreibt einen Schreiber für eine Quelle.
type SchreiberOptionen struct {
	Wurzel           string        // rohspeicher.pfad
	Quelle           string        // Name der Quelle, wird Verzeichnisname
	Zerlegung        string        // keiner, protobuf, iris-xml, zip
	VollstandAbstand time.Duration // rohspeicher.vollstand_abstand
	Kompressor       *Kompressor
	Log              *slog.Logger
}

type stromZustand struct {
	index map[teilHash]int
	seit  time.Time
}

// Schreiber legt Datensätze einer Quelle in Tagessegmenten ab. Jeder Datensatz ist nach Schreibe() auf dem Datenträger.
type Schreiber struct {
	o       SchreiberOptionen
	mu      sync.Mutex
	datei   *os.File
	tag     string
	stroeme map[string]*stromZustand
}

func NeuerSchreiber(o SchreiberOptionen) (*Schreiber, error) {
	if o.Kompressor == nil {
		return nil, fmt.Errorf("Schreiber für %s braucht einen Kompressor", o.Quelle)
	}
	if o.Log == nil {
		o.Log = slog.Default()
	}
	return &Schreiber{o: o}, nil
}

// Schreibe legt d ab. Rotiert nur vorwärts: ein Datensatz mit älterem Tag landet im aktuellen Segment.
func (s *Schreiber) Schreibe(d Datensatz) (Statistik, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	d.Zeit = d.Zeit.UTC()
	if err := s.oeffneFuer(d.Zeit); err != nil {
		return Statistik{}, err
	}

	// Nur Antworten nehmen am Abgleich teil; andere Arten speichern ihren Inhalt vollständig.
	teile := Zerlege("keiner", d.Inhalt)
	var (
		index map[teilHash]int
		z     *stromZustand
	)
	if d.Art == ArtAntwort {
		z = s.stroeme[d.Strom]
		if z == nil || d.Zeit.Sub(z.seit) >= s.o.VollstandAbstand {
			z = &stromZustand{index: map[teilHash]int{}, seit: d.Zeit}
			s.stroeme[d.Strom] = z
		}
		teile, index = Zerlege(s.o.Zerlegung, d.Inhalt), z.index
	}

	var (
		hashes       []teilHash
		neu, bekannt int
	)
	gespeichert, err := schreibeRahmenStrom(s.datei, s.o.Kompressor, func(w io.Writer) (err error) {
		hashes, neu, bekannt, err = kodiereNach(w, d, teile, index)
		return err
	})
	if err != nil {
		return Statistik{}, fmt.Errorf("Rohspeicher %s: Schreiben fehlgeschlagen: %w. Freien Platz und Rechte von rohspeicher.pfad prüfen.", s.o.Quelle, err)
	}
	if err := s.datei.Sync(); err != nil {
		return Statistik{}, fmt.Errorf("Rohspeicher %s: Sichern auf den Datenträger fehlgeschlagen: %w. Zustand des Datenträgers prüfen.", s.o.Quelle, err)
	}
	if z != nil {
		z.index = make(map[teilHash]int, len(hashes))
		for i, h := range hashes {
			z.index[h] = i
		}
	}
	return Statistik{RohBytes: len(d.Inhalt), GespeichertBytes: int(gespeichert), NeueTeile: neu, BekannteTeile: bekannt}, nil
}

func (s *Schreiber) oeffneFuer(t time.Time) error {
	tag := t.Format(time.DateOnly)
	if s.datei != nil && tag <= s.tag {
		return nil
	}
	if err := s.schliesseDatei(); err != nil {
		return err
	}
	pfad := SegmentPfad(s.o.Wurzel, s.o.Quelle, t)
	if err := os.MkdirAll(filepath.Dir(pfad), 0o755); err != nil {
		return fmt.Errorf("Verzeichnis %s lässt sich nicht anlegen: %w. Rechte und freien Platz von rohspeicher.pfad prüfen.", filepath.Dir(pfad), err)
	}
	f, err := os.OpenFile(pfad, os.O_RDWR|os.O_CREATE, 0o644)
	if err != nil {
		return fmt.Errorf("Segment %s lässt sich nicht öffnen: %w. Rechte von rohspeicher.pfad prüfen.", pfad, err)
	}
	info, err := f.Stat()
	if err != nil {
		f.Close()
		return err
	}
	if info.Size() < int64(len(segmentKopf)) {
		if err := f.Truncate(0); err != nil {
			f.Close()
			return err
		}
		if _, err := f.WriteAt(segmentKopf, 0); err != nil {
			f.Close()
			return err
		}
	} else {
		ende, err := gueltigesEnde(f)
		if err != nil {
			f.Close()
			return err
		}
		if ende < info.Size() {
			s.o.Log.Warn("Unvollständigen letzten Datensatz abgeschnitten (Abbruch beim vorigen Schreiben). Alle vollständigen Datensätze bleiben erhalten.",
				"segment", pfad, "abgeschnitten_bytes", info.Size()-ende)
			if err := f.Truncate(ende); err != nil {
				f.Close()
				return err
			}
		}
	}
	if _, err := f.Seek(0, io.SeekEnd); err != nil {
		f.Close()
		return err
	}
	s.datei, s.tag, s.stroeme = f, tag, map[string]*stromZustand{}
	return nil
}

func (s *Schreiber) schliesseDatei() error {
	if s.datei == nil {
		return nil
	}
	err := s.datei.Sync()
	if e := s.datei.Close(); err == nil {
		err = e
	}
	s.datei = nil
	return err
}

// Schliesse sichert und schließt das offene Segment.
func (s *Schreiber) Schliesse() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.schliesseDatei()
}
