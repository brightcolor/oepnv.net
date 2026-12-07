# Fahrtenschreiber – Teilprojekt 2: Rekonstruktion von Reisen

Stand: 06.10.2026 · Status: freigegeben (Abschnitte 1–3 vom Maintainer, Abschnitt 4 und
alles Weitere: „mach wie du denkst und ziehs durch ohne zwischenstopps“).

## 1. Ziel

Für eine Reise von A nach B mit Abfahrt zum Zeitpunkt T₀ beantwortet die Auskunft
im Nachhinein:

| Ankunft | Bedeutung |
|---|---|
| Soll | laut Fahrplan |
| Realistisch | ein Reisender plant mit dem damals bekannten Wissen, fährt los und plant bei verpasstem Anschluss oder Ausfall neu |
| Rückblickend bestmöglich | mit den tatsächlichen Zeiten und allen Ausfällen |

Dazu je Fassung der Reiseverlauf. Zuerst die Einzelabfrage, die Massenauswertung
folgt mit eigener Spec. Netz: gesamter ÖPNV aus DELFI, Start und Ziel als Adresse,
Koordinate oder Halt.

## 2. Bausteine (Paket `internal/rekonstruktion`)

| Datei | Aufgabe |
|---|---|
| `modell.go` | Halte, Fahrten mit Soll-Zeiten, Kalender; aktive Fahrten je Betriebstag |
| `laden.go` | Schnittstelle `Quelle` und Laden aus ClickHouse (Fahrplan, Echtzeit, Meldungen) |
| `zeitleiste.go` | Echtzeit je Betriebstag kompakt: je Fahrt die Änderungen (Halt, Abrufzeit, Verspätung an/ab, Status); Lage einer Fahrt „Stand um t“ und „Ist“ |
| `netz.go` | Gitter über die Halte, Halte im Umkreis, Umstiege und Fußwege |
| `router.go` | Connection Scan: früheste Ankunft, Rückverfolgung des Wegs |
| `reisender.go` | Simulation des realistischen Reisenden |
| `auskunft.go` | Ablauf einer Anfrage, Zwischenspeicher für Tage, Nachladen |
| `geo.go`, `namen.go` | Ort aus Text: `lat,lon`, `halt:<stop_id>`, Haltestellenname (eigene Suche, Kürzel ausgeschrieben) oder Adresse über Photon |
| `http.go` | HTTP-Schnittstelle |

Befehle: `auskunft` (Dienst) und `reise` (fragt den Dienst, gibt Text oder JSON aus).
Compose-Dienst `auskunft` mit Status und API auf `127.0.0.1:8082`.

## 3. Zeitmodell

- **Soll**: DELFI-Fahrplan (`auskunft.fahrplan_quelle`, Vorgabe `delfi_gtfs`) in der
  neuesten geladenen Version. Aktive Fahrten nach Kalender und Ausnahmen des
  Betriebstags; GTFS-Zeiten zählen ab Mittag minus 12 h Ortszeit. Die erste Fassung
  hält eine Version; ältere Versionen für frühere Tage folgen, sobald es sie gibt.
- **Stand um t**: je Halt die letzte Änderung aus `echtzeit_aenderung`
  (`auskunft.echtzeit_quellen`, Vorgabe `gtfsde_rt`, deren Trip-IDs zu DELFI passen) mit
  Abrufzeit ≤ t. Halte ohne Angabe übernehmen die Verspätung des vorigen Halts derselben
  Fahrt; vor der ersten Angabe gilt das Soll. Status 2 (keine Daten) zählt als Soll.
- **Ist**: die letzte bekannte Änderung je Halt.
- **Ausfälle**: Halt mit Status 1 (ausgelassen) ist nicht bedient; Fahrt mit Status 3
  fällt ganz aus. Beides gilt ab der Abrufzeit, mit der es bekannt wurde.
