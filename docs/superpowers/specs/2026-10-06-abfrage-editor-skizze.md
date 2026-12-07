# Fahrtenschreiber – Teilprojekt 3: Abfrage-Editor (Skizze)

Stand: 06.10.2026 · Status: Skizze; umgesetzt wird nach `2026-10-07-abfrage-editor-design.md`.
Vorschau: `internal/editor/web/vorschau.html`, im Dienst `auskunft` unter `/editor`.
Dimensionen (Wetter, Ferien, Feiertage, Ereignisse) und Karte: `2026-10-06-dimensionen-und-karte-skizze.md`.

## Ziel

Menschen ohne Technikwissen stellen Fragen an die Aufzeichnung und bekommen eine
Antwort in einem Satz, dazu ein Diagramm, die auffälligen Tage mit ihren Störungen
und eine Erklärung, wie gerechnet wurde.

## Bedienung in drei Schritten

1. **Frage wählen:** Karten mit Fragevorlagen, jeweils mit einem Beispielsatz:
   - Ankommen: „Wie oft wäre ich pünktlich von A nach B gekommen?“
   - Pünktlichkeit einer Linie oder eines Zuges
   - Anschluss: „Wie oft hat mein Umstieg in X geklappt?“
   - Bahnhof: Ausfälle, Verspätungen, Störungen
   - Aufzüge und Rolltreppen an einem Bahnhof
   - Vergleich zweier Verbindungen oder Abfahrtszeiten
2. **Satz anpassen:** Die Frage steht als Satz da. Jede veränderliche Stelle ist ein
   Baustein (Ort, Linie, Uhrzeit, Wochentage, Zeitraum, Toleranz). Ein Klick öffnet
   eine Auswahl mit Suche; Orte nutzen dieselbe Suche wie die Auskunft (Haltestellen,
   Adressen). Ungültige Kombinationen sind ausgegraut, mit Begründung.
3. **Antwort lesen:**
   - Kernsatz, etwa „An 14 von 20 Werktagen wärst du höchstens 5 Minuten später
     angekommen.“
   - Kennzahlen (Mittel, schlechtester Tag, Ausfälle, Anteil ohne Echtzeit)
   - Diagramm je Tag oder Uhrzeit
   - Auffällige Tage mit Ereignissen und Meldungen, aufklappbar bis zum Reiseverlauf
     der Auskunft
   - „So wurde gerechnet“: Soll, realistischer Reisender, rückblickend bestmöglich,
     Datenlücken
   - „Für Profis“: die strukturierte Abfrage und das daraus erzeugte SQL zum Ansehen

Ergebnisse lassen sich als Link teilen und als CSV laden.

## Technik

| Baustein | Aufgabe |
|---|---|
| Oberfläche | Eine Webseite (HTML, CSS, wenig JavaScript), ausgeliefert vom Go-Dienst; mobil bedienbar, hell und dunkel |
| Fragevorlagen | Beschreibung je Vorlage: Satz mit Bausteinen, erlaubte Werte, Erklärungstext; als Daten im Repo, neue Fragen ohne Codeänderung |
| `POST /abfrage` | nimmt die strukturierte Frage (JSON), prüft jeden Baustein, setzt das SQL nur aus geprüften Bausteinen zusammen; Nutzer schreiben nie SQL |
| Rekonstruktion vieler Tage | Fragen zum Ankommen nutzen die Massenauswertung aus Teilprojekt 2 (gleiche Reise über viele Tage), Ergebnisse zwischengespeichert in ClickHouse |
| Antworttexte | aus Vorlagen mit Zahlen gefüllt; jede Zahl verweist auf ihre Herleitung |

## Offene Entscheidungen

- **Zugang:** zuerst privat über einen SSH-Tunnel, später öffentlich mit Konten.
  Mit Konten gilt die Ersteinrichtung mit Admin-Konto und Einrichtungscode.
- **Freie Frage:** Ein Textfeld „Frag in eigenen Worten“, das ein Sprachmodell in die
  strukturierte Frage übersetzt. Die Bausteine bleiben sichtbar und änderbar.
- **Reihenfolge:** zuerst die Massenauswertung (Voraussetzung für Fragen zum
  Ankommen) oder zuerst Fragen, die direkt aus ClickHouse kommen (Pünktlichkeit,
  Bahnhof, Aufzüge).

## Vorschau

Die Vorschau zeigt den Ablauf mit Beispielwerten; sie ruft keine Daten ab. Die
Zahlen im Antwortteil sind erfunden und als Beispiel gekennzeichnet.
