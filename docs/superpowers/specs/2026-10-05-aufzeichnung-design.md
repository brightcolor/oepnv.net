# Fahrtenschreiber – Teilprojekt 1: Aufzeichnung

Stand: 2026-10-05 · Status: Entwurf zur Freigabe

## 1. Gesamtvorhaben und Einordnung

Fahrtenschreiber zeichnet den gesamten öffentlichen Verkehr in Deutschland auf,
nach dem Vorbild der Bahn-Auswertungen von David Kriesel. Daraus soll später
nachvollziehbar werden, wie schnell man von einem Ort zum anderen gekommen wäre,
mit allen Verspätungen, Ausfällen, Umleitungen und Meldungen.

Das Vorhaben besteht aus vier Teilprojekten, jedes mit eigener Spec, eigenem Plan
und eigener Umsetzung:

| # | Teilprojekt | Zweck |
|---|---|---|
| 1 | **Aufzeichnung** (diese Spec) | Sammler für alle verfügbaren Bahn- und ÖPNV-Daten, platzsparender Speicher |
| 2 | Rekonstruktion | Berechnet nachträglich tatsächliche Reisezeiten von A nach B |
| 3 | Abfrage-Editor | Auswertungen für Menschen ohne Technikkenntnisse |
| 4 | Buchung mit Zuverlässigkeitswert | Verbindungsauswahl mit Bewertung und besseren Alternativen |

Teilprojekt 1 kommt zuerst, weil Echtzeitdaten nur live verfügbar sind. Die
Datenbasis beginnt mit dem Start der Aufzeichnung.

Hinweis für Teilprojekt 4: Für den Ticketverkauf gibt es keine offene API. Ein
Verkauf braucht einen Vertriebsvertrag mit der DB oder einem Reseller. Der
einfache Weg ist ein Deeplink zu bahn.de mit vorausgewählter Verbindung.

## 2. Rahmenbedingungen

| Punkt | Entscheidung |
|---|---|
| Nutzung | Zuerst privat, später öffentlich. Das Datenmodell trägt beides. |
| Betrieb | Eigener, neuer Server nur für dieses Projekt |
| Detailtiefe | Alle Rohantworten verlustfrei, dazu strukturierte Tabellen |
| Aufbewahrung | Dauerhaft, alles auf dem Server |
| Sprache | Go für Sammler und Parser |
| Strukturierte Daten | ClickHouse |

## 3. Datenquellen

| # | Quelle | Inhalt | Abfrage (Vorgabe) |
|---|---|---|---|
| 1 | DELFI-GTFS (bundesweit) | Sollfahrplan aller Verkehrsmittel | bei neuer Ausgabe, Prüfung alle 6 h |
| 2 | gtfs.de GTFS-RT (`realtime-free.pb`) | TripUpdates und ServiceAlerts bundesweit | alle 10 s |
| 3 | DB GTFS-RT (Fernverkehr, DB Regio, S-Bahnen) | Verspätungen, Halt-Ausfälle, Zusatzfahrten, Gleiswechsel | alle 20 s mit ETag |
| 4 | DB Timetables (IRIS) | Plan und Änderungen je Bahnhof, Meldungen, Ersatzverkehr | rotierend über alle Bahnhöfe im Rahmen des Kontingents |
| 5 | RIS::Stations, StaDa | Bahnhofsstammdaten | täglich |
| 6 | FaSta | Status von Aufzügen und Rolltreppen | alle 5 min |
| 7 | RIS::Journeys (optional, kostenpflichtig) | Fahrtdetails für gezielte Einzelabfragen | abgeschaltet als Vorgabe |
| 10 | IRIS ohne Schlüssel (`iris.noncd.db.de`) | wie Nr. 4, alle Stationen aus IRIS (`station/*`, Filter `db="true"`) | 600 Abrufe/min, ersetzt Nr. 4 als Vorgabe |
| 11 | VBB GTFS-RT | Echtzeit Berlin-Brandenburg | alle 30 s |
| 12 | Regionale GTFS (17 Verbünde) | Sollfahrpläne mit regionalen Details | täglich, unkomprimiert |
| 13 | Autobahn GmbH (Art `vorlage`) | Baustellen, Warnungen, Sperrungen, Ladesäulen, Lkw-Parkplätze, Webcams | alle 15 min |
| 14 | DWD-Warnungen (Art `vorlage`, `nur_neue`) | Unwetterwarnungen (CAP) | alle 5 min, jede Datei einmal |
| 8 | OpenStation NeTEx (DB InfraGO, Mobilithek, ohne Zugangsdaten) | Bahnhofsinfrastruktur: Bahnsteige, Wege, Ausstattung | alle 24 h, Zerlegung `xml:StopPlace` |
| 9 | OpenStation SIRI-Lite FM (DB InfraGO, Mobilithek, ohne Zugangsdaten) | Echtzeitstatus der Anlagen, etwa Aufzüge | alle 1 min, Zerlegung `xml:FacilityCondition` |

