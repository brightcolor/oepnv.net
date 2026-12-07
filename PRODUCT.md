# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Zwei gleichwertige Gruppen (bestätigt vom Maintainer, 08.10.2026):

- **Öffentlichkeit:** Interessierte, Presse, Fahrgäste. Sie wollen ohne Vorwissen verstehen, warum es im öffentlichen Verkehr hakt und wie sie trotzdem gut ankommen.
- **Analysten, allen voran der Maintainer:** graben tief, filtern, vergleichen, pivotieren und bauen eigene Abfragen.

Der Einstieg erzählt für alle; dahinter liegt das volle Werkzeug, ohne Seitenwechsel in eine andere Welt.

## Product Purpose

fahrtenschreiber zeichnet den öffentlichen Verkehr in Deutschland lückenlos auf (Sollfahrplan, Echtzeit, Ausfälle, Gleiswechsel, Meldungen, Aufzugsstörungen). Ziel (Maintainer, 08.10.2026): **verstehen, warum es hakt, und Muster erkennen, mit denen man trotzdem das Beste herausholt.** Es geht ausdrücklich nicht darum, die Bahn oder Verkehrsunternehmen an den Pranger zu stellen.

Die vier Leitfragen:
1. Warum hakt es? (Ursachen: Folgeverspätung, Engpässe, Bau, Technik, Wetter, Einwirkung von außen)
2. Wo entsteht es? (Abschnitte und Halte, an denen Minuten neu dazukommen)
3. Wann läuft es gut? (Tageszeit, Wochentag, Wetter)
4. Wie reise ich gut? (Umstiegspuffer, verlässliche Züge und Zeiten, wann sich Neuplanen lohnt)

Erfolg: Ein Mensch ohne Vorwissen versteht in wenigen Sätzen, was heute los war und was er daraus für seine Reise machen kann; wer tiefer will, findet jede Zahl bis zur Fahrt und zum Halt.

## Positioning

Eigene, vollständige Aufzeichnung aller Verkehrsmittel bundesweit (DELFI, IRIS, regionale Echtzeit), nicht nur Fernverkehr. Live-Lage und rückblickende Auswertung stehen in einem Arbeitsraum mit der Zeit als gemeinsamer Achse: dieselbe Auswahl (Zeitraum, Filter) gilt auf der Karte, in Kennzahlen, Listen, Pivot und Abfrage.

## Operating Context

- Öffentlich unter https://oepnv.net; die Auskunft liefert die Seiten aus dem Go-Programm aus (`internal/editor/web`).
- Bisherige Flächen: Startseite mit Kennzahlen, Verspätungskarte mit Abspielen über den Tag, Erkunden (Kacheln, Verlauf, Bestenlisten, Karte, Pivot), Abfrage-Editor mit Sätzen und Vorlagen.
- Zustand steckt in der URL (Hash), Links lassen sich teilen.

## Capabilities and Constraints

- Kennzahlen: Pünktlichkeit (Toleranz einstellbar), mittlere Verspätung, 90-%-Wert, Ausfallquote, Anteil mit Echtzeit, Zahl der Halte.
- Rund 30 Dimensionen: Gattung, Linie, Zug- oder Fahrtnummer, Bahnhof, Bundesland, Landkreis, Gemeinde, Tageszeit, Wochentag, Tagesart, Feiertag, Ferien, Wetterwarnung, Echtzeitquelle und weitere; Suche nach Linien auch über Halt und Ort.
- Karte: Verspätung je Bahnhof und Abschnitt auf OSM-Gleisen, Prognose für die Zukunft, Durchfahrten, Autobahn-Baustellen, NINA-Warnungen; ODbL- und DELFI-Namensnennung ist Pflicht.
- **Stack:** einfache HTML-Dateien ohne Build-Schritt, ausgeliefert vom Go-Programm; Bibliotheken per CDN (MapLibre, Perspective). Kein npm/Bundler.
- **Zwei Modi (Vorgabe des Maintainers):** Normalansicht hell, einfach, wenige Zahlen, Sätze statt Tabellen. Ein Schalter öffnet den Expertenmodus: dunkel, alle Zahlen, Filter, Pivot und Satz-Editor. Der Wechsel wirkt wie ein Head-up-Display, das einfährt: weich und filmisch, ausdrücklich ohne Kitsch („lieber etwas weniger, dafür smooth“, 08.10.2026). Am 11.10.2026: „mach das umschalten auf den experten modus dramatischer“.
- **Mobil voll nutzbar.**
- Bestehende Adressen `/karte`, `/erkunden`, `/editor` sind keine Pflicht (der Maintainer hat sie nicht als Vorgabe gewählt); Weiterleitungen sind erlaubt.
- Fehlermeldungen in der Sprache der Nutzer mit nächstem Schritt; alle Werte und Grenzen kommen aus Einstellungen.

## Brand Commitments

- Name „ÖPNV Fahrtenschreiber“ (seit 11.10.2026, Einstellung `editor.ansicht_name`), als Wortmarke „ÖPNV“ klein und gesperrt vor „Fahrten“ + „schreiber“.
- Sprache Deutsch, sachlich, Du-Form gegenüber dem Maintainer; Texte ohne Negativabgrenzungen („X, nicht Y“).
- Haltung nach außen (Suchmaschinen, Teilen, Vorschaubilder; Vorgabe des Maintainers vom 12.10.2026): „Lass die Daten sprechen“ (`editor.seo_motto`). Bus und Bahn fahren meist zuverlässig, schlecht läuft es punktuell und oft nur gefühlt; die Texte zeigen, was die Aufzeichnung zeigt, ohne Verspätungen in den Vordergrund zu rücken. Zahlen positiv lesen: „9 von 10 waren pünktlich“.

## Evidence on Hand

- Echte Daten ab 06.10.2026: rund 16 Mio. Halte je Tag, 335 Mio. Datensätze, 2,9 Mio. Fahrten im Fahrplan.
- Keine Testimonials, Pressestimmen oder Nutzerzahlen; nichts davon erfinden.

## Product Principles

1. Verstehen vor Bewerten: Ursachen und Muster zeigen, keine Ranglisten zum Anprangern.
2. Wenige Zahlen in der Normalansicht; jede Aussage in einem Satz, den man ohne Vorwissen versteht.
3. Aus Mustern werden Hinweise für die eigene Reise.
4. Eine Auswahl, alle Sichten; Tiefe im Expertenmodus, jede Zahl nachvollziehbar bis zur Fahrt und zum Halt.
5. Ehrlich über Datenlage: Echtzeitanteil, Prognose und Lücken sichtbar machen.

## Accessibility & Inclusion

Mobil voll bedienbar; Farbe trägt nie allein Bedeutung (Verspätungsstufen auch als Zahl/Text).
