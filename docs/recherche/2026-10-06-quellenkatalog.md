# Quellenkatalog: alles, was sich aufzeichnen lässt

Stand: 06.10.2026. Vorgabe des Maintainers: „wir wollen soviele daten wie möglich
haben – was wir damit genau noch alles machen wollen wissen wir nicht daher
brauchen wir das alles“. Adressen mit „geprüft“ haben am 06.10.2026 mit HTTP 200
geantwortet.

## A. Offen, ohne Anmeldung

| Quelle | Inhalt | Adresse | Stand |
|---|---|---|---|
| gtfs.de Echtzeit | GTFS-RT bundesweit (TripUpdates, ServiceAlerts) | `realtime.gtfs.de/realtime-free.pb` | läuft |
| DELFI-GTFS über gtfs.de | Sollfahrplan bundesweit | `download.gtfs.de/germany/free/latest.zip` | läuft |
| OpenStation NeTEx und SIRI | Bahnhofsinfrastruktur, Anlagenstatus | `bahnhof.de/daten/netex`, `…/siri-lite/fm.xml` | läuft |
| VBB GTFS-RT | Echtzeit Berlin-Brandenburg, 6,2 MB | `production.gtfsrt.vbb.de/data` | geprüft |
| Regionale GTFS (35 Verbünde) | Sollfahrpläne mit eigenen Details (Formen, Haltepositionen), Liste auf gtfs.mfdz.de | z. B. VRR, VRS, VVS, MVV, MVG, KVV, VGN, VMT, VMS, NVBW | Liste geprüft |
| gtfs.de Teilfeeds | Nahverkehr, Regionalverkehr, Fernverkehr getrennt | `download.gtfs.de/germany/nv_free/latest.zip` u. a. | geprüft |
| DWD Beobachtungen (10 min) | Temperatur, Niederschlag, Wind, Sonne je Station, eine Zip je Station | `opendata.dwd.de/climate_environment/CDC/observations_germany/climate/10_minutes/…/now/` | geprüft |
| DWD Warnungen | Unwetterwarnungen als CAP | `opendata.dwd.de/weather/alerts/cap/COMMUNEUNION_DWD_STAT/` | geprüft |
| Bright Sky | DWD-Daten als JSON, ohne Schlüssel | `api.brightsky.dev` | geprüft, Alternative zu DWD-Rohdaten |
| Autobahn GmbH | Baustellen, Warnungen, Sperrungen, Ladesäulen je Autobahn | `verkehr.autobahn.de/o/autobahn/<A>/services/<dienst>` | geprüft |
| Feiertage | gesetzliche Feiertage je Land | `feiertage-api.de/api/?jahr=<JJJJ>` | geprüft |
| DB InfraGO Infrastrukturdaten | Streckennetz, Betriebsstellen, Bahnübergänge, Brücken, Tunnel (CC BY 4.0) | Mobilithek, Angebot 922109165921083392 | gefunden |
| Schweiz | GTFS der Schweiz (grenzüberschreitende Züge) | opentransportdata.swiss | gefunden |

## B. Kostenlos nach Anmeldung (Anmeldung nötig)

| Quelle | Inhalt | Anmeldung | Hinweis |
|---|---|---|---|
| **DELFI-Realtime** | bundesweite Echtzeit aus allen DELFI-Regionen als GTFS-RT und SIRI-ET | Mobilithek, Freischaltung durch DELFI e.V. | Laut DELFI ab Jahresende ohne Einschränkung. Wertvollste Echtzeitquelle für den ÖPNV |
| DELFI NeTEx | Sollfahrplan bundesweit in NeTEx, detailreicher als GTFS | opendata-oepnv.de | |
| DB Timetables (IRIS) | Plan, Änderungen, Meldungen je Bahnhof | DB API Marketplace | Gratis-Tarif 60 Abrufe/min (86.400/Tag). Alle 5.400 Bahnhöfe stündlich mit Plan bräuchten rund 130.000 Abrufe/Tag. Rotation muss priorisieren |
| DB StaDa, RIS::Stations | Bahnhofsstammdaten | DB API Marketplace | |
| DB FaSta | Aufzüge, Rolltreppen | DB API Marketplace | teilweise durch OpenStation SIRI abgedeckt |
| DB ISR Data Service | Bahnsteige, Betriebsstellen, Streckenabschnitte, Tunnel | DB API Marketplace | |
| DB Shared Mobility GBFS und MDS | Call a Bike: Fahrzeuge, Stationen | DB API Marketplace | |
| DB GTFS und GTFS-RT | 15 Mandanten (Fernverkehr, Regio, S-Bahnen) | Mail an ris-gtfs@deutschebahn.com | siehe Recherche Datenquellen |
| connect-info (NDS, NAH.SH) | GTFS Niedersachsen/Bremen, Schleswig-Holstein | Token bei connect-info | |
| RIS::Transports, Testzugang | Wagenreihung, Ausstattung | DB API Marketplace | 1.000 Abrufe/Tag; Zugang nur für Eisenbahnunternehmen und ausgewählte Dritte |