Ausgeschlossen:

- **RIS::Connections:** nur für Vertriebspartner der DB.
- **Interne bahn.de-Schnittstellen:** inoffiziell, sperren Rechenzentrums-IPs.

Zu klären bei der Anmeldung im DB API Marketplace: Kontingente und Tarife für
Timetables, FaSta und die GTFS-RT-Feeds der DB.

## 4. Aufbau

```
Quellen-Adapter (je Quelle einer, gemeinsame Schnittstelle)
   → Planer (Intervall und Abrufbudget je Quelle aus den Einstellungen)
   → Rohspeicher (Segmentdateien je Quelle und Tag, zstd mit Wörterbuch)
   → Parser (Rohdaten → einheitliche Ereignisse)
   → ClickHouse (Schreibvorgänge gesammelt)
```

### 4.1 Komponenten

| Komponente | Aufgabe | Abhängigkeiten |
|---|---|---|
| `adapter/<quelle>` | Abruf einer Quelle, liefert Rohantwort mit Metadaten (Zeitpunkt, URL, Status, ETag) | HTTP, Einstellungen |
| `planer` | Startet Abrufe nach Intervall, hält Budgets und Schutzschalter je Quelle | Adapter, Einstellungen |
| `rohspeicher` | Schreibt Antworten verlustfrei und platzsparend, liest sie für Parser und Neuaufbau | Dateisystem |
| `parser/<quelle>` | Wandelt Rohantworten in Zeilen der Zieltabellen | Rohspeicher, Fahrt-Schlüssel |
| `fahrtschluessel` | Ordnet dieselbe Fahrt über alle Quellen einer internen ID zu | ClickHouse (Stammdaten) |
| `schreiber` | Sammelt Zeilen und schreibt sie gebündelt nach ClickHouse | ClickHouse |
| `status` | `/health`, `/metrics`, interne Statusseite, Benachrichtigungen | alle |

Eine neue Quelle bedeutet einen neuen Adapter, einen neuen Parser und einen
Eintrag in den Einstellungen.

### 4.2 Rohspeicher

- **Erst sichern, dann verarbeiten.** Jede Antwort wird mit fsync in den
  Rohspeicher geschrieben, bevor der Parser sie sieht.
- **Segmentdateien** je Quelle und UTC-Tag. Abgeschlossene Segmente werden nie
  mehr verändert.
- **Abgleich auf Fahrtebene für GTFS-RT:** Gespeichert werden die Einträge
  (`FeedEntity`), deren Bytes sich gegenüber dem vorigen Abruf geändert haben,
  dazu ein vollständiger Stand in einem einstellbaren Abstand (Vorgabe: 1 h).
  Jeder Feed lässt sich für jeden Abrufzeitpunkt bitgenau wiederherstellen.
- **Abgleich je XML-Element:** Mit der Zerlegung `xml:<Element>[,<Element>…]`
  wird jedes genannte Element ein eigenes Teilstück (OpenStation, IRIS als
  `xml:s`).
- **Abgleich auf Antwortebene für alle anderen Quellen:** Eine unveränderte
  Antwort wird als Verweis auf die frühere gespeichert. Bei IRIS erfolgt der
  Abgleich zusätzlich je Halt-Element (`<s>`).
- **GTFS-Zip-Dateien:** Unveränderte Einzeldateien im Archiv werden als Verweis
  gespeichert.
- **Kompression:** zstd mit einem je Quelle trainierten Wörterbuch. Die
  Wörterbücher werden versioniert gespeichert, damit alte Segmente lesbar
  bleiben. Live schnelle Stufe (Vorgabe 3), nachts verdichtet ein Lauf die
  Segmente der Vortage auf eine hohe Stufe (Vorgabe 19) und prüft sie gegen das
  Original. Bereits komprimierte Formate (Zip) werden unkomprimiert abgelegt.
- **Datensätze direkt in die Datei:** Der Datensatz läuft beim Schreiben durch
  den Kompressor direkt in das Segment; Länge und Prüfsumme kommen danach in den
  Rahmenkopf. Der Speicherbedarf bleibt so bei etwa einer Antwortgröße.
- **Zustandsdatei:** ETag, Last-Modified, Größe und letzter Erfolg je Strom
  überdauern Neustarts.

### 4.3 Fahrt-Schlüssel

