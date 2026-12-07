# Recherche Datenquellen und Bibliotheken

Stand: 05.10.2026. Grundlage für Spec und Plan von Teilprojekt 1.

## Ergebnisse Datenquellen

| Quelle | Befund | Folge |
|---|---|---|
| DB RIS::Journeys | Kostenpflichtige Pakete XS bis XL: je 100 Abrufe/s, Tageskontingent 5.000 bis 500.000. Liefert Fahrtdetails, plant keine Verbindungen von A nach B | Optional, mit Teilprojekt 2 |
| DB RIS::Connections | Nur für Vertriebspartner der DB, Preis auf Anfrage | Ausgeschlossen |
| DB Fahrplan-Free | Eingestellt | Entfällt |
| bahn.de-interne Schnittstellen (vendo/movas) | Inoffiziell. Laut Erfahrungsbericht sperrt bahn.de Adressen aus Rechenzentren über IP-Reputation | Ausgeschlossen |
| DB GTFS und GTFS-RT | Eigene Ströme für DB Fernverkehr und mehrere DB-Regio-Bereiche inkl. S-Bahnen Berlin, Hamburg, München, Rhein-Main, Stuttgart. GTFS-RT: Verspätungen, Halt-Ausfälle, Zusatzfahrten, Gleiswechsel. Zugang per Header `DB-Api-Key`. Empfehlung der DB: GTFS alle 5 min, GTFS-RT alle 20 s, jeweils mit ETag. Kontakt ris-gtfs@deutschebahn.com | Quelle 3. URLs und Konditionen nach Anmeldung eintragen |
| gtfs.de GTFS-RT | `https://realtime.gtfs.de/realtime-free.pb`, TripUpdates und ServiceAlerts, Aktualisierung alle 10 s, kostenlos, aus offen lizenzierten Betreiberdaten | Quelle 2 |
| DELFI GTFS (über gtfs.de) | Bundesweiter Sollfahrplan aus dem DELFI-NeTEx-Datensatz: Busse, Bahnen aller Betreiber, U-Bahnen, Straßenbahnen | Quelle 1 |
| DELFI, Pflicht ab 01.12.2026 | Dynamische Fahrplandaten (kurzfristige Änderungen, Umleitungen, Zusatzfahrten) müssen bereitgestellt werden | Neue Echtzeitquellen ab Dezember prüfen |
| Transitous | Gemeinschaftsbetriebene MOTIS-Instanz auf DELFI-GTFS, ohne Preisdaten | Kandidat für Teilprojekt 2 (Routing) |

Offen, zu klären bei der Anmeldung im DB API Marketplace: Kontingente für
Timetables (IRIS), FaSta, StaDa, RIS::Stations und die URLs der DB-GTFS-RT-Ströme.

## Nachtrag 06.10.2026: Zugang zu DB GTFS und GTFS-RT

Der Maintainer hat beim Anmelden festgestellt: Im Katalog des DB API Marketplace
sind die GTFS-Ströme nicht aufgeführt. Die Doku der DB bestätigt einen eigenen
Weg:

| Punkt | Befund |
|---|---|
| Server | `https://gtfs-datenstroeme.tech.deutschebahn.com/<mandant>/<datei>`, Beispiel `db-fernverkehr/gtfsrt_trip_updates.proto` |
| Dateien je Mandant | `gtfs.zip`, `gtfsrt_trip_updates.proto`, `gtfsrt_service_alerts.proto` |
| Mandanten | DB Fernverkehr; DB Regio Baden-Württemberg, Bayern, Mitte, Netze, Nord, Nordost, Nordrhein-Westfalen, Start, Südost; S-Bahn Berlin, Hamburg, München, Rhein-Main, Stuttgart |
| Zugang | Nur Header `DB-Api-Key`, ohne `DB-Client-Id`. Wie der Schlüssel vergeben wird, sagt die Doku nicht; Ansprechpartner ist ris-gtfs@deutschebahn.com |
| Abrufintervall laut DB | GTFS alle 5 min, GTFS-RT alle 20 s, jeweils mit ETag |
| Bekannte URL | nur für `db-fernverkehr`; die Pfade der übrigen Mandanten stehen nicht in der Doku |

Folgen für den Code (vor dem Einschalten der Quellen umsetzen):

