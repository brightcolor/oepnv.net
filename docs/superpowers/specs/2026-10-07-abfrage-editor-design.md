# Fahrtenschreiber – Teilprojekt 3: Abfrage-Editor (Design v1)

Stand: 07.10.2026 · Status: vom Maintainer abschnittsweise freigegeben, Spec zur Durchsicht.
Grundlage: `2026-10-06-abfrage-editor-skizze.md`, `2026-10-06-dimensionen-und-karte-skizze.md`.

## Entscheidungen (Maintainer, 07.10.2026)

| # | Frage | Wahl |
|---|---|---|
| E1 | Womit anfangen? | Faktentabelle `ankunft` und Fragen zur Pünktlichkeit mit Kombinieren über vorhandene Dimensionen. Ankommen von A nach B, Wetter, Ferien, Feiertage, Ereignisse folgen später |
| E2 | Zugang | Öffentlich wie die Karte unter https://oepnv.net/editor, ohne Konten, mit Grenzen je Abfrage |
| E3 | Herkunft der Faktentabelle | Aus der Rekonstruktion: der Go-Dienst schreibt mit derselben Logik wie Karte und Auskunft |
| E4 | BVG-Echtzeit (VBB) | Eigenes Projekt nach dem Editor |

## Ziel

Laien stellen Fragen an die Aufzeichnung („Wie pünktlich war der RE4 werktags
morgens?“) und bekommen einen Kernsatz, Kennzahlen, ein Diagramm und die Herleitung.
Zwei oder drei Dimensionen lassen sich verbinden (Kreuztabelle, kleine Vielfache).

## 1. Datenfluss und Faktentabelle

**Datenfluss**

1. Der Dienst `auskunft` hält Fahrplan und Echtzeit im Speicher. Der neue Baustein
   `faktenschreiber` (Paket `internal/rekonstruktion`) rechnet daraus je Betriebstag,
   Fahrt und Halt eine Zeile, mit `Zeitleiste.Lage` (Wissensstand „Ist“) wie die Karte.
2. **Laufender Tag:** Fahrten, deren letzte Soll-Ankunft länger als
   `auskunft.verspaetung_puffer` zurückliegt, gelten als abgeschlossen. Im Takt
   `editor.schreibtakt` schreibt der Baustein alle Fahrten, deren Ende zwischen dem
   letzten Stand und jetzt minus Puffer liegt. Der Stand je Tag steht in der Tabelle
   `ankunft_lauf`, damit ein Neustart dort weitermacht.
3. **Abschluss und Nachholen:** Ein Tag ist abgeschlossen, wenn seine späteste Fahrt
   plus Puffer vorbei ist. Fehlende oder unvollständige Tage seit Beginn der
   Aufzeichnung holt der Baustein einzeln nach (je Lauf höchstens ein Tag, damit der
   Speicher der Auskunft geschont bleibt). Rückwirkend ab 06.10.2026.
4. Fahrten ohne Echtzeit bekommen Zeilen mit `echtzeit = 0`, damit Anteile ehrlich
   bleiben.
5. Der Editor liest nur `ankunft`, nie die Rohdaten.

**Tabelle `ankunft`** (`ReplacingMergeTree(geschrieben)`, `PARTITION BY toYYYYMM(tag)`,
`ORDER BY (tag, verkehrsmittel, linie, fahrt, pos)`, nach Fahrt sortiert und mit Delta/ZSTD komprimiert)

| Spalte | Typ | Inhalt |
|---|---|---|
| `tag` | Date | Betriebstag |
| `fahrt`, `pos` | String, UInt16 | trip_id und Position des Halts in der Fahrt |
| `soll_an` | DateTime | Soll-Ankunft (bei der ersten Position Soll-Abfahrt) |
| `ist_an` | Nullable(DateTime) | Ist-Ankunft, leer bei Ausfall |
| `verspaetung_s` | Int32 | Ist minus Soll in Sekunden (0 ohne Echtzeit) |
| `status` | LowCardinality(String) | `gefahren`, `ausgefallen`, `ausgelassen`, `ohne_echtzeit` |
| `echtzeit` | UInt8 | Echtzeit für die Fahrt vorhanden |
| `vorlauf_s` | Nullable(Int32) | Sekunden zwischen erster Meldung einer Abweichung ≥ 1 min und Soll-Ankunft |
| `stunde`, `minute`, `wochentag` | UInt8, UInt16, UInt8 | Soll-Stunde und Soll-Minute des Tages in Ortszeit, 1 = Montag |
| `linie`, `zugnummer`, `richtung` | LowCardinality(String), String, String | Linienname, Zugnummer, Ziel |
| `verkehrsmittel` | LowCardinality(String) | Klasse wie auf der Karte (zug, sbahn, stadtbahn, bus, faehre, sonst) |
| `route_type` | UInt16 | GTFS route_type |
| `betreiber` | LowCardinality(String) | Name aus `gtfs_betreiber` |
| `station`, `station_name`, `halt` | String, String, String | Station (Bahnsteige zusammengefasst), Name, Bahnsteig |
| `lat`, `lon` | Float32 | Koordinate der Station |
| `bundesland` | LowCardinality(String) | aus Koordinate und Landesgrenze, sonst `unbekannt` |
| `fahrplan` | LowCardinality(String) | Fahrplanversion |
| `geschrieben` | DateTime | Zeitpunkt des Schreibens (Version für Replacing) |

