---
name: ÖPNV Fahrtenschreiber
description: Verstehen, warum es im öffentlichen Verkehr hakt, und daraus gut ankommen
colors:
  grund-hell: "#f6f7f5"
  leiste-hell: "#ffffff"
  leiste-2-hell: "#f6f7f5"
  tinte-hell: "#14171a"
  tinte-2-hell: "#545b64"
  tinte-3-hell: "#6b727b"
  linie-hell: "#e2e5e1"
  linie-2-hell: "#c9cdc8"
  rot-hell: "#cf4a33"
  gelb-hell: "#a8720f"
  gruen-hell: "#2c8a60"
  hinweis-hell: "#fbf1e2"
  grund-dunkel: "#090b0e"
  leiste-dunkel: "#0f1318"
  leiste-2-dunkel: "#151a20"
  tinte-dunkel: "#e6eaee"
  tinte-2-dunkel: "#a3acb6"
  tinte-3-dunkel: "#848d97"
  rot-dunkel: "#ff6b5b"
  gruen-dunkel: "#4ccf8f"
  hud-bernstein: "#ffb347"
  knopf-dunkel: "#0b0d10"
  band-gut: "rgb(107, 173, 144)"
  band-mittel: "rgb(226, 176, 85)"
  band-zaeh: "rgb(217, 110, 92)"
  karte-gut: "#2e8b57"
  karte-gruengelb: "#8bb33a"
  karte-gelb: "#c9b20f"
  karte-mitte: "#e0a020"
  karte-orange: "#e08a00"
  karte-rot: "#c0392b"
  karte-dunkelrot: "#8e0000"
  karte-ohne: "#9aa5b1"
  karte-grau: "#7f8c8d"
  autobahn-sperrung: "#6a1b9a"
  autobahn-baustelle: "#d35400"
  autobahn-warnung: "#b7950b"
  karte-anlage: "#3d7ab8"
  karte-leih: "#2a9d8f"
  karte-ort-hell: "#1d2329"
  karte-ort-rand-hell: "rgba(255, 255, 255, .94)"
  karte-ort-dunkel: "#eef2f6"
  karte-ort-rand-dunkel: "rgba(9, 11, 14, .92)"
  schatten-segment: "rgba(20, 23, 26, .12)"
  schatten-blatt: "rgba(0, 0, 0, .1)"
  schatten-liste: "rgba(0, 0, 0, .12)"
  schatten-popup: "rgba(0, 0, 0, .16)"
  schatten-fenster: "rgba(0, 0, 0, .2)"
  schatten-marke: "rgba(0, 0, 0, .25)"
typography:
  zahlen-kopf:
    fontFamily: "Archivo Variable, Archivo, system-ui, sans-serif"
    fontSize: "clamp(1.75rem, 1.1rem + 2vw, 2.85rem)"
    fontWeight: 480
    lineHeight: 1.16
    letterSpacing: "-0.025em"
  aussage:
    fontFamily: "Archivo Variable, Archivo, system-ui, sans-serif"
    fontSize: "1.625rem"
    fontWeight: 620
    lineHeight: 1.2
    letterSpacing: "-0.015em"
  auswahl-satz:
    fontFamily: "Archivo Variable, Archivo, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 620
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  abschnitt:
    fontFamily: "Archivo Variable, Archivo, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 640
    lineHeight: 1.3
  wert:
    fontFamily: "Archivo Variable, Archivo, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 620
    lineHeight: 1.3
    fontFeature: "tnum"
  body:
    fontFamily: "Archivo Variable, Archivo, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "tnum"
  etikett:
    fontFamily: "Archivo Variable, Archivo, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 560
    lineHeight: 1.4
  meta:
    fontFamily: "Archivo Variable, Archivo, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.4
rounded:
  linie: "2px"
  balken: "3px"
  eintrag: "4px"
  feld: "6px"
  schiene: "8px"
  fenster: "10px"
  blatt: "12px"
  pille: "999px"
spacing:
  leiste: "16px 20px"
  abschnitt: "22px 20px"
  kopf: "56px"
  auswahl-breite: "300px"
  ergebnis-breite: "420px"
components:
  knopf:
    backgroundColor: "{colors.leiste-hell}"
    textColor: "{colors.tinte-hell}"
    rounded: "{rounded.feld}"
    height: "34px"
    padding: "0 14px"
  knopf-haupt-hell:
    backgroundColor: "{colors.tinte-hell}"
    textColor: "{colors.leiste-hell}"
    rounded: "{rounded.feld}"
    height: "34px"
  knopf-haupt-dunkel:
    backgroundColor: "{colors.hud-bernstein}"
    textColor: "{colors.knopf-dunkel}"
    rounded: "{rounded.feld}"
    height: "34px"
  eingabe:
    backgroundColor: "{colors.leiste-hell}"
    textColor: "{colors.tinte-hell}"
    rounded: "{rounded.feld}"
    height: "34px"
    padding: "0 10px"
  segment-aktiv:
    backgroundColor: "{colors.leiste-hell}"
    textColor: "{colors.tinte-hell}"
    rounded: "{rounded.feld}"
    padding: "5px 12px"
  schalter-an:
    backgroundColor: "{colors.hud-bernstein}"
    rounded: "{rounded.pille}"
    width: "40px"
    height: "22px"
  chip:
    backgroundColor: "{colors.leiste-2-hell}"
    textColor: "{colors.tinte-hell}"
    rounded: "{rounded.pille}"
    padding: "3px 3px 3px 10px"