- Neuer Zugang `db_gtfs` mit eigener Umgebungsvariable `DB_GTFS_API_KEY`, der nur `DB-Api-Key` sendet. Der Schlüssel kann sich vom Marketplace-Schlüssel unterscheiden.
- `db_gtfs_rt` bekommt je Mandant zwei URLs (TripUpdates und ServiceAlerts), `db_gtfs` je Mandant `gtfs.zip`.
- Die Mandanten-Pfade bei ris-gtfs@deutschebahn.com erfragen, zusammen mit dem Schlüssel.

## Nachtrag 06.10.2026: OpenStation (DB InfraGO)

Hinweis von Maintainer: https://github.com/dbinfrago/openstation-docs. OpenStation
ist die offene Datenplattform von DB InfraGO für die Infrastruktur der
Personenbahnhöfe.

| Punkt | Befund |
|---|---|
| Inhalt | Bahnhofsinfrastruktur (Bahnsteige, Zugänge, Ausstattung, Organisation von DB InfraGO) als NeTEx; Echtzeitstatus der Anlagen (Aufzüge und weitere Ausstattung) als SIRI Facility Monitoring |
| Lizenz | Daten und Doku CC0, Code Apache 2.0 |
| Weg 1: Mobilithek (für Dauerbetrieb empfohlen) | ohne Zugangsdaten, ohne Abrufgrenze, Ankündigung von Brüchen 9 Monate vorher |
| NeTEx | `https://bahnhof.de/daten/netex` → Weiterleitung auf Mobilithek, gzip, 18,8 MB übertragen (gemessen 05.10.2026 22:38 UTC) |
| SIRI-Lite FM | `https://bahnhof.de/daten/siri-lite/fm.xml` → Weiterleitung auf Mobilithek, rund 1,0 MB XML, 28 KB gzip übertragen; je Anlage ein `<FacilityCondition>` mit `FacilityRef` und `Status` |
| Weg 2: DB API Marketplace | `…/apis/open-station/v1/netex` und `…/v1/siri-lite/fm.xml`, mit Client-ID und Secret, Abrufgrenzen |
| Kopfzeilen | `Cache-Control: no-cache`, ohne ETag und Last-Modified: jeder Abruf liefert die volle Datei |
| JSON-Varianten | angekündigt für Ende 2026 / Anfang 2027 |
| Kontakt | opendata.infrago@deutschebahn.com |

Folgen:

- Zwei neue Quellen ohne Zugangsdaten: `openstation_netex` (Stammdaten) und
  `openstation_siri` (Anlagenstatus). Damit liegen Aufzugsstörungen auch ohne
  FaSta-Abo vor.
- Weil kein ETag kommt, trägt der Abgleich im Rohspeicher die ganze Ersparnis.
  Dafür lohnt eine Zerlegung je `<FacilityCondition>`.

## Ergebnisse Bibliotheken (geprüft am 05.10.2026 mit `go doc`)

| Modul | Version | Genutzt für |
|---|---|---|
| Go | 1.27.0 (lokal) | Sprache |
| github.com/klauspost/compress | v1.20.1 | `zstd` (Kompression, `EncoderLevelFromZstd`, `WithEncoderDict`, `WithDecoderDicts`), `dict.BuildZstdDict` (Wörterbuch trainieren) |
| github.com/pelletier/go-toml/v2 | v2.4.3 | Konfigurationsdatei |
| github.com/shirou/gopsutil/v4 | v4.26.9 | Belegung des Datenträgers, auch unter Windows |
| github.com/prometheus/client_golang | v1.24.1 | `/metrics` |
| golang.org/x/time | v0.16.0 | Abrufe pro Minute begrenzen (`rate`) |
| google.golang.org/protobuf | v1.36.12 | `protowire` zum Zerlegen von GTFS-RT ohne Neukodierung |

Hinweis: zstd-Stufen 1 bis 22 werden über `zstd.EncoderLevelFromZstd` auf die
vier Stufen der Go-Bibliothek abgebildet.

## Quellen

- [RIS::Journeys, DB API Marketplace](https://developers.deutschebahn.com/db-api-marketplace/apis/product/ris-journeys-transporteure)
- [GTFS und GTFS-RT, DB Developer Docs](https://developer-docs.deutschebahn.com/doku/datenstroeme/stroeme-gtfs-10582270)
- [gtfs.de Realtime](https://gtfs.de/de/realtime/)
- [delay_bahn Issue #7: Erfahrungen mit DB-APIs und Transitous](https://github.com/sha2nkt/delay_bahn/issues/7)
