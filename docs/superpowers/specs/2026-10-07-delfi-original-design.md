# Fahrtenschreiber – Umstellung auf DELFI-Original mit allen Echtzeitquellen (Entwurf)

Stand: 07.10.2026 · Status: freigegeben (Entscheidungen D1–D6 in `docs/entscheidungen.md`).
Auftrag: „wir brauchen so viele Daten wie möglich – achte aber darauf, dass wir die Daten nicht redundant speichern“.

## Messungen (07.10.2026, Nacht)

| Befund | Zahl |
|---|---|
| Fahrten im Sollfahrplan: gtfs.de / DELFI-Original | 1,96 Mio. / 2,88 Mio. |
| Halte-Zeilen je Fahrplanversion: gtfs.de / DELFI-Original | 40,1 Mio. / 58,8 Mio. |
| Fahrten mit Echtzeit im selben Fenster: gtfsde_rt / delfi_original_rt | 242 / 878 |
| gtfs.de-Echtzeit auch im DELFI-Original (Schlüssel Linie, erste Abfahrt, erster Halt) | 1.532 von 5.656 Fahrten |
| Beispiel nur bei gtfs.de: S7 ab „S Potsdam Hauptbahnhof“ 6:31 | Fahrt steht im DELFI-Fahrplan, DELFI-Echtzeit fehlt |
| DELFI-Original Echtzeit nach Betreiber | BVG, S-Bahn Berlin, VHH, Hochbahn, MVG-Bus, KVB, SWB, ASEAG, DVB, üstra, BSAG u. v. a. |
| ClickHouse: `gtfs_halt` / `echtzeit_aenderung` / `echtzeit_halt` | 1.007 / 785 / 286 MiB |
| Rohdaten je Tag: gtfsde_rt | 2,9 GB |
| Hypervisor: RAM gesamt / verfügbar; ZFS frei | 125 GB / 28 GB; 2,35 TB |

**Schluss:** Die Quellen ergänzen sich (gtfs.de hat Echtzeit, die im DELFI-Original fehlt, und
umgekehrt). Alle Quellen bleiben, sie werden je Fahrt zusammengeführt. Doppelt gespeichert wird
heute an anderer Stelle: jede Fahrplanversion vollständig, und der Endstand der Echtzeit zusätzlich
zum Änderungsprotokoll.

## Ziel

1. Grundlage für Rekonstruktion, Karte, Faktentabelle und Editor ist der DELFI-Originalfahrplan.
2. Jede Fahrt bekommt die Echtzeit aus allen Quellen, die sie kennen: DELFI-Original direkt,
   gtfs.de, VBB und VBN über eine Zuordnung ihrer Fahrten zu DELFI-Fahrten.
3. Keine Information wird doppelt abgelegt.

## Entwurf

### A. Zuordnung fremder Fahrten zu DELFI-Fahrten

- Neue Tabelle `fahrt_abbildung (quelle, quell_version, trip_id, ziel_version, ziel_trip_id, verfahren, guete)`.
- Schlüssel: Linienname, erste Soll-Abfahrt (Sekunden), erster Halt; erster Halt über den Namen,
  ersatzweise über die Koordinate (auf 100 m gerundet). Mehrdeutige Treffer bleiben ohne Zuordnung
  und werden gezählt.
- Je neue Fahrplanversion einer Quelle oder des Ziels neu berechnet (in ClickHouse, ein Lauf).
- Quellen: `delfi_gtfs` → für `gtfsde_rt`, VBB-Fahrplan aus `regional_gtfs` → für `vbb_rt`,
  `vbn_gtfs` → für `vbn_rt`.

Messung 07.10.2026, 01:05 UTC (Fahrten mit Echtzeit am laufenden Tag, Treffer der Trip-ID im
eigenen Sollfahrplan; Halte-IDs der Echtzeit im DELFI-Original):

| Echtzeitquelle | Fahrten | Trip-ID im eigenen Soll | Halte-IDs im DELFI-Original |
|---|---|---|---|
| `delfi_original_rt` | 22.090 | 100 % (`delfi_original_gtfs`) | 100 % |
| `gtfsde_rt` | 8.877 | 100 % (`delfi_gtfs`) | 0 % (eigene Nummern) |
| `vbb_rt` | 6.336 | 43 % (VBB-Feed in `regional_gtfs`) | 96 % (DHID) |
| `vbn_rt` | 5.018 | 48 % (`vbn_gtfs`) | 0 % |