---

# Design System: ÖPNV Fahrtenschreiber

Stand: Anwendung unter `/` vom 10.10.2026 (mit Reise) (Aufbau „Auswahl · Karte · Ergebnis“). Beschrieben ist, was gebaut ist.

## Overview

Eine Anwendung mit drei Spalten: links die **Auswahl** (was betrachtet wird), in der Mitte die **Karte**, rechts das **Ergebnis** (was es bedeutet). Eine Auswahl gilt für alle Sichten. Die **Normalansicht** ist hell und erzählt in Sätzen; der Schalter **Expertenmodus** färbt dieselbe Seite dunkel, gibt der Auswahl Zeitraum, Zeitpunkt, Filter und Ebenen und rechts die Sichten **Überblick · Reise · Lage · Erkunden · Abfrage · Zahlen**. Die Normalansicht kennt **Überblick · Reise · Zahlen**. Erkennungszeichen ist der **Auswahl-Satz** über dem Ergebnis („Gestern in Köln Hbf“), dessen Teile sich anklicken lassen. Bewusst gemieden: Kachelraster, Kennzahl-Kacheln, schwebende Kästen über der Karte, eingebettete Seiten.

## Colors

- Hell: kühles Grau-Weiß als Grund, weiße Leisten, fast schwarze Tinte in drei Stufen. Auswahl und Hauptknopf in Tinte.
- Dunkel: fast schwarzer Grund, Graphit-Leisten, **Bernstein** als einzige Akzentfarbe (gewählte Sicht, Hauptknopf, Schalter, Abtastlinie, Linien „hier entsteht Verspätung“).
- Bedeutungsfarben in beiden Modi mit denselben Rollen: Rot = hier entsteht Verspätung, schwierig; Gelb = etwas zäh; Grün = läuft rund, Empfehlung. Farbe trägt nie allein Bedeutung, jede Stufe hat Text oder Zahl.
- Das Tagband mischt die Bedeutungsfarben gedämpft (`band-*`), damit 24 Felder ruhig bleiben.
- Die Karte hat eine eigene, in beiden Modi gleiche Skala (`karte-*`) für Verspätung je Halt und Abschnitt, dazu drei Farben für Autobahn-Ereignisse und ein Blau (`karte-anlage`) für Aufzüge und Rolltreppen außer Betrieb und ein Blaugrün (`karte-leih`) für freie Leihräder und Roller; die Legende links nennt jede Farbe in Worten. Wetterwarnungen des DWD nehmen die Farben der Warnschwere (gelb, orange, rot, dunkelrot) als weiche Flächen; „Unterschiede“ färbt schlechter rot (`karte-rot`) und besser grün (`karte-gut`).
- Ortsnamen der Grundkarte liegen über allen Daten, in `karte-ort-*` mit 1,6 px Rand und etwas größer als in der Grundkarte (hell × 1,12, dunkel × 1,25); die Werte stehen als Token in `app.css`.

## Typography

Eine Familie, Archivo (variabel), in festen rem-Stufen mit kleinem Verhältnis: Aussage 26 px, Auswahl-Satz 20 px, Abschnitt und Wert 17 px, Fließtext 15 px, Etikett 13 px, Meta 12 px. Einzige fließende Stufe ist der Kopfsatz der Sicht Zahlen (28 bis 46 px, Gewicht 480, die Zahl darin 760); ihre Abschnittsüberschriften stehen in der Stufe der Aussage. Alle Ziffern tabellarisch. Gruppenüberschriften der Auswahl sind Etiketten in `tinte-2`, ohne Versalien und ohne Vorspann über Überschriften.

## Layout

