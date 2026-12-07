// Orte im Überblick des Expertenmodus: die Gemeinden mit den meisten Halten als Punkte in der Farbe ihrer
// Pünktlichkeit. Sie erscheinen in einer Welle von Nord nach Süd (editor.ansicht_orte_welle_ms). Der Schalter „3D“
// neigt und dreht die Karte (ansicht_orte_neigung, ansicht_orte_drehung) und stellt je Ort eine Säule auf: je
// höher, desto mehr unpünktliche Halte. Je näher man heranzoomt, desto mehr Orte bekommen ein Fähnchen mit ihren
// Zahlen, die größten zuerst (ansicht_orte_stufen). Ein Klick auf ein Fähnchen wählt die Gemeinde. In 3D liegt das
// Gelände darunter (ansicht_gelaende_*): Höhen und Schummerung, die Säulen stehen auf dem Boden. Ab dem Zoom des
// Pulses (puls.js) treten die Orte zurück, die Bahnhöfe übernehmen.
"use strict";
const Orte = (() => {
  const { $, esc, zahl } = FS;
  let orte = [], nr = 0, welle = 1, welleUhr = 0, drei = false, faehnchen = new Map(), zeichnen = 0;
  const leer = { type: "FeatureCollection", features: [] };
  // sicht: beim Wechsel die neue Sicht aus dem Ereignis (App.a.sicht folgt erst danach)
  const aktiv = (sicht = App.a.sicht) => App.a.experte && sicht === "ueberblick";
  const ton = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const stufe = v => v == null ? "" : v >= App.ansicht.gut_ab ? "gut" : v >= App.ansicht.mittel_ab ? "mittel" : "zaeh";
  const farbe = () => ["match", ["get", "s"], "gut", ton("--gut"), "mittel", ton("--mittel"), "zaeh", ton("--schlecht"), ton("--tinte-3")];
  const ruhig = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Welle: Ort i erscheint, wenn die Front w (0 = Norden, 1 = Süden) erreicht ist; über eine Breite von .2 blendet er auf
  const auf = () => ["min", 1, ["max", 0, ["/", ["-", welle * 1.2, ["get", "w"]], .2]]];
  // der Zoom muss ganz oben im Ausdruck stehen (MapLibre); die Welle wirkt auf beide Stützwerte
  const radius = () => ["interpolate", ["linear"], ["zoom"], 5, ["*", auf(), ["+", 2.5, ["*", 6, ["get", "r"]]]], 10, ["*", auf(), ["+", 5, ["*", 12, ["get", "r"]]]]];
  const hoehe = () => ["*", auf(), ["get", "h"]];
  // ab dem Puls treten die Punkte der Orte zurück; der Zoom steht ganz oben im Ausdruck
  const deckung = voll => { const ab = App.ansicht ? App.ansicht.puls_ab_zoom : 10; return ["interpolate", ["linear"], ["zoom"], ab - 1, voll, ab, voll * .15]; };

  // Säule: ein Quadrat um den Ort, halbe Breite ansicht_orte_saeule_m beim größten Ort, kleinere schmaler
  function quadrat(o, r) {
    const m = App.ansicht.orte_saeule_m * (.35 + .65 * r), dLat = m / 111320, dLon = m / (111320 * Math.cos(o.lat * Math.PI / 180));
    return [[[o.lon - dLon, o.lat - dLat], [o.lon + dLon, o.lat - dLat], [o.lon + dLon, o.lat + dLat], [o.lon - dLon, o.lat + dLat], [o.lon - dLon, o.lat - dLat]]];
  }
  function daten() {
    if (!orte.length) return [leer, leer];
    const nord = Math.max(...orte.map(o => o.lat)), sued = Math.min(...orte.map(o => o.lat)), max = Math.max(1, orte[0].halte);
    const merkmale = orte.map((o, i) => {
      const r = Math.sqrt(o.halte / max);
      return { i, r, w: nord > sued ? (nord - o.lat) / (nord - sued) : 0, s: stufe(o.puenktlichkeit), h: o.puenktlichkeit == null ? 0 : (100 - o.puenktlichkeit) * App.ansicht.orte_hoehe_m };
    });
    for (const [i, o] of orte.entries()) o.w = merkmale[i].w;
    return [
      { type: "FeatureCollection", features: orte.map((o, i) => ({ type: "Feature", properties: merkmale[i], geometry: { type: "Point", coordinates: [o.lon, o.lat] } })) },
      { type: "FeatureCollection", features: orte.map((o, i) => ({ type: "Feature", properties: merkmale[i], geometry: { type: "Polygon", coordinates: quadrat(o, merkmale[i].r) } })) },
    ];
  }

  Karte.ebenen("ueberblick", {
    ids: ["gelaende-schatten", "orte-saeule", "orte-punkt"],
    sichtbar: id => App.a.experte && (id === "orte-punkt" || drei),
    anlegen(map, d) {
      if (map.getSource("orte")) return;
      gelaendeAnlegen(map);
      map.addSource("orte", { type: "geojson", data: d.orte || leer });
      map.addSource("orte-saeulen", { type: "geojson", data: d["orte-saeulen"] || leer });
      // unter Strecken und Abschnitten der Auswahl: die bleiben lesbar
      const unter = ["auswahl-kante", "entstehung"].find(id => map.getLayer(id));
      map.addLayer({ id: "orte-saeule", type: "fill-extrusion", source: "orte-saeulen",
        paint: { "fill-extrusion-color": farbe(), "fill-extrusion-height": hoehe(), "fill-extrusion-base": 0, "fill-extrusion-opacity": .82 } }, unter);
      map.addLayer({ id: "orte-punkt", type: "circle", source: "orte",
        paint: { "circle-color": farbe(), "circle-radius": radius(), "circle-opacity": deckung(.9), "circle-stroke-opacity": deckung(1), "circle-stroke-color": ton("--leiste"), "circle-stroke-width": 1.2, "circle-pitch-alignment": "map" } }, unter);
      gelaendeSetzen(map);
    },
  });
  Karte.tipp("ueberblick", "orte-punkt", p => {
    const o = orte[p.i];
    return o ? `<b>${esc(o.name)}</b><br><span class="leise">${o.puenktlichkeit == null ? "ohne Echtzeit" : `${zahl(o.puenktlichkeit, 1)} % pünktlich`} · ${zahl(o.halte)} Halte</span>` : "";
  });

  function malen() {
    const m = Karte.map;
    if (!m || !FS.stilBereit(m) || !m.getLayer("orte-punkt")) return;
    m.setPaintProperty("orte-punkt", "circle-radius", radius());
    m.setPaintProperty("orte-punkt", "circle-color", farbe());
    m.setPaintProperty("orte-punkt", "circle-stroke-color", ton("--leiste"));
    m.setPaintProperty("orte-saeule", "fill-extrusion-height", hoehe());
    m.setPaintProperty("orte-saeule", "fill-extrusion-color", farbe());
    if (m.getLayer("gelaende-schatten")) {
      m.setPaintProperty("gelaende-schatten", "hillshade-shadow-color", ton("--gelaende-schatten"));
      m.setPaintProperty("gelaende-schatten", "hillshade-highlight-color", ton("--gelaende-licht"));
      m.setPaintProperty("gelaende-schatten", "hillshade-accent-color", ton("--gelaende-kante"));
    }
  }
  // Welle von Nord nach Süd; bei reduzierter Bewegung oder ansicht_orte_welle_ms = 0 sofort alle
  function starteWelle() {
    cancelAnimationFrame(welleUhr);
    const dauer = App.ansicht.orte_welle_ms;
    if (!dauer || ruhig()) { welle = 1; malen(); stelleFaehnchen(); return; }
    const beginn = performance.now();
    const schritt = jetzt => {
      welle = Math.min(1, (jetzt - beginn) / dauer);
      malen(); stelleFaehnchen();
      if (welle < 1) welleUhr = requestAnimationFrame(schritt);
    };
    welle = 0;
    welleUhr = requestAnimationFrame(schritt);
  }

  // ---------- Fähnchen ----------
  // Anzahl je Zoom aus ansicht_orte_stufen ("Zoom:Anzahl", aufsteigend): die letzte Stufe, deren Zoom erreicht ist
  function anzahlBei(z) {
    let n = 0;
    for (const s of App.ansicht.orte_stufen) {
      const [zoom, anzahl] = s.split(":").map(Number);
      if (z >= zoom) n = anzahl;
    }
    return n;
  }
  const MAST = 30, BREITE = 156, HOEHE = 58; // Maße eines Fähnchens in px für die Prüfung auf Überlappung
  function element(o, i) {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "faehnchen";
    el.dataset.s = stufe(o.puenktlichkeit);
    el.setAttribute("aria-label", `${o.name}: ${o.puenktlichkeit == null ? "ohne Echtzeit" : `${zahl(o.puenktlichkeit, 1)} Prozent pünktlich`}, im Mittel ${zahl(o.mittel, 1)} Minuten verspätet. Gemeinde wählen`);
    el.innerHTML = `<span class="f-tuch"><b>${esc(o.name)}</b><span class="f-wert">${o.puenktlichkeit == null ? "–" : zahl(o.puenktlichkeit, 1)}<small> % pünktlich</small></span>` +
      `<span class="f-zeile">Ø ${zahl(o.mittel, 1)} min · ${zahl(o.ausfall, 1)} % Ausfall</span></span><i class="f-mast" aria-hidden="true"></i>`;
    el.addEventListener("click", ev => { ev.stopPropagation(); App.setzeOrt("gemeinde", o.name); });
    el.addEventListener("pointerdown", ev => ev.stopPropagation()); // Klick auf das Fähnchen zieht die Karte nicht
    const mk = new maplibregl.Marker({ element: el, anchor: "bottom-left", offset: [-1, 0] }).setLngLat([o.lon, o.lat]);
    mk.i = i;
    requestAnimationFrame(() => el.classList.add("da"));
    return mk;
  }
  function stelleFaehnchen() {
    const m = Karte.map;
    if (!m || !window.maplibregl) return;
    const sichtbar = new Set();
    if (aktiv() && orte.length) {
      const n = Math.min(anzahlBei(m.getZoom()), orte.length), max = App.ansicht.orte_faehnchen_max;
      const { width: bw, height: bh } = m.getContainer().getBoundingClientRect(), belegt = [];
      for (let i = 0; i < n && sichtbar.size < max; i++) {
        const o = orte[i];
        if (o.w > welle * 1.2 - .2) continue; // die Welle hat den Ort noch nicht erreicht
        const p = m.project([o.lon, o.lat]);
        const box = { l: p.x, r: p.x + BREITE, o: p.y - MAST - HOEHE, u: p.y };
        if (box.l < 0 || box.r > bw || box.o < 0 || box.u > bh) continue; // nur ganz sichtbare Fähnchen
        if (belegt.some(b => box.l < b.r && box.r > b.l && box.o < b.u && box.u > b.o)) continue; // ein größerer Ort hat Vorrang
        belegt.push(box);
        sichtbar.add(o.name);
        if (!faehnchen.has(o.name)) faehnchen.set(o.name, element(o, i).addTo(m));
      }
    }
    for (const [name, mk] of faehnchen) if (!sichtbar.has(name)) { mk.remove(); faehnchen.delete(name); }
  }
  const spaeter = () => { cancelAnimationFrame(zeichnen); zeichnen = requestAnimationFrame(stelleFaehnchen); };
  function alleWeg() { for (const mk of faehnchen.values()) mk.remove(); faehnchen.clear(); }

  // ---------- 3D ----------
  // Der Knopf pulsiert, bis er einmal geklickt wurde; der Browser merkt sich das unter editor.ansicht_orte_hinweis
  const hinweisName = () => (App.ansicht && App.ansicht.orte_hinweis) || "";
  function lockeZumKnopf() {
    if (!hinweisName()) return;
    let schon = false;
    try { schon = localStorage.getItem(hinweisName()) === "1"; } catch { /* ohne Speicher pulsiert er bei jedem Besuch bis zum Klick */ }
    $("dreiKnopf").classList.toggle("lockt", !schon);
  }
  function gesehen() {
    $("dreiKnopf").classList.remove("lockt");
    if (!hinweisName()) return;
    try { localStorage.setItem(hinweisName(), "1"); } catch { /* ohne Speicher */ }
  }
  // ---------- Gelände ----------
  // Höhenkacheln als raster-dem; dieselbe Quelle trägt die Höhen (setTerrain) und die Schummerung
  function gelaendeAnlegen(map) {
    const an = App.ansicht;
    if (!an || !an.gelaende_kacheln || map.getSource("gelaende")) return;
    map.addSource("gelaende", { type: "raster-dem", tiles: [an.gelaende_kacheln], encoding: an.gelaende_kodierung, tileSize: 256,
      maxzoom: an.gelaende_max_zoom, attribution: esc(an.gelaende_quelle) });
    // die Schummerung zuunterst über der Grundkarte, unter allen Daten
    const erste = map.getStyle().layers.find(l => l.type !== "background" && l.type !== "fill" && l.type !== "raster");
    map.addLayer({ id: "gelaende-schatten", type: "hillshade", source: "gelaende",
      paint: { "hillshade-exaggeration": App.ansicht.gelaende_schummerung, "hillshade-shadow-color": ton("--gelaende-schatten"), "hillshade-highlight-color": ton("--gelaende-licht"),
        "hillshade-accent-color": ton("--gelaende-kante"), "hillshade-illumination-direction": 315 } }, erste && erste.id);
  }
  function gelaendeSetzen(map, sicht) {
    if (!map.getSource("gelaende")) return;
    const an = drei && aktiv(sicht);
    if (!!map.getTerrain() === an) return;
    map.stop(); // eine laufende Kamerafahrt endet vor dem Wechsel, siehe neige
    try { map.setTerrain(an ? { source: "gelaende", exaggeration: App.ansicht.gelaende_ueberhoehung } : null); }
    catch (e) { console.error("Gelände:", e); } // ohne Gelände bleibt die Karte flach und bedienbar
  }

  let kompass = null;
  function setzeDrei(an) {
    drei = an;
    if (an) App.melde("drei", "an");
    App.merke({ d3: an ? 1 : undefined });
    $("dreiKnopf").setAttribute("aria-pressed", String(an));
    neige();
    document.dispatchEvent(new Event("orte-legende")); // die Legende des Überblicks nennt Säulen und Bedienung
  }
  // Neigung nur im Überblick des Expertenmodus; in den übrigen Sichten liegt die Karte flach
  function neige(sicht) {
    const m = Karte.map;
    if (!m) return;
    const an = drei && aktiv(sicht), dauer = ruhig() ? 0 : 1200;
    if (an && !kompass) { kompass = new maplibregl.NavigationControl({ showZoom: false, visualizePitch: true }); m.addControl(kompass, "bottom-right"); }
    if (!an && kompass) { m.removeControl(kompass); kompass = null; }
    const ziel = an ? { pitch: App.ansicht.orte_neigung, bearing: App.ansicht.orte_drehung } : { pitch: 0, bearing: 0 };
    const fahren = Math.abs(m.getPitch() - ziel.pitch) > .5 || Math.abs(m.getBearing() - ziel.bearing) > .5, bereit = FS.stilBereit(m);
    // Das Gelände steht vor der Kamerafahrt: MapLibre 4.7 wirft in _updateElevation, wenn eine Fahrt ohne Gelände begann und es
    // währenddessen hinzukommt; die Aufgabenschlange des Renderers hängt dann und die Karte zeichnet nie wieder. Beim Abschalten
    // fährt die Karte zuerst flach und das Gelände geht nach dem Ende der Fahrt.
    if (an && bereit) gelaendeSetzen(m, sicht);
    if (fahren) m.easeTo({ ...ziel, duration: dauer });
    if (!an && bereit) {
      if (fahren && dauer && m.getTerrain()) m.once("moveend", () => gelaendeSetzen(m));
      else gelaendeSetzen(m, sicht);
    }
    Karte.zeigeEbenen();
  }

  async function lade(sicht) {
    if (!aktiv(sicht)) return;
    const meine = ++nr, a = App.a;
    try {
      const d = await App.hole("/erkunden/orte", { von: a.von, bis: a.bis, toleranz_min: a.toleranz, filter: a.filter.filter(f => !App.ortDimensionen.includes(f.dimension)) },
        { grund: "Die Orte werden ausgewertet …" });
      if (meine !== nr) return;
      orte = d.orte;
    } catch (e) {
      if (meine !== nr) return;
      orte = [];
      App.zeigeFehler(`Die Orte für die Karte ließen sich nicht laden: ${e.message}`);
    }
    const [punkte, saeulen] = daten();
    alleWeg();
    Karte.setzeDaten("orte", punkte);
    Karte.setzeDaten("orte-saeulen", saeulen);
    Karte.wenn(starteWelle);
  }

  function start() {
    drei = !!App.a.m.d3;
    $("dreiKnopf").setAttribute("aria-pressed", String(drei));
    $("dreiKnopf").addEventListener("click", () => { gesehen(); setzeDrei(!drei); });
    lockeZumKnopf();
    // nach dem Umbau beim Moduswechsel: geneigt im Überblick des Expertenmodus, flach, sobald 3D woanders endet
    App.ruheLage(() => drei && aktiv() ? { pitch: App.ansicht.orte_neigung, bearing: App.ansicht.orte_drehung } : drei ? { pitch: 0, bearing: 0 } : null);
    Karte.wenn(m => { m.on("move", spaeter); neige(); });
    App.beiAuswahl(() => { if (aktiv()) lade(); });
    App.beiSicht(s => { if (aktiv(s)) lade(s); else alleWeg(); Karte.wenn(() => neige(s)); });
    App.beiModus(() => { malen(); if (aktiv()) lade(); else alleWeg(); Karte.wenn(() => neige()); });
    if (aktiv()) lade();
  }
  // Einträge für die Legende des Überblicks im Expertenmodus
  function legende() {
    if (!App.a.experte) return [];
    return [`<i class="punkt" style="background:var(--gut)"></i><span>Gemeinden mit den meisten Halten in der Farbe ihrer Pünktlichkeit; je größer, desto mehr Halte</span>`,
      `<i class="punkt faehnchen-legende"></i><span>Fähnchen mit Pünktlichkeit, mittlerer Verspätung und Ausfällen; je näher du heranzoomst, desto mehr Orte. Ein Klick wählt die Gemeinde</span>`,
      drei ? `<i class="strich" style="background:var(--schlecht);height:10px;width:5px"></i><span>3D: je höher die Säule, desto mehr unpünktliche Halte. Drehen und neigen: rechte Maustaste oder Strg und Ziehen, auf dem Handy zwei Finger</span>`
        : `<i class="punkt" style="border:1px solid var(--tinte-2)"></i><span>„3D“ oben links neigt die Karte, zeigt das Gelände und stellt Säulen auf</span>`,
      ...(drei && App.ansicht.gelaende_kacheln ? [`<i class="punkt gelaende-legende"></i><span>Gelände ${zahl(App.ansicht.gelaende_ueberhoehung, 1)}-fach überhöht. ${esc(App.ansicht.gelaende_quelle)}</span>`] : [])];
  }
  App.modul("orte", { start, lade() {} });
  return { legende };
})();
