# Fahrtenschreiber – Dimensionen, Kombinationen und Karte (Skizze zu Teilprojekt 3)

Stand: 06.10.2026 · Status: Skizze mit Vorschau (`internal/editor/web/vorschau.html`,
Reiter „Karte“ und „Kombinieren“), wartet auf Freigabe durch den Maintainer.

## Grundidee

Jede Ankunft, Abfahrt und Reise bekommt Zusammenhang: wann, wo, unter welchen
Bedingungen, mit welchem Fahrzeug und Fahrplan, mit welchem Wissensstand. Jede
Dimension zerlegt eine Kennzahl in Stufen („trocken, Regen, Starkregen, Schnee“).
Zwei oder mehr Dimensionen lassen sich verbinden: als Kreuztabelle, als kleine
Vielfache, als Bedingung oder als Karte.

**Verknüpfung über den Ort:** Die Halte-IDs von DELFI tragen den amtlichen
Gemeindeschlüssel (`de:06633:201485` = Hessen, Landkreis Kassel). Bundesland, Kreis,
Gemeinde, Raumtyp und Verbund ergeben sich daraus. Wetter, Pegel und Warnungen hängen
über die nächste Messstation oder die DWD-Warnzelle am Halt.

## Kennzahlen

| Kennzahl | Einheit | Grundlage |
|---|---|---|
| Pünktlichkeit | % der Ankünfte bis zur Toleranz | Ist-Ankunft je Halt |
| Mittlere Verspätung, 90-%-Wert | Minuten | Ist-Ankunft je Halt |
| Ausfallquote | % ausgefallener oder ausgelassener Halte | Echtzeit, IRIS |
| Anschlussquote | % geklappter Umstiege bei gegebener Übergangszeit | Ist-Zeiten zweier Fahrten am Knoten |
| Reisezeit-Aufschlag | Minuten gegenüber Soll | Rekonstruktion (realistisch, rückblickend) |
| Prognosegüte | Minuten Abweichung der Prognose vom Ist, Vorlauf der ersten Meldung | Zeitleiste der Echtzeit |
| Verfügbarkeit von Aufzügen und Rolltreppen | % der Zeit in Betrieb | `anlage_status` |

## Katalog der Dimensionen

Stufe 1: sofort aus vorhandenen oder frei ladbaren Daten. Stufe 2: braucht eine
gepflegte Liste oder Zuordnung. Stufe 3: Forschung, später.

### Zeit

| Dimension | Stufen | Quelle | Stufe |
|---|---|---|---|
| Wochentag | Mo bis So | berechnet | 1 |
| Tageszeit | Nacht, Berufsverkehr früh, Vormittag, Mittag, Berufsverkehr spät, Abend | berechnet | 1 |
| Monat, Jahreszeit | Winter, Frühling, Sommer, Herbst | berechnet | 1 |
| Laubsaison | ja, nein (Mitte Oktober bis Ende November, einstellbar) | berechnet | 1 |
| Hell oder dunkel | Sonnenstand am Halt | berechnet | 2 |
| Rund um den Fahrplanwechsel | erste Wochen nach dem Wechsel im Dezember | berechnet | 2 |

### Kalender und Gesellschaft

| Dimension | Stufen | Quelle | Stufe |
|---|---|---|---|
| Schulferien je Bundesland | Schulzeit, Ferien, erster und letzter Ferientag | OpenHolidays (geprüft) | 1 |
| Feiertage je Bundesland | normal, Tag davor, Feiertag, Brückentag | feiertage-api.de, OpenHolidays (geprüft) | 1 |
| Semesterzeit | Vorlesungszeit, vorlesungsfrei (Hochschulstädte) | gepflegte Liste | 2 |
| Großereignis am Ort | keins, Fußball, Messe, Volksfest, Konzert oder Festival | OpenLigaDB (geprüft), gepflegte Listen | 2 |
| Streik | keiner, Bahnstreik, ÖPNV-Streik | Ereigniskalender | 2 |
| Politische Ereignisse | Gipfel, Staatsbesuch, Demonstration, Wahl | Ereigniskalender | 2 |
| Tarif- und Ticketereignisse | Einführung oder Preisänderung von Tickets | Ereigniskalender | 3 |

### Wetter und Natur