Folgerung für Phase 2: gtfs.de über den eigenen Sollfahrplan zuordnen (Schlüssel oben). VBB über
die Halte-IDs direkt (DHID, Halt und Soll-Zeit des ersten Halts mit Echtzeit), VBN und der Rest
von VBB über den eigenen Sollfahrplan, soweit die Trip-ID passt. Vor dem Bau messen, wie viele
VBB- und VBN-Fahrten DELFI-Original schon mit Echtzeit führt; nur der Rest bringt neue Daten.

### B. Zusammenführen ohne Doppelzählung

- Die Auskunft lädt Echtzeit aller Quellen und übersetzt Fahrt-IDs über `fahrt_abbildung`.
- Je Fahrt gilt **eine** Quelle, die erste aus `auskunft.echtzeit_vorrang` mit Daten
  (Vorgabe: `delfi_original_rt, vbb_rt, vbn_rt, gtfsde_rt`). Kein Mischen innerhalb einer Fahrt,
  damit Prognosen verschiedener Systeme nicht hin und her springen.
- `ankunft` bekommt die Spalte `echtzeit_quelle`; eine Zeile je Fahrt und Halt bleibt.
- Kennzahl im Editor und auf der Startseite: Anteil der Fahrten mit Echtzeit je Quelle.

### C. Nicht doppelt speichern

| Stelle | Heute | Neu |
|---|---|---|
| Sollfahrplan in ClickHouse | jede Version vollständig (DELFI 58,8 Mio. Zeilen je Woche, gtfs.de 40 Mio. je neuer Version) | Fahrten inhaltsadressiert: `gtfs_fahrtinhalt (quelle, inhalt_hash, halte…)` einmal je Inhalt, je Version nur `trip_id → inhalt_hash`. Unveränderte Fahrten kosten in einer neuen Version nur ihre Zuordnungszeile |
| Endstand der Echtzeit | `echtzeit_halt` zusätzlich zu `echtzeit_aenderung` | `echtzeit_halt` entfällt; Endstand per `argMax` aus `echtzeit_aenderung` bzw. aus `ankunft` |
| Rohdaten | jede Antwort einmal, Fahrpläne nur bei neuem ETag | bleibt: Rohdaten sind die Quelle für jede Neuberechnung; verschiedene Quellen sind keine Kopien |
| Faktentabelle | eine Zeile je Fahrt und Halt | bleibt, mit `echtzeit_quelle` |

### D. Kapazität

- Echtzeit-Volumen von `delfi_original_rt` über 24 h messen (Zeilen in `echtzeit_aenderung`,
  Rohdaten, Speicher der Auskunft je Tag), bevor der Speicher der Auskunft festgelegt wird.
- Rechnung für die Entscheidung: Fahrplan rund 1,5-fach (2,88 statt 1,96 Mio. Fahrten), Echtzeit
  bis zehnfach. Der Server lässt sich vergrößern (28 GB RAM frei, 2,35 TB Platte).

## Phasen

| Phase | Inhalt | Ergebnis |
|---|---|---|
| 0 | 24 h messen (läuft bereits) | Zahlen für Speicher und Platte |
| 1 | Sollfahrplan inhaltsadressiert speichern; `echtzeit_halt` abschaffen; Altbestand umziehen | weniger Platz, gleicher Inhalt |
| 2 | `fahrt_abbildung` für gtfs.de, VBB, VBN | Zuordnungsquote je Quelle |
| 3 | Auskunft, Karte, Faktenschreiber, Editor auf DELFI-Original mit Vorrang-Regel; Faktentabelle neu schreiben | Berlin, Hamburg, Stadtverkehre auf Karte und im Editor |
| 4 | VM-Größe nach Phase 0 anpassen | Reserve für ein Jahr |

## Entscheidungen des Maintainers (07.10.2026)

1. Vorrang: DELFI-Original, VBB, VBN, gtfs.de.
2. Der Server darf bis 32 GB RAM wachsen.
3. gtfs.de bleibt aufgezeichnet; Plan schreiben und umsetzen.