DELFI, DB GTFS-RT und IRIS benennen dieselbe Fahrt unterschiedlich. Die Tabelle
`fahrt_zuordnung` verbindet die Kennungen über Betriebstag, Betreiber,
Zugnummer bzw. Linie und erste Abfahrt zu einer internen Fahrt-ID. Fahrten ohne
eindeutige Zuordnung behalten ihre Quell-ID und werden gezählt
(Zuordnungsquote).

## 5. Datenmodell (ClickHouse)

| Tabelle | Inhalt | Zeilen pro Tag (Schätzung) |
|---|---|---|
| `halt_ereignis` | Endstand je Fahrt und Halt: Soll- und Ist-Zeiten, Gleis Soll/Ist, Ausfall, Zusatzhalt, Quelle | ca. 15 Mio. |
| `prognose_aenderung` | Jede Prognoseänderung mit dem Zeitpunkt, an dem sie bekannt war | ca. 30 bis 40 Mio. |
| `meldung` | Störungen, Ersatzverkehr, Umleitungen mit Gültigkeit und betroffenen Halten und Linien | klein |
| `aufzug_status` | Statuswechsel von Aufzügen und Rolltreppen | klein |
| `stammdaten_haltestelle`, `stammdaten_linie`, `stammdaten_betreiber` | versioniert mit gültig-von/bis | klein |
| `fahrt_zuordnung` | Quell-Kennungen → interne Fahrt-ID | ca. 1 Mio. |
| `messluecke` | Quelle, von, bis, Grund | sehr klein |

Speicherregeln:

- Haltestellen, Linien und Betreiber als interne Ganzzahl-IDs, Texte nur in den
  Stammdaten. Wiederkehrende Texte als `LowCardinality`.
- Zeiten als UTC-Sekunden, Verspätungen als `Int16`-Sekunden, mit
  Delta-Kodierung und zstd je Spalte.
- Partitionen pro Monat, Sortierschlüssel nach Betriebstag, Haltestelle, Fahrt.
- `halt_ereignis` als `ReplacingMergeTree`: Der jüngste Stand je Fahrt und Halt
  gewinnt.

Speicherbedarf pro Jahr (Schätzung vor dem Messlauf):

| Teil | pro Jahr |
|---|---|
| ClickHouse | 150 bis 250 GB |
| Rohdaten | 0,5 bis 1,5 TB |

Der Messlauf (Abschnitt 10) ersetzt die Schätzung durch Messwerte.

## 6. Fehlerbehandlung

| Fall | Verhalten |
|---|---|
| Quelle antwortet nicht oder mit 5xx | Neuer Versuch mit wachsendem Abstand. Nach einer einstellbaren Zahl von Fehlversuchen pausiert die Quelle (Schutzschalter), eine `messluecke` wird angelegt |
| 429 oder Kontingent erschöpft | Der Planer drosselt diese Quelle auf ihr Restbudget, die anderen laufen weiter |
| Parser scheitert an einer Antwort | Antwort in die Quarantäne, Zähler und Warnung. Nach einem Fix wird die Quarantäne neu eingelesen |
| ClickHouse nicht erreichbar | Der Parser hält seine Position im Rohspeicher und holt nach, sobald die Datenbank erreichbar ist |
| Unbekannte Felder | Bleiben im Rohspeicher erhalten, werden gezählt und als Formatänderung gemeldet |
| Datenträger fast voll | Warnung ab erster Schwelle. Ab zweiter Schwelle wird die Quarantäne begrenzt. Rohdaten bleiben unangetastet |
| Ungültige Einstellung beim Start | Start bricht ab, die Meldung nennt Einstellung, Wert, erlaubten Bereich |

Meldungen nennen Quelle, Ursache und nächsten Schritt. Beispiel:

> DB Timetables: Tageskontingent erschöpft (429). Abrufe pausieren bis
> 00:00 UTC. Kontingent im DB API Marketplace erhöhen oder Intervall in
> `quellen.iris.intervall` vergrößern.

Zugangsdaten erscheinen nie in Meldungen oder Logs.

## 7. Betrieb

- **Docker Compose** mit `sammler`, `parser`, `clickhouse`.
- **Zeit:** Alles in UTC, Server per NTP synchronisiert.
- **Überwachung:** `/health`, `/metrics` (Prometheus-Format), interne
  Statusseite je Quelle (letzter Abruf, Abrufe pro Minute, Restbudget, offene
  Lücken, Speicherstand). Erreichbar über VPN oder SSH-Tunnel.
- **Benachrichtigung** bei Lücken und Speicherwarnungen per E-Mail oder ntfy.
- **Sicherung:** Abgeschlossene Rohsegmente täglich inkrementell auf ein externes
  Ziel. Wöchentlich `clickhouse-backup`. ClickHouse lässt sich außerdem
  vollständig aus den Rohdaten neu aufbauen (`fahrtenschreiber neuaufbau`).
