# Fahrtenschreiber – Teilprojekt 1b: Verarbeitung in ClickHouse

Stand: 06.10.2026 · Status: freigegeben (Maintainer: „ja machs fertig ohne
abnahmen“). Ergänzt `2026-10-05-aufzeichnung-design.md` Abschnitt 4.1 und 5.

## 1. Zuschnitt

| Plan | Inhalt |
|---|---|
| **1b (dieses Dokument)** | ClickHouse, laufender Verarbeiter, Neuaufbau, Quarantäne, Betriebsereignisse und Lücken, Sollfahrplan (GTFS), Echtzeit (GTFS-RT), IRIS, Meldungen, Fahrt-Zuordnung, Messbericht |
| 1c (danach) | GBFS, Autobahn, DWD, OpenStation, FaSta, StaDa, RIS::Stations |

Entscheidungen des Maintainers: Zuschnitt 1b/1c, ClickHouse auf dem Messserver.

## 2. Aufbau

```
Rohspeicher (Segmente je Quelle/Tag)
   → Verarbeiter (Container „verarbeiter“, folgt den Segmenten wie tail -f)
       → Parser je Format der Quelle (gtfs, gtfs-rt, iris; alle Quellen: _betrieb)
       → Bündel je Tabelle → ClickHouse (Container „clickhouse“)
   → Stand je Quelle (Tag, Datensatznummer) in verarbeitung_stand
```

- **Format je Quelle** ist eine Einstellung (`quellen.<name>.format`: `gtfs`,
  `gtfs-rt`, `iris` oder leer). Quellen ohne Format liefern nur ihre
  Betriebsereignisse.
- **Folgen:** Je Quelle liest der Verarbeiter das Segment des Stand-Tages von
  Anfang an. Wegen des Abgleichs braucht er die vorigen Teilstücke, die
  Datensätze bis zum Stand werden aber nur gelesen. Danach verarbeitet er jeden
  Datensatz. Am Dateiende wartet er (`verarbeiter.warten`) und liest weiter. Ein
  halb geschriebener Datensatz wird beim nächsten Versuch vollständig gelesen.
  Gibt es ein Segment eines späteren Tages und wächst das aktuelle nicht mehr,
  wechselt er dorthin.
- **Mindestens einmal:** Der Stand wird erst nach dem Schreiben eines Bündels
  gesichert. Doppelt verarbeitete Datensätze sind harmlos: Endstand-Tabellen
  sind `ReplacingMergeTree`, Änderungsprotokolle werden beim Abfragen mit
  `DISTINCT` oder `FINAL` gelesen.
- **Neuaufbau:** `fahrtenschreiber neuaufbau -quelle <name> [-von] [-bis]`
  setzt den Stand zurück und löscht die Zeilen der Quelle im Zeitraum. Der
  Verarbeiter baut sie dann neu auf.
- **Quarantäne:** Datensätze, die ein Parser nicht lesen kann, landen mit
  Fehlertext und Fundstelle in `quarantaene`. Die Verarbeitung läuft weiter.
- **Änderungserkennung:** Für GTFS-RT und IRIS merkt sich der Verarbeiter je
  Halt einen Fingerabdruck der Werte und schreibt eine Änderungszeile nur bei
  neuen Werten. Gemessen am 06.10.2026 03:06 UTC: 318.214 Halte-Prognosen im
  gtfs.de-Feed, je Minute rund 12.300 neu oder geändert.

## 3. Datenmodell

Alle Zeiten in UTC (`DateTime64(3, 'UTC')`), IRIS-Zeiten werden aus der
Ortszeit `Europe/Berlin` umgerechnet. Jede Datenzeile trägt `quelle` und
`abgerufen` (Zeit des Datensatzes im Rohspeicher).