| Dimension | Stufen | Quelle | Stufe |
|---|---|---|---|
| Niederschlag | trocken, Regen, Starkregen, Schnee | Bright Sky / DWD stündlich (geprüft) | 1 |
| Wind | ruhig, Böen, Sturm | Bright Sky / DWD | 1 |
| Temperatur | Frost, kühl, mild, warm, Hitze über 30 °C (Grenzen einstellbar) | Bright Sky / DWD | 1 |
| Unwetterwarnung | keine, gelb, orange, rot, violett | aufgezeichnet (`dwd_warnung`) | 1 |
| Gewitter, Nebel, Glätte | ja, nein | DWD-Warnungen, Bright Sky | 1 |
| Hochwasser | normal, erhöhter Pegel, Meldestufe | PEGELONLINE (geprüft) | 2 |

### Infrastruktur

| Dimension | Stufen | Quelle | Stufe |
|---|---|---|---|
| Bahnhofskategorie | 1–2, 3–4, 5–7 | aufgezeichnet (StaDa, `category`, geprüft) | 1 |
| Knotengröße | Zahl der Linien und Bahnsteige | Fahrplan, NeTEx | 1 |
| Baustelle | keine, in der Nähe, auf der Strecke | Meldungen, Autobahn, gepflegte Liste der Großbaustellen | 2 |
| Auslastung der Strecke | Züge je Stunde und Richtung: niedrig, mittel, hoch | aus dem Fahrplan berechnet | 2 |
| Gleise | eingleisig, zweigleisig, mehr | OpenStreetMap | 3 |
| Streckenart | Neubau, Ausbau, Bestand; Höchstgeschwindigkeit; elektrifiziert | OpenStreetMap | 3 |
| Bahnübergänge, Tunnel, Brücken je Abschnitt | Anzahl | OpenStreetMap | 3 |

### Betrieb und Fahrplan

| Dimension | Stufen | Quelle | Stufe |
|---|---|---|---|
| Produkt | Fernverkehr, Regionalverkehr, S-Bahn, U-Bahn und Straßenbahn, Bus | Fahrplan | 1 |
| Betreiber, Linie | je Betreiber oder Linie | Fahrplan | 1 |
| Startverspätung | pünktlich gestartet, verspätet gestartet | Echtzeit | 1 |
| Position im Laufweg | Anfang, Mitte, Ende | Fahrplan | 1 |
| Takt der Linie | alle 10, 20, 30, 60 Minuten, seltener | Fahrplan | 1 |
| Wendezeit vor der Fahrt | knapp, ausreichend (Fahrzeugumlauf, wo die Echtzeit Fahrzeuge nennt) | Echtzeit, Fahrplan | 2 |
| Fahrzeitreserve | knapp, normal, großzügig (Soll gegen schnellste beobachtete Fahrt) | berechnet | 2 |
| Ersatzverkehr | ja, nein | Meldungen | 2 |

### Raum

| Dimension | Stufen | Quelle | Stufe |
|---|---|---|---|
| Bundesland, Kreis, Gemeinde | amtlicher Schlüssel | Halte-ID (DHID) | 1 |
| Verkehrsverbund | je Verbund | Fahrplan-Betreiber, regionale Feeds | 2 |
| Raumtyp | Großstadt, städtisch, ländlich | BBSR-Kreistypen | 2 |
| Grenznähe | ja, nein | Lage | 2 |

### Information und Datenqualität

| Dimension | Stufen | Quelle | Stufe |
|---|---|---|---|
| Echtzeit vorhanden | ja, nein | Zeitleiste | 1 |
| Vorlauf der Meldung | über 30 Minuten vorher, 10–30, unter 10, erst bei Ankunft | Zeitleiste | 1 |
| Datenlücke | keine, in der Nähe | `messluecke` | 1 |

## Dimensionen verbinden

| Form | Beispiel | Darstellung |
|---|---|---|
| Aufteilen nach zwei Dimensionen | Pünktlichkeit nach Wetter und Tageszeit | Kreuztabelle als Wärmebild, jede Zelle mit Wert und Zahl der Fahrten |
| Dritte Dimension | … je Produkt | kleine Vielfache: eine Kreuztabelle je Stufe |
| Bedingung | nur in den Ferien, nur Fernverkehr | Filterbausteine im Satz („Nur wenn …“) |
| Wechselwirkung | Kostet Sturm werktags mehr als am Wochenende? | Satz und Pfeildiagramm: Wirkung von A je Stufe von B |
| Was wirkt am stärksten? | alle Dimensionen gegen eine Kennzahl | Rangliste der Spannweite, später ein Entscheidungsbaum |
| Karte mit Dimension | Unterschied Regen gegen trocken je Bahnhof | Bahnhöfe nach der Differenz gefärbt |
| Zeitreihe mit Dimension | Pünktlichkeit je Tag, Ferien und Feiertage als Bänder | Linie mit hinterlegten Bändern |