**Tabelle `ankunft_lauf`**: `tag`, `fahrplan`, `bis` (Soll-Ende, bis zu dem geschrieben
ist), `abgeschlossen`, `zeilen`, `geschrieben`.

**Bundesland:** DELFI von gtfs.de hat reine Nummern als Halte-IDs, ohne
Gemeindeschlüssel. Das Land ergibt sich aus der Koordinate der Station und den
Landesgrenzen des BKG (VG2500, WFS, GeoJSON in WGS84), geladen beim Start von
`editor.grenzen_url` und je Fahrplan einmal je Station berechnet. Ohne Grenzen:
`unbekannt` und eine Warnung im Log.

**Umfang (gemessen 07.10.2026):** rund 20 Mio. Zeilen am Tag, komprimiert rund 150 MB am Tag (4 bis 5 GB im Monat).

**Ausfälle:** gtfs.de setzt keinen Status für ausgefallene Fahrten; eine Fahrt mit allen Halten ausgelassen gilt als `ausgefallen`.

**Fahrplan:** `Linie` bekommt den Betreiber (Join auf `gtfs_betreiber` beim Laden).

## 2. Fragen, Dimensionen, Abfrage

**Verzeichnis** `internal/editor/verzeichnis.toml` (eingebettet; eine neue Dimension
oder Vorlage ist ein neuer Eintrag):

- **Kennzahlen:** Pünktlichkeit, mittlere Verspätung, 90-%-Wert, Ausfallquote,
  Anteil mit Echtzeit, Zahl der Halte. Grundmenge für Pünktlichkeit, Verspätung und
  Ausfallquote sind die Halte mit Echtzeit (`echtzeit = 1`); Halte ohne Echtzeit
  zeigt der Anteil mit Echtzeit. Pünktlich heißt `gefahren` mit Verspätung bis zur
  Toleranz, geteilt durch alle Halte mit Echtzeit (ausgefallene und ausgelassene
  zählen als unpünktlich). Ausfallquote: `ausgefallen` und `ausgelassen` geteilt
  durch alle Halte mit Echtzeit.
- **Dimensionen:** Tag, Stunde, Tageszeit (Stufen aus `editor.tageszeiten`), Wochentag,
  Werktag/Wochenende, Verkehrsmittel, Betreiber, Linie, Bahnhof, Bundesland, Echtzeit.
- **Filter:** dieselben Dimensionen als Bedingung, dazu Zeitraum (von, bis).
- **Vorlagen:** Pünktlichkeit einer Linie, eines Bahnhofs; „Mein Zug“ (Linie ab Bahnhof
  um Uhrzeit, weil DELFI von gtfs.de keine Zugnummern liefert); Vergleich
  zweier Linien; „Wann ist es am schlimmsten?“ (Stunde × Wochentag); frei kombinieren.
  Jede Vorlage: Satz mit Bausteinen, Vorgaben, Erklärtext.

Jeder Eintrag: Schlüssel, Name, Erklärtext, SQL-Ausdruck (nur Spalten von `ankunft`),
Art der Werte (Liste aus der Tabelle, feste Stufen, Zahl).

**Schnittstelle** (im Dienst `auskunft`, intern und öffentlich auf Port 8083):

| Pfad | Aufgabe |
|---|---|
| `GET /editor` | Seite |
| `GET /editor/verzeichnis` | Vorlagen, Kennzahlen, Dimensionen, Datenstand (erster und letzter Tag in `ankunft`) |
| `GET /editor/werte?dimension=&suche=` | höchstens `editor.max_vorschlaege` Werte mit Zahl der Halte |
| `POST /editor/abfrage` | strukturierte Frage (JSON) → Zeilen, Kernsatz, Hinweise, SQL |