| Tabelle | Inhalt | Motor, Schlüssel |
|---|---|---|
| `verarbeitung_stand` | Quelle, Tag, Datensatznummer | ReplacingMergeTree(aktualisiert), quelle |
| `quarantaene` | Quelle, Tag, Datensatznummer, Strom, Zeit, Fehler | ReplacingMergeTree, (quelle, tag, datensatz) |
| `betriebsereignis` | start, stop, luecke_beginn, luecke_ende, ausfall (start ohne vorheriges stop) | ReplacingMergeTree, (quelle, zeit, ereignis) |
| `gtfs_version` | je Zip-Antwort: Version = Hash des Inhalts | ReplacingMergeTree, (quelle, strom, version) |
| `gtfs_betreiber`, `gtfs_linie`, `gtfs_haltestelle`, `gtfs_fahrt`, `gtfs_halt`, `gtfs_kalender`, `gtfs_kalender_ausnahme` | GTFS-Dateien je Version; Zeiten in `gtfs_halt` als Sekunden ab Mitternacht des Betriebstags | ReplacingMergeTree, (quelle, version, …) |
| `echtzeit_aenderung` | jede neue Prognose je Halt: Ankunft/Abfahrt (Zeit, Verspätung), Halt- und Fahrtstatus | MergeTree, PARTITION BY Monat, (quelle, start_datum, trip_id, stop_sequence, abgerufen) |
| `echtzeit_halt` | Endstand je Halt | ReplacingMergeTree(abgerufen), (quelle, start_datum, trip_id, stop_sequence) |
| `echtzeit_fahrt` | Fahrtstatus (geplant, zusätzlich, ausgefallen), Linie | ReplacingMergeTree(abgerufen), (quelle, start_datum, trip_id) |
| `meldung` | GTFS-RT-ServiceAlerts: Zeitraum, Ursache, Wirkung, Kopf, Text, betroffene Linien, Halte, Fahrten | ReplacingMergeTree(abgerufen), (quelle, meldung_id) |
| `iris_plan` | Sollwerte je IRIS-Halt: Zug, Betreiber, Linie, Soll-Zeiten, Soll-Gleise, Pfade | ReplacingMergeTree(abgerufen), (betriebstag, eva, iris_id) |
| `iris_aenderung` | jede neue Änderung je Halt und Richtung (ar/dp): Ist-Zeit, Ist-Gleis, Status, Storno-Zeit, geänderter Pfad | MergeTree, (betriebstag, eva, iris_id, art, abgerufen) |
| `iris_stand` | Endstand je Halt und Richtung | ReplacingMergeTree(abgerufen), (betriebstag, eva, iris_id, art) |
| `iris_meldung` | Meldungen (HIM, Qualität, Störung) mit Typ, Code, Kategorie, Priorität, Gültigkeit | ReplacingMergeTree(abgerufen), (meldung_id, eva, iris_id) |

Sichten:

| Sicht | Inhalt |
|---|---|
| `messluecke` | Lücken je Quelle aus `betriebsereignis` (gemeldete Lücken und Ausfälle des Sammlers) |
| `fahrt_zuordnung` | Betriebstag und Zugnummer je Fahrt aus IRIS und aus GTFS-RT (über `gtfs_fahrt.short_name`) |
| `zuordnungsquote` | Anteil der IRIS-Fahrten je Tag, die auch in GTFS-RT vorkommen |

## 4. Betrieb

- ClickHouse: offizielles Image `clickhouse/clickhouse-server`, Container
  `clickhouse` auf dem Messserver, 1 CPU, 3 GB, Daten unter
  `/opt/fahrtenschreiber/clickhouse`, nur im Compose-Netz erreichbar. Benutzer
  `fahrtenschreiber` mit Passwort aus `.env` (`CLICKHOUSE_PASSWORT`), das
  Programm legt die Datenbank und die Tabellen beim Start an.
- Verarbeiter: Befehl `fahrtenschreiber verarbeiter`, eigener Container, liest
  die Rohdaten nur lesend (Volume `:ro`), Statusseite mit `/health` und
  `/metrics` auf eigenem Port.
- Messbericht: `fahrtenschreiber messbericht -von -bis` schreibt Zeilen je Tag
  und Tabelle, Platzbedarf je Tabelle, Zuordnungsquote und Lücken als Markdown.

## 5. Einstellungen (neu)

| Einstellung | Vorgabe | Grenzen |
|---|---|---|
| `clickhouse.adresse` | `clickhouse:9000` | host:port |
| `clickhouse.datenbank` | `fahrtenschreiber` | Name |
| `clickhouse.benutzer` | `fahrtenschreiber` | Name |
| `clickhouse.zeitlimit` | 60 s | 1 s bis 30 min |
| `verarbeiter.buendelgroesse` | 100.000 Zeilen | 1.000 bis 10 Mio. |
| `verarbeiter.buendel_abstand` | 10 s | 1 s bis 10 min |
| `verarbeiter.warten` | 5 s | 1 s bis 5 min |
| `verarbeiter.zeitzone` | `Europe/Berlin` | IANA-Zeitzone |
| `verarbeiter.adresse` | `127.0.0.1:8081` | host:port |
| `quellen.<name>.format` | gtfs für delfi_gtfs, regional_gtfs, db_gtfs; gtfs-rt für gtfsde_rt, vbb_rt, db_gtfs_rt; iris für iris; sonst leer | gtfs, gtfs-rt, iris, leer |

Passwort `CLICKHOUSE_PASSWORT` nur aus der Umgebung.

## 6. Tests

| Ebene | Prüfung |
|---|---|
| Leser | Folgen am Dateiende, halb geschriebener Datensatz, Fortsetzen ab Datensatznummer, Tageswechsel |
| Parser | GTFS (kleines Zip), GTFS-RT (selbst gebauter Feed), IRIS (echte Beispiele `plan` und `fchg`) mit erwarteten Zeilen; Änderungserkennung |
| Verarbeiter | gegen einen Speicher-Ziel-Ersatz: Stand, Quarantäne, Betriebsereignisse, Ausfall des Sammlers |
| ClickHouse | Schema und Einfügen gegen einen echten Server (im CI als Dienst, sonst übersprungen) |
| Einstellungen | neue Werte, Grenzen, abweichende Werte |
