package abfrage

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
)

func schreibe(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}

func fehlerAntwort(w http.ResponseWriter, err error) {
	var fe *Fehler
	if !errors.As(err, &fe) {
		fe = &Fehler{Text: "Die Frage ließ sich nicht beantworten. Später erneut versuchen.", Art: "intern"}
	}
	status := map[string]int{"eingabe": http.StatusBadRequest, "belegt": http.StatusServiceUnavailable, "grenze": http.StatusUnprocessableEntity, "datenbank": http.StatusBadGateway}[fe.Art]
	if status == 0 {
		status = http.StatusInternalServerError
	}
	schreibe(w, status, map[string]string{"fehler": fe.Text, "art": fe.Art})
}

// musterRoute nimmt eine Musterfrage an und antwortet mit dem Ergebnis von f als JSON.
func musterRoute[T any](f func(context.Context, Musterfrage) (T, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var mf Musterfrage
		if err := json.NewDecoder(io.LimitReader(r.Body, 16<<10)).Decode(&mf); err != nil {
			fehlerAntwort(w, eingabe("Die Anfrage ist kein lesbares JSON. Seite neu laden und erneut versuchen."))
			return
		}
		a, err := f(r.Context(), mf)
		if err != nil {
			fehlerAntwort(w, err)
			return
		}
		schreibe(w, http.StatusOK, a)
	}
}

// leihRoute liest eine Leihfrage und antwortet mit dem Ergebnis von f.
func leihRoute[T any](f func(context.Context, Leihfrage) (T, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var lf Leihfrage
		if err := json.NewDecoder(io.LimitReader(r.Body, 4<<10)).Decode(&lf); err != nil {
			fehlerAntwort(w, eingabe("Die Anfrage ist kein lesbares JSON. Seite neu laden und erneut versuchen."))
			return
		}
		a, err := f(r.Context(), lf)
		if err != nil {
			fehlerAntwort(w, err)
			return
		}
		schreibe(w, http.StatusOK, a)
	}
}