- **Zugangsdaten** in `.env` außerhalb des Repos.
- **Konten:** Teilprojekt 1 hat keine Konten. Konten und Ersteinrichtung mit
  Admin-Konto kommen mit Teilprojekt 3.

## 8. Einstellungen

Alle Werte stehen mit Vorgabe an einer Stelle
(`internal/einstellungen/vorgaben.go`), Grenzen und Prüfung in
`internal/einstellungen/pruefen.go`, die Beschreibung jeder Einstellung in
`deploy/fahrtenschreiber.beispiel.toml`. Überschreiben lassen sie sich per
Konfigurationsdatei (`fahrtenschreiber.toml`) und Umgebungsvariable
(`FS__ABSCHNITT__SCHLUESSEL`). Auswahl:

| Einstellung | Vorgabe | Grenzen |
|---|---|---|
| `quellen.<name>.aktiv` | je Quelle laut Abschnitt 3 | ja/nein |
| `quellen.<name>.url` | offizielle Adresse | gültige URL |
| `quellen.<name>.intervall` | laut Abschnitt 3 | 1 s bis 24 h |
| `quellen.<name>.budget_pro_tag` | laut Tarif | ≥ 0 |
| `quellen.<name>.wiederholungen` | 5 | 0 bis 20 |
| `quellen.<name>.schutzschalter_pause` | 5 min | 10 s bis 6 h |
| `quellen.iris.bahnhofsliste` | alle Bahnhöfe aus StaDa | Liste von EVA-Nummern oder Muster |
| `rohspeicher.pfad` | `/daten/roh` | beschreibbares Verzeichnis |
| `rohspeicher.vollstand_abstand` | 1 h | 1 min bis 24 h |
| `rohspeicher.zstd_stufe` | 19 | 1 bis 22 |
| `schreiber.buendelgroesse` | 100 000 Zeilen | 1 000 bis 10 Mio. |
| `speicher.warnschwelle` | 85 % | 50 bis 99 % |
| `speicher.notschwelle` | 95 % | Warnschwelle bis 99 % |
| `benachrichtigung.ziele` | leer | Liste aus E-Mail-Adressen und ntfy-Themen |

## 9. Tests

| Ebene | Prüfung |
|---|---|
| Adapter | Echte aufgezeichnete Antworten als Testdaten, mit Ausfall, Zusatzfahrt, Gleiswechsel, Ersatzverkehr |
| Rohspeicher | Bitgenaue Wiederherstellung aus Vollstand plus Änderungen |
| Parser | Referenztests: Rohantwort hinein, erwartete Zeilen heraus |
| Fahrt-Schlüssel | Zuordnung über DELFI, DB GTFS-RT und IRIS mit echten Beispielen, auch an Fahrplanwechseltagen |
| Fehlerfälle | Testserver mit 429, 5xx, Zeitüberschreitung, kaputtem Inhalt: Drosselung, Schutzschalter, Lücken, Quarantäne |
| Einstellungen | Gültige, ungültige und von der Vorgabe abweichende Werte, mit Prüfung der Fehlermeldung |
| Neuaufbau | Tabellen aus Rohdaten neu aufbauen und mit den laufend befüllten vergleichen |

Integrationstests starten ClickHouse in einem Container.

## 10. Messlauf

Der Sammler läuft eine Woche mit allen Quellen auf einem kleinen Server.
Gemessen wird:

1. Rohdaten in Byte pro Tag und Quelle, vor und nach Abgleich und Kompression
2. Zeilen pro Tag und Speicher je ClickHouse-Tabelle
3. Verbrauch der API-Kontingente und passende Abrufintervalle
4. Zuordnungsquote der Bahnfahrten über alle Quellen
5. Lücken und Fehler je Quelle

Ergebnis: Servergröße, Standard-Intervalle und Hochrechnung des Speicherbedarfs
auf ein Jahr.

## 11. Abgrenzung

Teil späterer Teilprojekte: Routing und Reisezeitberechnung (2), Abfrage-Editor
und Konten (3), Buchung und Zuverlässigkeitswert (4).

## Quellen

- [RIS::Journeys, DB API Marketplace](https://developers.deutschebahn.com/db-api-marketplace/apis/product/ris-journeys-transporteure)
- [GTFS und GTFS-RT, DB Developer Docs](https://developer-docs.deutschebahn.com/doku/datenstroeme/stroeme-gtfs-10582270)
- [gtfs.de Realtime](https://gtfs.de/de/realtime/)
- [delay_bahn Issue #7](https://github.com/sha2nkt/delay_bahn/issues/7)