## C. Kostenpflichtig oder beschränkt

| Quelle | Inhalt | Bedingung |
|---|---|---|
| RIS::Boards (DB InfraGO Fahrwege) | Ab- und Ankünfte **aller** Betreiber im Netz der DB | Prüfung durch DB InfraGO, Preis auf Anfrage, 5.000 bis 500.000 Abrufe/Tag |
| RIS::Journeys (Transporteure und InfraGO) | Fahrtverläufe | kostenpflichtig, 5.000 bis 500.000 Abrufe/Tag |
| RIS::Transports | Wagenreihung | 4.200 bis 84.000 €/Jahr |
| RIS::Disruptions | aktive und geplante Störungskommunikation | nur Vertriebspartner der DB |
| RIS::Connections | Anschlüsse | nur Vertriebspartner der DB |

## D. Freie Wege zu Daten, die die DB sonst nur gegen Geld anbietet

Nachrecherche am 06.10.2026 auf Wunsch des Maintainers („die muss es auch so
irgendwo geben“). Jede Adresse wurde von zu Hause und vom Messserver (Rechenzentrum) abgerufen.

| Weg | Ersetzt | Ergebnis | Bewertung |
|---|---|---|---|
| **IRIS ohne Schlüssel** `https://iris.noncd.db.de/iris-tts/timetable/` (`plan/<eva>/<JJMMTT>/<HH>`, `fchg/<eva>`, `rchg/<eva>`, `station/<muster>`) | Timetables mit 60 Abrufen/min; weitgehend RIS::Boards für DB-Bahnhöfe (alle Betreiber an diesen Bahnhöfen), Fahrtverlauf über das Attribut `ppth`, Störungsmeldungen (HIM) | **funktioniert von beiden Standorten.** `fchg` Frankfurt Hbf: 376 KB mit 3.145 Meldungen. 60 Abrufe in 6 s ohne Drosselung. `station/*` liefert 24.805 Stationen, davon 16.878 mit `db="true"` | Die Quelle von Kriesel. Inoffiziell und laut Travel::Status::DE::IRIS seit 2024 als veraltet markiert; die DB kann sie abschalten. Abrufe maßvoll halten. Achtung: IRIS nutzt teils eigene EVA-Nummern (Berlin Hbf `8098160`, StaDa `8011160`), deshalb die Bahnhofsliste aus IRIS selbst nehmen |
| Transitous (MOTIS) `api.transitous.org` | Abfahrtstafeln und Verbindungssuche | funktioniert | Nutzungsbedingungen: nicht kommerziell, wenig Last (1 Abfrage/min für Tafeln). Für Massenaufzeichnung ungeeignet. Für Teilprojekt 2 besser: MOTIS selbst betreiben, gespeist aus DELFI-GTFS und den Echtzeitdaten |
| bahn.de (`int.bahn.de/web/api`, `www.bahn.de/web/api/reisebegleitung/wagenreihung`) | Verbindungen, Auslastung, Wagenreihung | **403 `OPS_BLOCKED`** von beiden Standorten | Bot-Schutz; wird nicht umgangen |
| bahnhof.de Boards `www.bahnhof.de/api/boards/…` | RIS::Boards | 404, Schnittstelle so nicht mehr vorhanden | entfällt |
| Regio Guide `regio-guide.de/@prd/zupo-travel-information/api/public/ri/…` | RIS::Boards, Auslastung | 200 mit leerer Antwort | entfällt vorerst |
| DB Navigator `app.vendo.noncd.db.de/mob/` | Tafeln, Wagenreihung | nicht getestet | Schnittstelle der App; Nutzung hieße die App nachzuahmen, das bleibt außen vor |

Was frei nicht zu bekommen ist:

- **Wagenreihung:** nur über RIS::Transports (Testzugang 1.000 Abrufe/Tag, Zugang
  für Eisenbahnunternehmen und ausgewählte Dritte) oder bezahlt.
- **Störungskommunikation wie in RIS::Disruptions:** frei gibt es dafür die
  HIM-Meldungen in IRIS, die ServiceAlerts in gtfs.de, DELFI und DB-GTFS-RT
  sowie den Anlagenstatus in OpenStation.