- Desktop: Kopfleiste 56 px (Wortmarke links: „ÖPNV“ in 0,62 em, Gewicht 650, gesperrt, `--tinte-2`, davor „**Fahrten**schreiber“; Name aus `editor.ansicht_name` in Titel und Quellenangaben, die Sichten mittig – normal drei, im Expertenmodus sechs –, rechts Link teilen und Schalter). Darunter ein Raster `300px · Karte · 420px`; unter 1280 px `272px · Karte · 380px`. Die Leisten liegen bündig an der Karte, getrennt durch eine Haarlinie, und scrollen für sich.
- Sicht Abfrage: das Ergebnis nimmt die Breite der Karte (bis 1100 px Inhalt), die Karte ruht.
- Sicht Reise: weder Karte noch Auswahl links; die Frage (Von, Nach, Zeitfenster, Tagesart) steht oben im Ergebnis, darunter Rechenprotokoll oder Ergebnis im Raster der Zahlen.
- Sicht Zahlen: ebenso ohne Karte, Inhalt mittig bis 1180 px mit 44 px Rand. Jeder Abschnitt ist ein Raster 5 : 8, links Überschrift und ganze Sätze, rechts das Bild dazu; unter 960 px untereinander, das Blatt ganz offen. Links in der Auswahl nur der Tag; der Auswahl-Satz lautet „Gestern in ganz Deutschland“.
- Ein Klick auf die Karte öffnet das Detail im Ergebnis, mit „Zurück zu …“.
- Die rechte Leiste lässt sich auf breiten Bildschirmen einklappen (Pfeil rechts im Kopf des Ergebnisses); die Karte nimmt dann ihre Breite, ein Knopf „Ergebnis“ oben rechts in der Karte holt sie zurück. Ein Klick auf der Karte, der rechts ein Detail zeigt, öffnet sie von selbst. Der Zustand bleibt im Browser.
- Unter 960 px: oben rechts in der Karte ein Knopf „Legende“ (Leistenfläche, Haarlinie, an = Wahlfarbe), der die Legende der Sicht als Feld darunter zeigt; ein Tipp auf eine nummerierte Marke erklärt sie im Hinweisfeld.
- Unter 960 px: die Leiste der Sichten im Kopf lässt sich wischen (im Expertenmodus passen sechs Sichten nicht neben Link und Schalter), die gewählte rückt ins Bild; die Seite bleibt immer in Bildschirmbreite (`body` mit einer Spalte `minmax(0, 1fr)`, `html` mit `overflow-x: clip`).
- Unter 960 px: die Karte füllt den Bildschirm, das Ergebnis liegt als Blatt darüber (34 %, 60 %, ganz; ziehen oder tippen am Griff), die Auswahl öffnet ganzflächig über „Auswahl ändern“ oder einen Klick in den Auswahl-Satz.

## Elevation & Depth

Flach: Leisten und Karte liegen nebeneinander. Schatten nur für Ebenen, die über etwas liegen: Vorschlagsliste der Suche (`0 6px 12px`), Auswahlfenster der Abfrage (`0 10px 16px`), Blatt auf dem Handy (`0 -4px 12px`), Kartenmarken sowie Linie, Griff und Steg des Tagesvergleichs (`0 1px 3px`). Im Dunkeln keine Schatten auf Segmenten.

## Shapes

Zurückhaltend rund: Knöpfe, Eingaben und Popups 6 px, Schienen 8 px, Auswahlfenster 10 px, Blattkante 12 px, Chips und Schalter voll rund, Balken 3 px.

## Components

