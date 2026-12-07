# Fahrtenschreiber – Teilprojekt 1c: Kontextquellen in ClickHouse

Stand: 06.10.2026 · Status: freigegeben (Maintainer: „plan1c“, Arbeitsweise wie 1b
ohne Zwischenabnahmen). Ergänzt `2026-10-06-verarbeitung-design.md`.

## 1. Neue Formate je Quelle

| Format | Quellen | Inhalt |
|---|---|---|
| `gbfs` | gbfs_de, callabike, callabike_stammdaten | Fahrzeuge und Stationsstatus als Änderungen; Stationsstammdaten; alle übrigen Feeds als Dokument |
| `autobahn` | autobahn | Baustellen, Warnungen, Sperrungen, Ladesäulen, Lkw-Parkplätze, Webcams als Ereignisse mit Änderungen und Wegfall |
| `dwd-cap` | dwd_warnungen | Unwetterwarnungen (CAP) je Kennung |
| `siri-fm` | openstation_siri | Anlagenstatus (Aufzüge u. a.) als Änderungen |
| `fasta` | fasta | Anlagenstatus als Änderungen, Anlagenstammdaten |
| `netex` | openstation_netex | Bahnhöfe mit EVA, DHID, DS100, Lage, Zahl der Steige je Version |
| `dokument` | stada, ris_stations, ris_stationsdetails, iris_stationen | Antwort als Text, nur bei Änderung; Auswertung später mit den JSON- und XML-Funktionen von ClickHouse |

## 2. Tabellen

Alle Tabellen führen `quelle` und `abgerufen`. Tabellen mit `vorhanden` sind
Änderungsprotokolle (MergeTree): eine Zeile je Änderung, `vorhanden = 0`, sobald
ein Eintrag aus der Antwort verschwindet.

| Tabelle | Inhalt | Motor, Schlüssel |
|---|---|---|
| `dokument` | Strom, Größe, Inhalt (ZSTD) | MergeTree, Partition Monat, (quelle, strom, abgerufen) |
| `gbfs_fahrzeug` | System, Fahrzeug, Feed-Zeit, Lage, reserviert, defekt, Typ, Reichweite, Ladestand, Station, gemeldet | MergeTree, Partition Monat, (quelle, system, fahrzeug_id, abgerufen) |
| `gbfs_station_status` | verfügbare Fahrzeuge und Plätze, installiert, Ausleihe, Rückgabe, Fahrzeuge je Typ (JSON) | MergeTree, Partition Monat, (quelle, system, station_id, abgerufen) |
| `gbfs_station` | Name, Lage, Kapazität, vollständiger Eintrag als JSON | MergeTree, (quelle, system, station_id, abgerufen) |
| `autobahn_ereignis` | Dienst, Autobahn, Kennung, Typ, Titel, Untertitel, Beschreibung, Lage, gesperrt, künftig, Beginn, vollständiges JSON | MergeTree, Partition Monat, (quelle, dienst, autobahn, kennung, abgerufen) |
| `dwd_warnung` | Kennung, Sendezeit, Status, Art, Bezüge, Ereignis, II-Code, Gruppen, Schwere, Dringlichkeit, Sicherheit, wirksam, Beginn, Ende, Titel, Text, Hinweis, Gebiete, Warnzellen, Parameter | ReplacingMergeTree(abgerufen), Partition Monat der Sendezeit, (quelle, kennung) |
| `anlage_status` | Anlage, Status, Erläuterung | MergeTree, Partition Monat, (quelle, anlage_id, abgerufen) |
| `anlage` | Typ, Beschreibung, Lage, Bahnhof, Betreiber (FaSta) | MergeTree, (quelle, anlage_id, abgerufen) |
| `netex_bahnhof` | StopPlace-ID, Name, EVA, DS100, StaDa-Nummer, Typ, Ort, PLZ, Straße, Lage, Steignamen | MergeTree, (quelle, stopplace_id, abgerufen) |

- **System** bei GBFS ist die Feed-Adresse ohne den letzten Pfadteil, also
  eindeutig je Anbieter und Stadt.
- **Fingerabdrücke** lassen Zeitstempel weg, die sich bei jedem Abruf ändern
  (`last_reported`, `last_updated`), damit nur echte Änderungen zählen. Die
  Rohdaten behalten alles.
- **NeTEx**: Die Datei hat entpackt rund 300 MB. Der Fingerabdruck zählt direkt
  über die Bytes jedes Bahnhofs; das vollständige XML bleibt im Rohspeicher.
- **Aufwärmen** nach einem Neustart gilt für alle Formate außer GTFS und ist
  durch `verarbeiter.aufwaermen_puffer` begrenzt.

## 3. Tests

Je Parser ein Test mit echtem oder nach Spezifikation gebautem Beispiel,
zweiter Abruf mit einer Änderung bzw. einem Wegfall; Integrationstest des
Schemas gegen ClickHouse auf dem Messserver; Messung des Zuwachses je Tabelle nach
dem Einspielen.
