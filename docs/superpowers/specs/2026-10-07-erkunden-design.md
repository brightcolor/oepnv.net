# Fahrtenschreiber – Seite „Erkunden“ (Entwurf)

Stand: 07.10.2026 · Status: freigegeben durch den Maintainer (Entscheidungen E5–E7 in `docs/entscheidungen.md`).
Auftrag: „der editor gefällt mir noch nicht“ – Optik, Bedienung und Umfang. Recherche: Metabase, Superset,
Perspective, Rill, Grafana; gewählt: Eigenbau im Stil von Rill plus Perspective-Pivot.

## Ziel

Laien erkunden Pünktlichkeit, Verspätung und Ausfälle ohne Formular: Kennzahl wählen, auf Werte klicken,
das Bild verengt sich. Fortgeschrittene ziehen im Pivot Dimensionen frei zusammen. Öffentlich, ohne
Anmeldung, schnell. Der bisherige Editor bleibt unter `/editor`.

## Seite `/erkunden`

| Bereich | Inhalt |
|---|---|
| Kopf | Zeitraum (Vorgabe: letzte `editor.erkunden_tage` Tage), Toleranz, Filter als Chips (Klick auf Chip entfernt, Umschalten „ist“/„ist nicht“) |
| Kacheln | Pünktlichkeit, mittlere Verspätung, Ausfallquote, Halte, Anteil mit Echtzeit; die gewählte Kachel ist die Kennzahl der ganzen Seite |
| Verlauf | Kennzahl je Tag oder je Stunde; Klick auf einen Tag setzt den Zeitraum auf diesen Tag |
| Bestenlisten | je Dimension (Gattung, Fern-/Nahverkehr, Bundesland, Betreiber, Linie, Bahnhof, Tageszeit, Wochentag, Echtzeitquelle): Werte mit Balken, Suche, Reihenfolge schlechteste/beste/meiste Halte, „mehr zeigen“; Klick filtert, Werte mit wenig Halten gedämpft |
| Satz | Kernsatz auf Deutsch wie im Editor |
| Reiter Karte | Bahnhöfe als Punkte, Farbe nach Kennzahl, Größe nach Halten; Klick filtert auf den Bahnhof |
| Reiter Pivot | Perspective (Tabelle und Diagramme, Ziehen und Ablegen, deutsch) über vorsummierte Zeilen des aktuellen Ausschnitts |

Zustand steht in der Adresse (teilbar). Liste als CSV laden. Die Vorlagen des Editors erscheinen als
Einstiege („Meine Linie“, „Schlimmste Linien“ …).

## Schnittstelle (öffentlicher Port, nur lesend)

- `POST /erkunden/abfrage`: Kennzahl, Toleranz, Zeitraum, Filter, Verlauf (tag/stunde), Listen
  (Dimension, Suche, Anzahl, Reihenfolge) → Kacheln, Verlauf, je Liste Einträge und Zahl der Werte, Kernsatz.
  Eine Liste ignoriert Filter auf ihre eigene Dimension, damit Alternativen sichtbar bleiben.
- `POST /erkunden/karte`: Zeitraum, Filter, Kennzahl → Bahnhöfe mit Lage, Wert, Halten (höchstens
  `editor.karte_max_bahnhoefe`).
- `POST /erkunden/pivot`: Zeitraum, Filter, Dimensionen (aus einer Liste erlaubter) → CSV mit Halten,
  Halten mit Echtzeit, pünktlichen, Verspätungssumme, gefahrenen, Ausfällen (höchstens
  `editor.pivot_max_zeilen` Zeilen, sonst Meldung „Filter enger setzen“).

Alle SQL-Teile stammen aus dem Verzeichnis; Nutzerwerte nur als Parameter. Benutzer `editor`, Grenzen,
Zwischenspeicher und Belegung wie beim Editor. Teile einer Anfrage laufen parallel (höchstens
`editor.parallel_je_anfrage`) und warten bis `editor.warten` auf einen freien Platz.

## Performance

Ziel unter 300 ms je Klick bei einer Woche. Messung nach dem Bau; reicht es nicht, bekommt `ankunft`
eine Projektion (vorsummiert je Tag, Stunde, Linie, Bahnhof, Echtzeitquelle), die ClickHouse von selbst nutzt.

## Fehler

Jede Antwort im Format `{"fehler", "art"}` mit verständlichem Text; die Seite übersetzt Netz- und
Zeitfehler. Leere Ergebnisse erklären sich („Keine Halte im Ausschnitt. Filter lockern.“).