- **Anschlüsse wie in RIS::Connections:** lassen sich aus den aufgezeichneten
  Ist-Daten selbst berechnen (Teilprojekt 2).

Quellen:
[db-vendo-client, Übersicht der DB-Schnittstellen](https://github.com/public-transport/db-vendo-client/blob/main/docs/db-apis.md),
[Travel::Status::DE::IRIS](https://finalrewind.org/projects/Travel-Status-DE-IRIS/),
[db-iris (klegul)](https://github.com/klegul/db-iris),
[Transitous API](https://transitous.org/api/),
[Rate limits db-vendo-client, Issue #10](https://github.com/public-transport/db-vendo-client/issues/10),
[Travel::Status::DE::DBWagenreihung](https://finalrewind.org/projects/Travel-Status-DE-DBWagenreihung/).

## E. Stand des DB-Zugangs (06.10.2026, 01:28 UTC)

Der Maintainer hat Client-ID und API-Key auf dem Messserver in `deploy/.env` eingetragen.
Abrufe mit diesem Zugang:

| API | Ergebnis | Folge |
|---|---|---|
| StaDa `station-data/v2/stations` | 200, 5.409 Bahnhöfe | Quelle `stada` aktiv (täglich) |
| FaSta `fasta/v2/facilities` | 200 | Quelle `fasta` aktiv (alle 5 min) |
| Timetables `timetables/v1/…` | 200 | Reserve, falls IRIS ohne Schlüssel abgeschaltet wird |
| RIS::Stations `ris-stations/v1/stations` | erst 401, nach Freischaltung des Testzugangs 200: `stations?limit=10000` liefert alle 5.699 Stationen (3,4 MB) in einem Abruf; `platforms/<eva>` und `connecting-times/<eva>` je Bahnhof | Quelle `ris_stations` aktiv (täglich, rund 30 von 10.000 Abrufen/Monat). Bahnsteige und Umsteigezeiten brauchen 11.398 Abrufe je Durchlauf |
| OpenStation über den Marketplace | 401 | nicht nötig, läuft über die Mobilithek |
| Shared Mobility GBFS | Pfad nicht ermittelt | Free-Plan kostenlos (1.000 Abrufe/Tag). Pro-Plan ebenfalls kostenlos (bis 70.000/Tag, 2 Mio./Monat), Freigabe durch DB Connect per Mail an DBC.SharingAPI@deutschebahn.com mit Anwendungsname, Ansprechpartner, Name der Anwendung und Begründung |
| ISR Data Service | nicht abonniert | 1.846 €/Jahr, nur für Zugangsberechtigte nach ERegG; entfällt |

## Folgen für den Sammler

- Viele Quellen in A sind Verzeichnisse oder Listen: DWD legt je Station eine
  Datei ab, die Autobahn-API liefert erst die Liste der Autobahnen und dann je
  Autobahn mehrere Dienste. Dafür braucht der Sammler eine Quellenart, die eine
  Übersicht abruft, Schlüssel per Muster herausliest und daraus URLs bildet.
- Regionale GTFS und Teilfeeds sind Zip-Dateien und passen in die vorhandene
  Art `einfach` mit `kompression = "keine"`.

## Quellen

- [DB API Marketplace, Produktliste](https://developers.deutschebahn.com/db-api-marketplace/apis/product)
- [RIS::Boards (DB InfraGO Fahrwege)](https://developers.deutschebahn.com/db-api-marketplace/apis/product/ris-boards-netz)
- [RIS::Disruptions](https://developers.deutschebahn.com/db-api-marketplace/apis/product/ris-disruptions-transporteure)
- [RIS::Transports](https://developers.deutschebahn.com/db-api-marketplace/apis/product/ris-transports)
- [Timetables](https://developers.deutschebahn.com/db-api-marketplace/apis/product/timetables)
- [gtfs.de Echtzeit](https://gtfs.de/de/realtime/)
- [GTFS-Publikationen (MFDZ)](https://gtfs.mfdz.de/)
- [Offene Datensätze des VBB](https://unternehmen.vbb.de/digitale-services/datensaetze/)
- [Infrastrukturdaten der DB InfraGO (Mobilithek)](https://mobilithek.info/offers/922109165921083392)
- [Autobahn API](https://autobahn.api.bund.dev/)
- [Bright Sky](https://brightsky.dev/)
- [DELFI und Google, Echtzeitdaten 2026](https://connect-fahrplanauskunft.de/2026/03/17/delfi-e-v-und-google-bringen-deutschlandweite-oepnv-echtzeitdaten-auf-google-maps-2026/)