**Belastbarkeit:** Jede Zelle nennt die Zahl der Fahrten. Zellen mit zu wenigen Fahrten
(`editor.mindestfahrten`, Vorgabe 200) erscheinen schraffiert und fließen nicht in
Erkenntnissätze ein. Unterschiede gelten als Erkenntnis, wenn sie eine Schwelle
überschreiten (`editor.erkenntnis_schwelle`, Vorgabe 5 Prozentpunkte).

## Datenmodell

| Tabelle | Inhalt |
|---|---|
| `ankunft` (Faktentabelle) | je Betriebstag, Fahrt und Halt: Soll, Ist, Verspätung, Ausfall, Vorlauf der ersten Meldung; gefüllt aus Echtzeit und IRIS |
| `halt_merkmal` | je Halt: Gemeindeschlüssel, Bundesland, Raumtyp, Bahnhofskategorie, nächste Wetterstation, Warnzelle, Pegel |
| `fahrt_merkmal` | je Fahrt: Produkt, Betreiber, Linie, Takt, Laufweglänge |
| `tag_merkmal` | je Datum und Bundesland: Ferien, Feiertag, Brückentag, Semester |
| `wetter_stunde` | je Station und Stunde: Niederschlag, Wind, Temperatur, Gewitter, Nebel |
| `ereignis` | Ereigniskalender: Art, Titel, Zeitraum, Region oder Korridor, Quelle, angelegt von |

**Dimensionsverzeichnis:** Jede Dimension steht als Eintrag in einer Datei im Repo
(Name, Gruppe, Beschreibung, Stufen mit Grenzen, Ausdruck und Verknüpfungsweg zur
Faktentabelle). Der Dienst setzt aus den gewählten Einträgen `GROUP BY`, `JOIN` und
`WHERE` zusammen. Eine neue Dimension ist ein neuer Eintrag; Grenzen wie „Hitze ab
30 °C“ sind Einstellungen.

## Visualisierungen

| Ansicht | Zeigt | Bedienung |
|---|---|---|
| Karte mit Zeitregler | Bahnhöfe nach Verspätung, Strecken nach Verspätungszuwachs, Ebenen für Baustellen, Warnungen, Ereignisse, Aufzüge | Datum, Uhrzeit, Abspielen, Klick für Details |
| Kreuztabelle | zwei Dimensionen gegen eine Kennzahl | Achsen tauschen, Zelle anklicken öffnet die Fahrten |
| Kleine Vielfache | dritte Dimension | Stufen der dritten Dimension nebeneinander |
| Rangliste der Einflüsse | welche Dimension die Kennzahl am stärksten verändert | Klick übernimmt die Dimension in die Kreuztabelle |
| Kalender-Raster | Pünktlichkeit je Tag über Monate | Klick öffnet den Tag in der Karte |
| Bildfahrplan | Soll- und Ist-Linien aller Züge einer Strecke | aus der Karte |
| Ausbreitung | Fortpflanzung einer Störung im Netz | Abspielen ab dem ersten Ereignis |

**Kartengrundlage:** MapLibre GL mit den Vektorkacheln von basemap.de (BKG,
Stil grau). Die Vorschau unter `/editor` zeichnet ein vereinfachtes Netz als SVG.

**Umgesetzt (06.10.2026):** `/karte` mit echten Daten bis zu Tram und Bus, Ebenen
Autobahn-Baustellen (Aufzeichnung, folgt dem Zeitregler) und NINA-Warnungen
(live). Details in `docs/betrieb.md`, Abschnitt „Verspätungskarte“. Offen aus der
Liste: Ereignisse, Aufzüge, Wetter als Ebene, NINA-Flächen aufzeichnen.

## Vorschau

Reiter „Karte“: Beispielnetz mit Tagesmuster, Sturmtief, Baustellen, Fußballspiel.
Reiter „Kombinieren“: Kennzahl, zwei oder drei Dimensionen aus dem Katalog,
Bedingungen, Kreuztabelle mit Fahrtenzahl, kleine Vielfache, Erkenntnissätze,
Wechselwirkung und Rangliste. Alle Werte stammen aus einem Beispielmodell und sind
als Beispiel gekennzeichnet.