// Routen hängt die Schnittstelle des Editors an: Verzeichnis, Vorschläge, Abfrage, Muster.
func (d *Dienst) Routen(mux *http.ServeMux) {
	d.teilenRouten(mux)
	mux.HandleFunc("POST /muster/ursachen", musterRoute(d.Ursachen))
	mux.HandleFunc("POST /muster/entstehung", musterRoute(d.Entstehung))
	mux.HandleFunc("POST /muster/puffer", musterRoute(d.PufferAm))
	mux.HandleFunc("POST /muster/linienverlauf", musterRoute(d.Linienverlauf))
	mux.HandleFunc("POST /muster/anlagen", musterRoute(d.AnlagenIm))
	mux.HandleFunc("POST /muster/bahnsteige", musterRoute(d.BahnsteigeAm))
	mux.HandleFunc("POST /muster/gleiswechsel", musterRoute(d.GleiswechselIm))
	mux.HandleFunc("POST /muster/leihfahrzeuge/punkt", leihRoute(d.LeihPunkt))
	mux.HandleFunc("POST /muster/leihfahrzeuge/karte", leihRoute(d.LeihKarte))
	mux.HandleFunc("POST /muster/leihfahrzeuge/bahnhof", leihRoute(d.LeihAmBahnhof))
	mux.HandleFunc("POST /muster/anlagen/lage", func(w http.ResponseWriter, r *http.Request) {
		var af Anlagenfrage
		if err := json.NewDecoder(io.LimitReader(r.Body, 4<<10)).Decode(&af); err != nil {
			fehlerAntwort(w, eingabe("Die Anfrage ist kein lesbares JSON. Seite neu laden und erneut versuchen."))
			return
		}
		a, err := d.AnlagenAus(r.Context(), af)
		if err != nil {
			fehlerAntwort(w, err)
			return
		}
		schreibe(w, http.StatusOK, map[string]any{"anlagen": a})
	})
	mux.HandleFunc("POST /muster/wetter/lage", func(w http.ResponseWriter, r *http.Request) {
		var wf Wetterfrage
		if err := json.NewDecoder(io.LimitReader(r.Body, 4<<10)).Decode(&wf); err != nil {
			fehlerAntwort(w, eingabe("Die Anfrage ist kein lesbares JSON. Seite neu laden und erneut versuchen."))
			return
		}
		o, err := d.WetterZu(r.Context(), wf)
		if err != nil {
			fehlerAntwort(w, err)
			return
		}
		schreibe(w, http.StatusOK, map[string]any{"orte": o})
	})
	mux.HandleFunc("GET /editor/verzeichnis", func(w http.ResponseWriter, r *http.Request) {
		von, bis, err := d.Datenstand(r.Context())
		stand := map[string]any{"von": von, "bis": bis}
		if err != nil {
			stand["fehler"] = err.Error()
		}
		schreibe(w, http.StatusOK, map[string]any{"kennzahlen": d.v.Kennzahlen, "dimensionen": d.v.Dimensionen, "vorlagen": d.v.Vorlagen,
			"datenstand": stand, "toleranz_vorgabe_min": int(d.e.ToleranzVorgabe.D().Minutes()), "mindestfahrten": d.e.Mindestfahrten,
			"max_zeitraum_tage": d.e.MaxZeitraumTage, "max_dimensionen": d.e.MaxDimensionen})
	})
	mux.HandleFunc("POST /editor/werte", func(w http.ResponseWriter, r *http.Request) {
		var wf WerteFrage
		if err := json.NewDecoder(io.LimitReader(r.Body, 64<<10)).Decode(&wf); err != nil {
			fehlerAntwort(w, eingabe("Die Anfrage nach Werten ist kein lesbares JSON. Seite neu laden und erneut versuchen."))
			return
		}
		werte, err := d.Werte(r.Context(), wf)
		if err != nil {
			fehlerAntwort(w, err)
			return
		}
		schreibe(w, http.StatusOK, map[string]any{"werte": werte})
	})
	mux.HandleFunc("GET /erkunden/verzeichnis", func(w http.ResponseWriter, r *http.Request) {
		von, bis, err := d.Datenstand(r.Context())
		stand := map[string]any{"von": von, "bis": bis}
		if err != nil {
			stand["fehler"] = err.Error()
		}
		schreibe(w, http.StatusOK, map[string]any{"kennzahlen": d.v.Kennzahlen, "dimensionen": d.v.Dimensionen, "vorlagen": d.v.Vorlagen,
			"datenstand": stand, "toleranz_vorgabe_min": int(d.e.ToleranzVorgabe.D().Minutes()), "mindestfahrten": d.e.Mindestfahrten,
			"max_zeitraum_tage": d.e.MaxZeitraumTage, "erkunden_tage": d.e.ErkundenTage, "listen": d.e.ErkundenDimensionen,
			"liste_anzahl": d.e.ListeAnzahl, "liste_max": d.e.ListeMax, "verlauf_stunden_tage": d.e.VerlaufStundenTage,
			"pivot_dimensionen": d.e.PivotDimensionen, "pivot_spalten": PivotSpalten, "pivot_max_zeilen": d.e.PivotMaxZeilen,
			"perspective_url": d.e.PerspectiveURL, "max_dimensionen": d.e.MaxDimensionen, "ansicht": Ansicht(d.e), "gattung_bereich": d.v.GattungBereich})
	})
	mux.HandleFunc("POST /erkunden/abfrage", func(w http.ResponseWriter, r *http.Request) {
		var er Erkundung
		if err := json.NewDecoder(io.LimitReader(r.Body, 64<<10)).Decode(&er); err != nil {
			fehlerAntwort(w, eingabe("Die Anfrage ist kein lesbares JSON. Seite neu laden und erneut versuchen."))
			return
		}
		a, err := d.Erkunde(r.Context(), er)
		if err != nil {
			fehlerAntwort(w, err)
			return
		}
		schreibe(w, http.StatusOK, a)
	})
	mux.HandleFunc("POST /erkunden/karte", func(w http.ResponseWriter, r *http.Request) {
		var kf Kartenfrage
		if err := json.NewDecoder(io.LimitReader(r.Body, 64<<10)).Decode(&kf); err != nil {
			fehlerAntwort(w, eingabe("Die Anfrage ist kein lesbares JSON. Seite neu laden und erneut versuchen."))
			return
		}
		b, err := d.Karte(r.Context(), kf)
		if err != nil {
			fehlerAntwort(w, err)
			return
		}
		schreibe(w, http.StatusOK, map[string]any{"bahnhoefe": b, "grenze": d.e.KarteMaxBahnhoefe})
	})
	mux.HandleFunc("POST /erkunden/linien", func(w http.ResponseWriter, r *http.Request) {
		var lf Listenfrage
		if err := json.NewDecoder(io.LimitReader(r.Body, 64<<10)).Decode(&lf); err != nil {
			fehlerAntwort(w, eingabe("Die Anfrage ist kein lesbares JSON. Seite neu laden und erneut versuchen."))
			return
		}
		z, gekappt, err := d.Liste(r.Context(), lf)
		if err != nil {
			fehlerAntwort(w, err)
			return
		}
		schreibe(w, http.StatusOK, map[string]any{"zeilen": z, "gekappt": gekappt, "grenze": d.e.LinienMax})
	})
	mux.HandleFunc("POST /erkunden/orte", func(w http.ResponseWriter, r *http.Request) {
		var kf Kartenfrage
		if err := json.NewDecoder(io.LimitReader(r.Body, 64<<10)).Decode(&kf); err != nil {
			fehlerAntwort(w, eingabe("Die Anfrage ist kein lesbares JSON. Seite neu laden und erneut versuchen."))
			return
		}
		o, err := d.Orte(r.Context(), kf)
		if err != nil {
			fehlerAntwort(w, err)
			return
		}
		schreibe(w, http.StatusOK, map[string]any{"orte": o, "grenze": d.e.OrteAnzahl})
	})
	mux.HandleFunc("POST /erkunden/netz", func(w http.ResponseWriter, r *http.Request) {
		var kf Kartenfrage
		if err := json.NewDecoder(io.LimitReader(r.Body, 64<<10)).Decode(&kf); err != nil {
			fehlerAntwort(w, eingabe("Die Anfrage ist kein lesbares JSON. Seite neu laden und erneut versuchen."))
			return
		}
		n, err := d.Netz(r.Context(), kf)
		if err != nil {
			fehlerAntwort(w, err)
			return
		}
		schreibe(w, http.StatusOK, n)
	})
	// Aufzug-Wächter: JSON für die Seite, format=atom für Feedreader
	mux.HandleFunc("GET /muster/anlagen/meldungen", func(w http.ResponseWriter, r *http.Request) {
		m, err := d.AnlagenMeldungenAm(r.Context(), r.URL.Query().Get("bahnhof"))
		if err != nil {
			fehlerAntwort(w, err)
			return
		}
		if r.URL.Query().Get("format") != "atom" {
			schreibe(w, http.StatusOK, m)
			return
		}
		schema := "https"
		if p := r.Header.Get("X-Forwarded-Proto"); p != "" {
			schema = p
		}
		b, err := AnlagenAtom(m, schema+"://"+r.Host, d.e.AnsichtName, mustZone(d.e.Zeitzone))
		if err != nil {
			fehlerAntwort(w, err)
			return
		}
		w.Header().Set("Content-Type", "application/atom+xml; charset=utf-8")
		w.Header().Set("Cache-Control", "max-age=300")
		w.Write(b)
	})
	mux.HandleFunc("GET /muster/zusammenhang", func(w http.ResponseWriter, r *http.Request) {
		z, err := d.Zusammenhang(r.Context(), r.URL.Query().Get("tag"))
		if err != nil {
			fehlerAntwort(w, err)
			return
		}
		schreibe(w, http.StatusOK, z)
	})
	mux.HandleFunc("GET /muster/nutzung", func(w http.ResponseWriter, r *http.Request) {
		n, err := d.Nutzung(r.Context())
		if err != nil {
			fehlerAntwort(w, err)
			return
		}
		schreibe(w, http.StatusOK, n)
	})
	mux.HandleFunc("GET /muster/anlagen/uebersicht", func(w http.ResponseWriter, r *http.Request) {
		u, err := d.AnlagenUebersicht(r.Context())
		if err != nil {
			fehlerAntwort(w, err)
			return
		}
		schreibe(w, http.StatusOK, u)
	})
	mux.HandleFunc("GET /muster/zahlen", func(w http.ResponseWriter, r *http.Request) {
		z, err := d.Zahlen(r.Context(), r.URL.Query().Get("tag"))
		if err != nil {
			fehlerAntwort(w, err)
			return
		}
		schreibe(w, http.StatusOK, z)
	})
	mux.HandleFunc("POST /erkunden/verbindungen", func(w http.ResponseWriter, r *http.Request) {
		var kf Kartenfrage
		if err := json.NewDecoder(io.LimitReader(r.Body, 64<<10)).Decode(&kf); err != nil {
			fehlerAntwort(w, eingabe("Die Anfrage ist kein lesbares JSON. Seite neu laden und erneut versuchen."))
			return
		}
		v, err := d.Verbindungen(r.Context(), kf)
		if err != nil {
			fehlerAntwort(w, err)
			return
		}
		schreibe(w, http.StatusOK, v)
	})
	mux.HandleFunc("POST /erkunden/pivot", func(w http.ResponseWriter, r *http.Request) {
		var kf Kartenfrage
		if err := json.NewDecoder(io.LimitReader(r.Body, 64<<10)).Decode(&kf); err != nil {
			fehlerAntwort(w, eingabe("Die Anfrage ist kein lesbares JSON. Seite neu laden und erneut versuchen."))
			return
		}
		var puffer bytes.Buffer
		if err := d.Pivot(r.Context(), kf, &puffer); err != nil {
			fehlerAntwort(w, err)
			return
		}
		w.Header().Set("Content-Type", "text/csv; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		w.Write(puffer.Bytes())
	})
	mux.HandleFunc("POST /editor/abfrage", func(w http.ResponseWriter, r *http.Request) {
		var f Frage
		if err := json.NewDecoder(io.LimitReader(r.Body, 64<<10)).Decode(&f); err != nil {
			fehlerAntwort(w, eingabe("Die Frage ist kein lesbares JSON. Seite neu laden und erneut versuchen."))
			return
		}
		a, err := d.Frage(r.Context(), f)
		if err != nil {
			fehlerAntwort(w, err)
			return
		}
		schreibe(w, http.StatusOK, a)
	})
}