- **Auswahl-Satz**: Überschrift des Ergebnisses; Zeitraum und Ort als Knöpfe mit gepunkteter Unterstreichung, ein Klick öffnet das passende Feld der Auswahl. Weitere Filter darunter in einer Zeile („nur Gattung ICE · ohne Bus“).
- **Segmentschalter**: Tag (Gestern, Heute, Datum) und Sichten; gewählt hell = weiße Fläche mit kleinem Schatten, dunkel = Bernstein.
- **Suche „Ort oder Linie“**: ein Feld, Vorschläge gruppiert nach Bahnhöfen, Orten und Linien, Pfeiltasten und Eingabe; die Wahl setzt den Filter und rückt den Ort auf der Karte ins Bild.
- **Chips**: gesetzte Filter mit gezeichnetem Kreuz; gestrichelt = ausgeschlossen.
- **Verkehrsmittel (Auswahl links)**: Schnellwahl „Alle“ und je Bereich (Fernverkehr, Nahverkehr) als gestrichelte Pillen, darunter jede Gattung als Pille (an = Wahlfarbe, aus = Rahmen, durchgestrichen). Die Wahl ist ein Filter wie jeder andere und gilt für alle Sichten; im Auswahl-Satz kurz „nur Fernverkehr“, „nur RE, RB“ oder „ohne Bus“. Keine Chips für Gattungen.
- **Werte als Zeilen**: Bezeichnung links, Wert rechts, Haarlinie darunter (`dl.werte`, Kennzahlwahl in Erkunden). Die gewählte Kennzahl trägt eine Unterlinie in Tinte bzw. Bernstein.
- **Rangliste**: nummerierte Zeilen „von → nach“ mit Minuten; ein Klick zeigt die Stelle auf der Karte, die drei ersten tragen dort ihre Nummer als Marke.
- **Anlagenliste**: je Aufzug oder Rolltreppe eine Zeile, Typ fett und Lage („zu Gleis 4/5“) links, rechts der Zustand als Wort mit Punkt in Bedeutungsfarbe (in Betrieb grün, zeitweise gelb, außer Betrieb rot, unbekannt grau), darunter die Ausfallzeit.
- **Linien-Steckbrief**: erscheint im Überblick, sobald eine Linie gewählt ist. Name und Betreiber als Überschrift, dann ganze Sätze, Tagband je Stunde, Wochenband (7 Felder in Bandfarben, darunter Kürzel und Wert in Prozent) und die Bahnhöfe der Linie als Zeilen.
- **Stundenband**: 24 schmale Säulen auf heller Spur, Höhe nach Anteil, in neutraler Tinte (Gleiswechsel in Erkunden); die Uhrzeiten darunter wie beim Tagband.
- **Auswahl auf der Karte (Überblick)**: Bahnhof, Ort, Linie oder Zug sind markiert. Halte als Punkte in Bedeutungsfarbe mit Namen in der Schrift der Grundkarte, der gewählte Bahnhof größer, ein gewählter Halt mit Ring in Tinte. Strecken folgen ihrem Weg: auf den Gleisen aus OpenStreetMap, sonst dem Verlauf laut Fahrplan, sonst gerade; Breite nach Zahl der Fahrten.
- **Verbindungen (Bahnhof)**: je Linie eine Farbe aus `verbindung-1` bis `verbindung-10` (reihum, je Modus eigene Werte). Liste nach Gattung gruppiert, Gruppenkopf als Etikett in Versalien, Fernverkehr mit einer Marke „Fernverkehr“ in Tinte und auf der Karte 2,5 px breiter. Jede Linie: Farbstrich, Name fett, Betreiber leise, rechts die Pünktlichkeit in Bedeutungsfarbe; darunter zwei Zeilen Angaben (Verkehrsmittel, Richtungen; Fahrten, erste und letzte Ankunft, Halte ohne Umsteigen, Verspätung, Ausfälle). Ein Klick hebt die Linie hervor (die übrigen blass) und zeigt „Linie auswählen“. Über der Liste die Gattungen als Pillen: an = Fläche in Wahlfarbe, aus = Rahmen, durchgestrichen; abgewählte Gattungen verschwinden aus Liste und Karte. Linien laut Fahrplan ohne Fahrt im gewählten Zeitraum stehen leise da, rechts „keine Fahrt“.
- **Halteliste**: bei Linie, Zug oder Ort; Punkt in Bedeutungsfarbe, Name, rechts die Pünktlichkeit; entlang der Strecke geordnet, wenn sie ein einfacher Weg ist.
- **Hinweis beim Überfahren**: kleines Feld in Leistenfarbe mit Haarlinie und weichem Schatten, Name fett, darunter leise ein Wert und was ein Klick tut; nur mit Maus.
- **Leihfahrzeuge**: im Überblick ein Absatz „Wenn der Anschluss fehlt“ als ganzer Satz je Zählstunde, in der Lage Kreise in `karte-leih` mit Fläche nach Zahl, im Halt-Detail ein Satz mit den Anbietern.
- **Werkzeug in der Karte (Lage)**: oben links ein Knopf „Vergleichen“ (Fläche der Leiste, Haarlinie, an = Wahlfarbe) und, sobald er an ist, daneben eine Schiene mit vier gezeichneten Symbolen für die Art: Schieber links/rechts, Schieber oben/unten, nebeneinander, Unterschiede. Es ist das einzige Bedienelement, das über der Karte schwebt, neben Zoom und Quellenangabe.
- **Tagesvergleich (Lage)**: Eine zweite Karte zeigt einen zweiten Tag zur selben Uhrzeit, deckungsgleich und gekoppelt. Beim Schieber ist sie links bzw. oben sichtbar; die Linie ist 2 px in Wahlfarbe mit rundem Griff (36 px, gezeichnete Doppelpfeile, waagerecht gedreht) und einem Steg „Tag · Uhrzeit · Tag“ unter dem Werkzeug, waagerecht links an der Linie und übereinander. Beim Einschalten und beim Wechsel der Art gleitet die Linie einmal an ihren Platz; danach folgt sie Maus, Finger und Pfeiltasten ohne Nachlauf. Nebeneinander teilen sich zwei halbe Karten die Fläche, getrennt durch eine Haarlinie. Ein Klick öffnet das Detail des Tages, auf dessen Seite er liegt.
- **Unterschiede (Lage)**: eine Karte nur mit den Halten, deren Kennzahl (Verspätung im Mittel, Ausfälle, Ankünfte) am gewählten Tag um mindestens die Schwelle vom zweiten Tag abweicht, absolut oder in Prozent, nach oben, unten oder beides. Rechts ein Satz mit der Zahl der Halte und die Rangliste der größten Unterschiede („46,0 → 1,3 min“), die Nummer rot oder grün.
- **Gegenüberstellung**: Tabelle mit der Bezeichnung links und je Tag einer Spalte in der Reihenfolge der Karte (links, rechts), im Kopf Kurzdatum und „links“ bzw. „rechts“; darüber ein ganzer Satz zum Unterschied der Pünktlichkeit. Schnellwahl „Vortag“, „Vorwoche“ als Pillen; ein Tag ohne Echtzeit ist gesperrt und sagt im Titel, warum.
- **Ursachenbalken, Tagband, Verlauf**: wie bisher; Klick auf eine Säule des Verlaufs wählt den Tag.
- **Listen in Erkunden**: Kopf mit Name und Zahl der Werte, Suche, Reihenfolge, CSV; Einträge mit blassem Balken, Klick filtert, Umschalt schließt aus.
- **Frage als Satz**: Bausteine mit Rahmen, offene Bausteine gestrichelt, Plus-Bausteine gestrichelt ohne Fläche; Werte wählt ein Auswahlfenster.
- **Sicht Zahlen**: eine Chronik in Abschnitten, getrennt durch Haarlinien. Oben ein Satz mit der Zahl der Datenpunkte, die mit der gemessenen Rate mitzählt (bei `prefers-reduced-motion` einmal je Sekunde), darunter leise Angaben in einer Zeile. „Was … fuhr“: ein Band aus Anteilen je Gattung (die neun häufigsten in `verbindung-*`, die übrigen grau, von groß nach klein), darunter eine Tabelle nach Bereich gruppiert; die Pünktlichkeit trägt eine kurze Spur in Bandfarbe. „Wie spät“: Band in Stufenfarben von `band-gut` bis Dunkelrot, darunter die Stufen mit Farbfeld, Name, Zahl und Anteil; die größte Verspätung als Satz. „Tag für Tag“: Säulen der Pünktlichkeit in Bandfarben auf beschrifteter Achse, darunter eine dünne Spur für die Zahl der Fahrten, Wochentag und Datum; ein Klick wählt den Tag, der gewählte trägt einen Rahmen in Tinte bzw. Bernstein. „Aufzüge und Rolltreppen“: Balkenzeilen (Bezeichnung, Spur 10 px, Zahl) für Bestand, „seit wann“ und Dauer; was schon vor der Aufzeichnung stand, ist schraffiert. Bahnhöfe und Quellen als Tabellen mit Spur. Bänder, Spuren und Säulen wachsen beim Laden einmal auf (0,7 s), sonst keine Bewegung.
- **Sicht Reise** („Wann fahre ich am besten los?“): Ergebnis als Satz („Am verlässlichsten fährst du zwischen 06:15 und 06:30 los …“) und als Säulen je Abfahrtszeit: breit und hell die Dauer laut Plan, schmal in Bandfarbe die typische Dauer (Farbe nach Anteil der Tage höchstens Toleranz später), ein Strich für die längste; die beste Zeit trägt eine Fläche in `leiste-2`, die gewählte einen Rahmen in Tinte bzw. Bernstein. Darunter die Tage der gewählten Abfahrt als Tabelle (Plan, Wirklichkeit mit Abweichung in Bandfarbe, was geschah).
- **Rechenprotokoll** (Reise): während die Auskunft rechnet, eine Spur über die ganze Rechnung (10 px, Tinte bzw. Bernstein, mit einem wandernden Glanz als einziger Bewegung), eine Zeile mit Zählern (Verbindungen gebaut, Abfahrten nachgefahren, Tage fertig, Laufzeit), je Tag eine Zeile mit eigener Spur (fertig = `band-gut`) und ein Protokoll der letzten Schritte in Monospace auf `leiste-2`, ältere Zeilen blasser. Alles stammt aus den Meldungen der Auskunft (NDJSON).
- **Bahntafel** (Überblick, sobald ein Bahnhof gewählt ist): Zeilen wie am Gleis in vier Spalten: Zeit fett, darunter die erwartete Zeit in Bedeutungsfarbe oder „pünktlich“; Linie fett mit Zugnummer leise; Ziel (bei Ankünften Herkunft) fett mit „über …“ leise; Gleis rechts, ein Gleiswechsel mit durchgestrichenem Plan und neuem Gleis in `mittel`. Ausfälle durchgestrichen mit Hinweis in `schlecht`. Darüber Segmente Abfahrt/Ankunft und Verkehrsmittel, an vergangenen Tagen Uhrzeit und „was geschah / wie die Tafel es zeigte“; darunter Früher · Jetzt · Später.
- **Große Tafel**: Vollbild-Dialog, immer dunkel wie eine Anzeige am Bahnsteig (Grund `#090b0e`), Bahnhof und Art groß, Uhrzeit in Bernstein, Zeilen in fließender Größe.
- **Ladeprotokoll** (Überblick): nach 400 ms Laden ein Feld unter der Aussage, je laufender Abfrage eine Zeile mit Punkt (pulsiert, solange sie läuft; fertig = `gut`, Fehler = `schlecht`), Name, Pfad in Monospace darunter, mitlaufender Zeit und Größe der Antwort; über allem eine Spur „x von n“. Nach der letzten Antwort bleibt es kurz stehen und verschwindet.
- **Ladefenster** (alle Sichten): dauert eine Ladung länger als `editor.ansicht_lade_fenster_ab_ms` (3 s), erscheint ein Dialog in der Fläche der Auswahl: Titel „Das Laden dauert gerade etwas“, ein Satz, warum es dauern kann, darunter „n Abfragen laufen seit x s“, die Spur „x von n“ und die Abfragen als Zeilen wie im Ladeprotokoll. Es schließt sich nach der letzten Antwort; „Im Hintergrund weiterladen“ und Esc schließen es bis zur nächsten Ladung. Pfade aus `editor.ansicht_lade_fenster_ohne` (Suche beim Tippen, Namen auf der Karte) lösen es nie aus.
- **Orte** (Überblick im Expertenmodus, `orte.js`): die `editor.orte_anzahl` (400) Gemeinden mit den meisten Halten als Punkte in `--gut`/`--mittel`/`--schlecht`, Größe nach der Wurzel der Halte. Sie erscheinen in einer Welle von Nord nach Süd (`ansicht_orte_welle_ms`, 2,4 s; bei reduzierter Bewegung sofort). Fähnchen: ein halbdurchsichtiges Tuch (`--leiste` zu 72 %, 3 px Unschärfe dahinter, Ecken 3 px, links 3 px Kante in der Farbe der Pünktlichkeit) an einem 30 px Mast, Name, Pünktlichkeit in `--t-m`, darunter mittlere Verspätung und Ausfall in 11 px. Wie viele Fähnchen ab welchem Zoom, steht in `ansicht_orte_stufen`; größere Orte haben Vorrang, Fähnchen überdecken sich nie und stehen ganz im Bild, höchstens `ansicht_orte_faehnchen_max`. Ein Klick wählt die Gemeinde. Schalter „3D“ oben links (nur Überblick, Expertenmodus): Neigung 55°, Drehung −12°, Kompass mit Neigungsanzeige; bis zum ersten Klick pulsiert der Knopf (Rand in `--wahl`, ein Ring in `--wahl` läuft 12 px nach außen, der Knopf hebt sich auf 1,06, 1,6 s je Schlag; bei reduzierter Bewegung nur der Rand), der Browser merkt sich den Klick unter `editor.ansicht_orte_hinweis`; je Ort eine Säule, Höhe nach dem Anteil unpünktlicher Halte. In anderen Sichten und im normalen Modus liegt die Karte flach; die Umbau-Animation endet in dieser Ruhelage.
- **Alle Verkehrsunternehmen, Alle Linien** (Listen im Überblick nach `editor.ansicht_listen`: Unternehmen ohne gewählten Ort und in jedem Gebiet außer einem Unternehmen, Linien in jedem Gebiet; Unternehmen stehen über den Linien): Tabelle in `--t-s` mit tabellarischen Ziffern, Spalten Name, pünktlich (Punkt in der Farbe der Stufe), Ø min, Ausfall, Halte; Kopf klickbar zum Sortieren (Pfeil am aktiven Kopf, Zahlen zuerst absteigend), darüber ein Suchfeld, zuerst 40 Zeilen und „Alle n … zeigen“. Unter dem Liniennamen klein der Betreiber, außer wenn ein Unternehmen gewählt ist. Ein Klick wählt den Wert.
- **Zahlen live** (`zahlen.js`): Vor „im Mittel N neue je Sekunde“ steht ein kleiner grüner Punkt, der sanft pulst (bei reduzierter Bewegung still). Datenpunkte zählen mit der Rate weiter, Größe, Quellen und Tabellen springen mit jeder Messung; alle zwei bis drei Sekunden ohne Ladeanzeige. Das Auffrischen der übrigen Abschnitte tauscht den Inhalt ohne Animation und hält die Bildlaufposition.
- **Wer die Seite nutzt** (Zahlen, `zahlen.js`): Satz mit Besuchen und Aufrufen, Kennzahlen (heute, Mobil, Experte, geteilte Links, 3D), Besucher je Tag als Säulen in `--wahl` (im Expertenmodus `--verbindung-1`) mit Beschriftung der Tage nur alle sieben Tage, darunter Ranglisten je Suchart, Verbindungen (mit Start und Ziel), Abfahrtstafeln, Sichten und Herkunft als schmale Balken in einem Gitter aus Spalten ab 240 px. Ein Absatz erklärt, was gezählt wird und dass nur Namen mit genug Besuchern erscheinen. Dazu „Wann die Seite genutzt wird“ (Säulen je Stunde und Wochentag), „Was ausgewählt wird“ (Zeitraum, Verkehrsmittel, Sprache) und „Wie schnell die Seite antwortet“: je Abfrage ein Band mit den Anteilen der Antwortzeit-Klassen (grün bis rot über `--stufe-1` bis `--stufe-5`, Fehler `--stufe-6`) und rechts der Anteil der schnellen Antworten.
- **Aufzüge und Rolltreppen** (`aufzuege.js`): Verlauf als gestapelte Fläche (ein Farbton je Typ aus `--verbindung-1` und `-2`, Fläche 34 %, Kante 1,6 px, Gitter in `--linie`, Tagesmarken nur, wo sich die Namen nicht berühren), darunter die Legende und eine Lesezeile, die Zeigen, Tippen oder Pfeiltasten auf den Stand eines Zeitpunkts setzen. Kennzahlen als Liste aus großer Zahl und kurzem Satz. Gründe als Balken in zwei Stärken (alle Ausfälle blass, laufende in `--schlecht`), Stunden des Tages als Doppelsäulen (Beginn rot, Behebung grün). Die Rangliste der Bahnhöfe hat zwei Segmente (Typ, Absolut oder Relativ), darüber erklärt ein Absatz das gewählte Maß und nennt ein Beispiel aus den Daten; relativ zeigt Balken für die Zeit außer Betrieb, absolut für die Ausfälle. Die Seite ohne eigenen Reiter hat oben „Zurück zu den Zahlen“, der Reiter „Zahlen“ gilt als gewählt; die Liste der Anlagen hat Segment, Grundwahl und Suche, sortierbare Köpfe und Bahnhofslinks mit gepunkteter Unterstreichung.
- **Puls und Gelände** (Überblick im Expertenmodus, `puls.js`, `orte.js`): Jede Bewegung steht für Daten. Ab Zoom `editor.ansicht_puls_ab_zoom` tragen die Bahnhöfe der Lage (`/karte/lage`, ±15 min um die Uhrzeit, heute live und jede Minute neu) einen Kern in der Farbe der mittleren Verspätung und einen Ring, der im Takt der Ankünfte aufgeht (Ankünfte je Sekunde mal `ansicht_puls_zeitraffer`, höchstens alle `ansicht_puls_kuerzester_takt`, Versatz je Bahnhof aus der Kennung); weiter, je mehr Verspätung. Ohne Echtzeit grau und still, roter Rand bei Ausfällen. Auf den Abschnitten laufen Striche, in drei Geschwindigkeiten nach der Zahl der Fahrten (`ansicht_puls_takt`), Farbe nach der Verspätung bei Ankunft, Breite nach den Fahrten. Eine Zeile oben links nennt Zeitpunkt, Umfang und Zeitraffer, der grüne Punkt heißt live. Die Orte treten ab dem Puls zurück. Bei reduzierter Bewegung stehen Ringe und Striche still. Gelände in 3D: Höhenkacheln (`ansicht_gelaende_*`) mit Überhöhung und Schummerung in kühlem Licht, Bernsteinkante an den Graten; die Säulen stehen auf dem Boden.
- **Auswahl ändern** (Klick auf Zeit oder Ort im Satz oben rechts, auch „Anderen Bahnhof wählen“ und „Bahnhof wählen“): Fenster mittig, 520 px breit, oben Tag bzw. Zeitraum (Gestern, Heute, Datumsfelder, im Expertenmodus die Schnellwahl der Zeiträume), darunter die Suche mit fest stehender Trefferliste, damit das Fenster beim Tippen ruhig bleibt. Ohne Eingabe nennt die Liste die Mindestzahl Buchstaben (`editor.ansicht_suche_min_zeichen`) und bietet „Ganz Deutschland“, wenn ein Ort gewählt ist. Eine Wahl gilt sofort und schließt das Fenster; Escape leert erst die Suche, dann schließt es.
- **Teilen** (Knopf mit Kettenglied oben rechts): Dialog in der Fläche der Auswahl, 560 px breit, darin das Vorschaubild im Maß 1200 × 630 mit 1 px Rand und 6 px Ecken, darunter „Eigener Text auf dem Bild“ mit Zähler (`editor.teilen_text_max`), Hinweiszeile und „Schließen“, „Link kopieren“ sowie „Teilen …“, wenn das Gerät ein Teilen-Menü hat. Das Bild zeichnet erst nach einer Tipp-Pause neu.
- **Vorschaubild** (`abfrage/teilbild.go`): heller Grund `--grund`, Archivo (OFL, `abfrage/schrift/`). Links Wortmarke wie im Kopf, Ort und Zeitraum in 28 px `--tinte-2`, der Satz in 50 px fett mit der Zahl „9 von 10“ in der Farbe der Pünktlichkeit, darunter Prozent und Halte in 22 px `--tinte-3`, der eigene Text in Anführungszeichen mit 4 px Kante `--linie-2`, unten die Adresse fett und die Herkunft der Zahlen. Rechts die 400 Orte als Punktkarte in den Farben der Pünktlichkeit, der Ort der Ansicht mit 3 px Ring in `--tinte`.
- **Eine Fahrt im Einzelnen** (Reise, V2): eine Abfahrt nachfahren; drei Fassungen nebeneinander (Plan, so kam es, bestmöglich im Rückblick), darunter der Verlauf je Abschnitt mit Umstiegen und Verspätung in Bedeutungsfarbe.
- **Meine Strecken** (Reise, V4): gemerkte Verbindungen nur im Browser; je Strecke eine Zeile mit Satz („an 4 von 5 Tagen pünktlich“) und einem Feld je Tag in Bedeutungsfarbe mit Text dazu. Ein Klick fährt den Tag nach.
- **Anschlusssicherheit** (Überblick, Bahnhof, V3): Linienpaar links („ICE 25 → RE 2“), rechts „7 von 10“ mit kurzer Spur in Bedeutungsfarbe.
- **Entlang der Strecke** (Überblick, Linie, A1): Halte an einer senkrechten Linie, Punkt in Bedeutungsfarbe, Verspätung als Spur, rechts der Zuwachs zum vorigen Halt (wächst = `schlecht`, holt auf = `gut`); Richtung als Segmente.
- **Abschnitte in Zahlen** (A2, A3, A4, B1): Güte der Prognosen als Band „auf 1 Minute genau“ (Tinte) und „auf 3 Minuten“ (hell); Zusammenhang mit Wetter als Spur mit senkrechtem Strich für den Wert ohne Warnung; die Woche als 7 × 24 Felder in Bandfarben, leere Felder schraffiert; Abdeckung je Quelle als 24 Felder, Deckkraft nach Zahl der Änderungen, Lücken rot umrandet.
- **Bahnsteige** (Überblick, Bahnhof): je Bahnsteig eine Zeile wie die Anlagenliste. Links ein Querschnitt 52 × 34 px: Schiene und Boden in `tinte-2`/`linie-2`, der Bahnsteig als Block in `linie` mit Kante in Tinte auf seiner Höhe, die Regelhöhen 55, 76 und 96 cm als gepunktete Marken; ohne Höhe ein gestrichelter Umriss. Mitte Gleise fett, darunter Art, Länge, Breite, Abschnitte leise; rechts die Höhe groß („76 cm“, darunter „hoch“). Darunter die Ausstattung als Punkte (stufenfrei `gut`, teilweise `mittel`, nur über Stufen `schlecht`, sonst Tinte-3).
- **Aufzug-Wächter** (V5): unter den Anlagen die Knöpfe „Beobachten“ (an = Wahlfarbe) und „Als Feed abonnieren“; oben im Überblick ein Hinweis auf `hinweis`-Fläche „Seit deinem letzten Besuch“ mit Punkt (`gut` wieder in Betrieb, `schlecht` außer Betrieb), Bahnhof fett, Zeit leise rechts; schließbar.
- **Schalter Expertenmodus**: Pille 40 × 22 px, an = Bernstein; der Schalter springt sofort um. Der Wechsel ist der eine inszenierte Moment der Anwendung, ein **Umbau** in drei Schritten, gebaut mit Web Animations auf den Elementen selbst (läuft auf jedem Gerät): **Abbau** (0,28 s, leicht versetzt): die Gruppen der Auswahl fahren nach links, Kopf und Inhalt des Ergebnisses nach rechts, die Sichten im Kopf nach oben, alle blenden aus. **Umschalten**: die leere Fläche wechselt die Farbe; im Expertenmodus blitzt über der Karte ein Messraster (48 px, Bernstein 10 %) auf, eine Abtastlinie mit 140 px Spur läuft über die Karte, die Karte kippt (+42° Neigung, −14° Drehung) und richtet sich nach 1,7 s wieder auf, unter dem Kopf zieht eine Bernsteinkante vom Schalter nach beiden Seiten. **Einsetzen** (je 0,52 s, 48 ms versetzt, höchstens 0,64 s): Sichten, Gruppen und Ergebnis klappen nacheinander von oben auf (Ausschnitt, 14 px Weg) und rasten im Expertenmodus mit einer 2-px-Bernsteinkante oben ein, die verblasst; die neuen Sichten entschlüsseln sich dabei Zeichen für Zeichen (Vorleser hören den Namen über `aria-label`). Zurück in die Normalansicht dieselbe Folge mit 70 % der Zeit, ohne Kante und HUD. Animiert wird nur, was im Bild ist; während des Umbaus nimmt der Schalter keinen zweiten Klick an. Zeiten und Maße in `UMBAU` in `app.js`. Bei `prefers-reduced-motion` nur der Wechsel ohne Bewegung.

## Do's and Don'ts

- Do: Aussagen als ganze Sätze; Zahlen in der Normalansicht nur, wenn sie die Aussage tragen.
- Do: eine Auswahl für alle Sichten; was eine Sicht nicht filtern kann, sagt sie (Lage: „zeigt alle Fahrten“).
- Do: Ursachen und Muster erklären; Linien und Unternehmen nie als Rangliste zum Anprangern zeigen.
- Don't: Kacheln mit Zahl und Etikett als Struktur, schwebende Kästen über der Karte (Ausnahmen: das Werkzeug „Vergleichen“, der Schieber, der Knopf „Ergebnis“ bei eingeklappter Leiste und der Hinweis beim Überfahren), eingebettete Seiten.
- Don't: Glas, Halos oder Eckwinkel als Schmuck; Bernstein im Dunkeln nur für Wahl und Handlung.
- Don't: Zeichen als Symbole (✕, ▶); Symbole sind gezeichnete SVG mit 1,6 px Strich.
