# Entwurf: Meldung an DELFI (route_type 0 bei Buslinien und einer Standseilbahn)

**An:** info@delfi.de
**Betreff:** Deutschlandweite Sollfahrplandaten (GTFS): Buslinien in Mecklenburg-Vorpommern und eine Standseilbahn mit route_type 0 (Straßenbahn)

---

Guten Tag,

in den deutschlandweiten Sollfahrplandaten (GTFS, Abruf vom 07.10.2026) sind uns zwei Fälle mit
`route_type` 0 (Straßenbahn) aufgefallen, die nach unserer Prüfung keine Straßenbahnen sind.

**1. Buslinien in Mecklenburg-Vorpommern (VLP, VVR)**

32 Buslinien führen zusätzlich eine Linienvariante mit `route_type` 0, etwa `de:vmv:vlp-840:_0` neben
`de:vmv:vlp-840:_700` und `de:vmv:vlp-840:_715`. Die Fahrten der Variante `_0` (951 Fahrten) bedienen
dieselben Halte mit denselben Zielen wie die Busfahrten und verkehren laut `calendar_dates.txt` nur am
19. und 20.09.2026. An ihren Halten liegen keine Straßenbahngleise; wir haben sie mit dem Gleisnetz aus
OpenStreetMap abgeglichen (höchstens 300 m Abstand, weniger als die Hälfte der Halte an einem Gleis).
Vermutlich handelt es sich um einen Sonderfahrplan (etwa Ersatzverkehr), dessen Verkehrsmittel beim Export
falsch gesetzt wurde.

Betroffen sind diese Linien:

| Betreiber | route_id | Linie | Halte | davon an einem Gleis |
|---|---|---|---|---|
| Verkehrsgesellschaft Ludwigslust-Parchim | de:vmv:vlp-5504:_0 | 5504 | 43 | 2 |
| Verkehrsgesellschaft Ludwigslust-Parchim | de:vmv:vlp-5505:_0 | 5505 | 76 | 1 |
| Verkehrsgesellschaft Ludwigslust-Parchim | de:vmv:vlp-800:_0 | 800 | 12 | 2 |
| Verkehrsgesellschaft Ludwigslust-Parchim | de:vmv:vlp-801:_0 | 801 | 58 | 2 |
| Verkehrsgesellschaft Ludwigslust-Parchim | de:vmv:vlp-802:_0 | 802 | 25 | 7 |
| Verkehrsgesellschaft Ludwigslust-Parchim | de:vmv:vlp-803:_0 | 803 | 59 | 16 |
| Verkehrsgesellschaft Ludwigslust-Parchim | de:vmv:vlp-804:_0 | 804 | 61 | 2 |
| Verkehrsgesellschaft Ludwigslust-Parchim | de:vmv:vlp-806:_0 | 806 | 21 | 1 |
| Verkehrsgesellschaft Ludwigslust-Parchim | de:vmv:vlp-809:_0 | 809 | 32 | 2 |
| Verkehrsgesellschaft Ludwigslust-Parchim | de:vmv:vlp-810:_0 | 810 | 53 | 3 |
| Verkehrsgesellschaft Ludwigslust-Parchim | de:vmv:vlp-811:_0 | 811 | 67 | 1 |
| Verkehrsgesellschaft Ludwigslust-Parchim | de:vmv:vlp-816:_0 | 816 | 28 | 1 |
| Verkehrsgesellschaft Ludwigslust-Parchim | de:vmv:vlp-820:_0 | 820 | 48 | 10 |
| Verkehrsgesellschaft Ludwigslust-Parchim | de:vmv:vlp-824:_0 | 824 | 42 | 2 |
| Verkehrsgesellschaft Ludwigslust-Parchim | de:vmv:vlp-825:_0 | 825 | 20 | 2 |
| Verkehrsgesellschaft Ludwigslust-Parchim | de:vmv:vlp-826:_0 | 826 | 39 | 1 |
| Verkehrsgesellschaft Ludwigslust-Parchim | de:vmv:vlp-832:_0 | 832 | 54 | 7 |
| Verkehrsgesellschaft Ludwigslust-Parchim | de:vmv:vlp-839:_0 | 839 | 32 | 1 |
| Verkehrsgesellschaft Ludwigslust-Parchim | de:vmv:vlp-840:_0 | 840 | 87 | 12 |
| Verkehrsgesellschaft Ludwigslust-Parchim | de:vmv:vlp-841:_0 | 841 | 71 | 4 |
| Verkehrsgesellschaft Ludwigslust-Parchim | de:vmv:vlp-842:_0 | 842 | 40 | 1 |
| Verkehrsgesellschaft Ludwigslust-Parchim | de:vmv:vlp-843:_0 | 843 | 74 | 9 |
| Verkehrsgesellschaft Ludwigslust-Parchim | de:vmv:vlp-844:_0 | 844 | 46 | 4 |
| Verkehrsgesellschaft Ludwigslust-Parchim | de:vmv:vlp-845:_0 | 845 | 42 | 0 |
| Verkehrsgesellschaft Ludwigslust-Parchim | de:vmv:vlp-846:_0 | 846 | 32 | 1 |
| Verkehrsgesellschaft Ludwigslust-Parchim | de:vmv:vlp-847:_0 | 847 | 56 | 9 |
| Verkehrsgesellschaft Ludwigslust-Parchim | de:vmv:vlp-848:_0 | 848 | 34 | 5 |
| Verkehrsgesellschaft Ludwigslust-Parchim | de:vmv:vlp-849:_0 | 849 | 25 | 6 |
| Verkehrsgesellschaft Ludwigslust-Parchim | de:vmv:vlp-8859:_0 | 8859 | 12 | 2 |
| Verkehrsgesellschaft Vorpommern-Rügen | de:vmv:vvr-715:_0 | 715 | 64 | 1 |
| Verkehrsgesellschaft Vorpommern-Rügen | de:vmv:vvr-716:_0 | 716 | 58 | 12 |
| Verkehrsgesellschaft Vorpommern-Rügen | de:vmv:vvr-717:_0 | 717 | 47 | 3 |

**2. Künzelsauer Bergbahn**

`de:h3nv:31030_:_0` (Linie „KBB“, Betreiber „Bus (Region)“) verbindet „Künzelsau Bergbahn Talstation“ und
„Taläcker Bergbahn Bergstation“ (rund 1 km, 7 Minuten, 354 Fahrten). Das ist eine Standseilbahn; passend
wäre `route_type` 7 (Funicular).

Folge für Nutzer der Daten: Diese Fahrten erscheinen als Straßenbahn, etwa in Verkehrsmittel-Statistiken
und auf Karten. Wir führen die Busse bei uns vorerst als Bus und die Bergbahn als Standseilbahn.

Können Sie prüfen, ob der Typ in den Ausgangsdaten der Verbünde oder bei der Zusammenführung entsteht?

Die vollständige Liste stellen wir gern auch als CSV bereit.

Mit freundlichen Grüßen

Das Team von oepnv.net
https://oepnv.net