**Frage als JSON:** `kennzahl`, `toleranz_min`, `dimensionen` (0 bis 3), `filter`
(Liste aus Dimension, Operator `ist`/`ist_nicht`/`zwischen`, Werte), `von`, `bis`.

**SQL-Bau:** nur Ausdrücke aus dem Verzeichnis; Nutzerwerte ausschließlich als
Parameter; Zeitraum höchstens `editor.max_zeitraum`. Zeilen je Antwort höchstens
`editor.max_zeilen`. Zellen mit weniger als `editor.mindestfahrten` Halten tragen
`wenig_daten` und zählen nicht für den Kernsatz.

**Schutz (öffentlich):**

- ClickHouse-Benutzer `editor` (nur `SELECT` auf `ankunft`, `ankunft_lauf`), Kennwort in
  `.env` (`CLICKHOUSE_EDITOR_PASSWORT`) .
- Je Abfrage `max_execution_time` = `editor.max_dauer`, `max_memory_usage` =
  `editor.max_speicher`, `readonly = 1`.
- Höchstens `editor.gleichzeitig` Abfragen zugleich, sonst 503 mit Meldung.
- Antworten je Frage `editor.zwischenspeicher` lang im Speicher.

**Teilen:** Die Frage steht als JSON in der URL hinter `#`; CSV per Knopf aus der Antwort.

## 3. Oberfläche, Fehlerfälle, Tests, Einsatz

**Seite** `/editor` (ersetzt die Vorschau; Reiter „Karte“ verweist auf `/karte`):

1. Vorlage wählen (Karten) oder frei kombinieren.
2. Satz mit Bausteinen; ein Klick öffnet eine Auswahl mit Suche (`/editor/werte`).
3. Antwort: Kernsatz, Kennzahlen, Balken je Stufe; bei zwei Dimensionen Kreuztabelle
   als Wärmebild; bei drei kleine Vielfache; schraffierte Zellen bei wenig Daten;
   „So wurde gerechnet“; „Für Profis“ mit dem SQL; Link kopieren; CSV.

Hinweis auf den Datenstand („Daten seit …“). Hell und dunkel, mobil bedienbar,
Ladeanzeige und Gestaltung wie auf der Karte.

**Fehlerfälle** (Ursache und nächster Schritt, Format `{"fehler","art"}`):
unbekannter Wert mit Vorschlägen; Zeitraum ohne Daten mit Datenstand; Zeit- oder
Speichergrenze von ClickHouse („Zeitraum verkleinern oder Filter setzen“); zu viele
gleichzeitige Abfragen („kurz warten“); Faktentabelle leer („erster Schreiblauf
läuft, Datenstand siehe oben“); ClickHouse nicht erreichbar.

**Einstellungen** (Abschnitt `[editor]`, alle mit Prüfung, Grenzen und Hinweis):
`aktiv`, `schreibtakt` (10m), `clickhouse_benutzer` (editor), `max_dauer` (20s),
`max_speicher` (2 GiB), `gleichzeitig` (4), `zwischenspeicher` (10m), `max_zeitraum`
(366 Tage), `max_zeilen` (5000), `max_vorschlaege` (50), `mindestfahrten` (200),
`toleranz_vorgabe` (5 min), `tageszeiten` (Liste „Name|von-bis“), `grenzen_url`
(BKG VG2500 Länder), `schreib_stapel` (Zeilen je Insert, 100000), `vorlauf_schwelle`
(1 min), `nachholen_je_runde` (1 Tag).

**Tests:** Faktenschreiber mit dem Testfahrplan (Verspätung, Ausfall, ohne Echtzeit,
Fortsetzen nach Neustart über `ankunft_lauf`); Punkt-in-Fläche für das Bundesland;
SQL-Bau je Vorlage, Abweisung unbekannter Bausteine, Werte nie im SQL-Text; Grenzen
und Einstellungen mit anderen Werten als der Vorgabe; HTTP-Fehlerfälle;
Integrationstest gegen ClickHouse in einer Testdatenbank auf der VM.

**Einsatz:** Schema-Migration für `ankunft`, `ankunft_lauf` und den Benutzer `editor`;
Kennwort erzeugen (nie ausgeben), in `.env` ; Faktenschreiber füllt ab
06.10.2026 nach; `/editor` öffentlich über den vorhandenen Port 8083.

## Nicht in v1

Ankommen von A nach B (Massenauswertung), Wetter, Ferien, Feiertage, Ereignisse,
Anschlüsse, Aufzüge, Karte mit Dimension, freie Frage per Sprachmodell, Konten.