- Verspätungen liegen kompakt als Sekunden in `int16` vor (± 9 h, größere Werte werden
  begrenzt). Zusätzliche Fahrten außerhalb des Fahrplans bleiben außen vor.
- Fahrten ohne Echtzeit: Ist = Soll, Markierung „ohne Echtzeit“; das Ergebnis nennt
  den Anteil der Fahrzeit ohne Echtzeit.
- Meldungen (`meldung`) zu genutzten Fahrten und Linien hängen am Abschnitt.

## 4. Router und Reisender

- Connection Scan über die Verbindungen der Fahrten im Suchfenster
  (`auskunft.suchfenster`, Vorgabe 2 h; reicht es nicht, verdoppelt bis
  `auskunft.max_reisedauer`, Vorgabe 24 h). Ziel: früheste Ankunft.
- Umstiege: am selben Halt `umstieg_halt` (2 min); zwischen Halten derselben Station
  höchstens `umstieg_station` (5 min) oder der Fußweg, wenn länger; zu anderen Halten im
  Umkreis `fussweg_radius` (400 m): Luftlinie × `umwegfaktor` (130 %) bei
  `gehgeschwindigkeit` (75 m/min) plus `umstieg_halt`.
- Zugang von Start und Ziel: Halte im Umkreis `zugang_radius` (1.000 m), höchstens
  `zugang_max` (12), Fußweg wie oben.
- Reisender: entscheidet nach „Stand um t“, was passiert, bestimmen die Ist-Zeiten.
  Neuplanung bei Ankunft am Umstiegshalt, wenn der Anschluss nach damaligem Wissen nicht
  mehr klappt; bei Ausfallmeldung während des Wartens zum Zeitpunkt der Meldung; bei
  verpasstem Zug. Ausgelassener Zielhalt der Fahrt: Ausstieg am letzten bedienten Halt
  davor. Höchstens `max_neuplanungen` (10). Kein Wechsel während der Fahrt.

## 5. Schnittstelle

`GET /reise?von=<Ort>&nach=<Ort>&ab=<Zeit>`; `<Zeit>` als RFC 3339 oder
`JJJJ-MM-TT HH:MM` in Ortszeit. Antwort JSON: Orte, je Fassung Ankunft, Dauer,
Umstiege, Abschnitte (Fahrt oder Fußweg mit Halten, Soll- und genutzten Zeiten,
Linie, Ziel, Echtzeit ja/nein, Meldungen); beim Reisenden zusätzlich Ereignisse,
Neuplanungen, verpasste Anschlüsse und ob er ankam. `GET /health` mit Ladezustand.

Fehler mit Ursache und nächstem Schritt, etwa: Ort nicht gefunden, kein Halt im
Umkreis, Tag außerhalb des Fahrplans, Fahrplan wird noch geladen (503).

## 6. Einstellungen (Abschnitt `[auskunft]`)

`adresse`, `fahrplan_quelle`, `echtzeit_quellen`, `zeitzone`, `tage_im_speicher` (3),
`nachladen` (1 min), `suchfenster`, `max_reisedauer`, `umstieg_halt`,
`umstieg_station`, `fussweg_radius`, `umwegfaktor`, `gehgeschwindigkeit`,
`zugang_radius`, `zugang_max`, `max_neuplanungen`, `verspaetung_puffer` (3 h),
`photon_url` (`https://photon.komoot.io/api`), `photon_parameter`, `geo_zeitlimit`
(10 s), `stoerungs_woerter`. Alle mit Grenzen und Prüfung.

## 7. Tests

Router, Zeitleiste und Reisender an kleinen erfundenen Netzen (Umstiegszeiten,
Fußweg, Weiterfahrt in derselben Fahrt, Verspätung erst ab Abrufzeit bekannt,
Ausfall während des Wartens, verpasster Anschluss, ausgelassener Zielhalt);
Geo mit Testserver; HTTP mit Fälschung. Danach echte Anfragen auf
oepnv.net.
