// Puls im Überblick des Expertenmodus, ab editor.ansicht_puls_ab_zoom: die Lage der Fahrten um diese Uhrzeit
// (/karte/lage, ±fenster_min/2). Jede Bewegung steht für Daten:
//   - Ring je Bahnhof: er geht im Takt der Ankünfte auf, ansicht_puls_zeitraffer-fach beschleunigt, höchstens alle
//     ansicht_puls_kuerzester_takt; Farbe und Weite folgen der mittleren Verspätung (ansicht_puls_stufen). Ohne
//     Echtzeit bleibt der Bahnhof grau und still. Ein roter Rand am Kern heißt: Ausfälle im Fenster.
//   - Fluss auf den Abschnitten: Striche laufen umso schneller, je mehr Fahrten dort unterwegs waren
//     (ansicht_puls_takt); die Farbe zeigt die Verspätung bei Ankunft, die Breite die Zahl der Fahrten.
// Heute ist die Lage live und frischt sich auf (ansicht_puls_auffrischen); an einem früheren Tag zeigt sie dessen
// Lage zur selben Uhrzeit. Bei reduzierter Bewegung stehen Ringe und Striche still.
"use strict";
const Puls = (() => {
  const { $, esc, zahl } = FS;
  const leer = { type: "FeatureCollection", features: [] };
  const FLUSS = ["puls-fluss-0", "puls-fluss-1", "puls-fluss-2"];
  // Strichmuster, die nacheinander gezeigt einen wandernden Strich ergeben (Länge, Lücke in Linienbreiten)
  const MUSTER = [[0, 4, 3], [.5, 4, 2.5], [1, 4, 2], [1.5, 4, 1.5], [2, 4, 1], [2.5, 4, .5], [3, 4, 0],
    [0, .5, 3, 3.5], [0, 1, 3, 3], [0, 1.5, 3, 2.5], [0, 2, 3, 2], [0, 2.5, 3, 1.5], [0, 3, 3, 1], [0, 3.5, 3, .5]];
  const SCHRITTE = [3, 7, 14]; // Muster je Sekunde für langsamen, mittleren und schnellen Fluss
  let nr = 0, geladen = null, uhr = 0, auffrischUhr = 0, letzte = 0, anzahl = 0, stand = null, fehler = "", steuerung = null;
  const ton = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const ruhig = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const aktiv = (sicht = App.a.sicht) => App.a.experte && sicht === "ueberblick";
  const nah = () => !!Karte.map && Karte.map.getZoom() >= App.ansicht.puls_ab_zoom;
  const stufe = m => { const [g, z] = App.ansicht.puls_stufen; return m <= g ? "gut" : m <= z ? "mittel" : "zaeh"; };
  const farbe = () => ["match", ["get", "s"], "gut", ton("--gut"), "mittel", ton("--mittel"), "zaeh", ton("--schlecht"), ton("--tinte-3")];
  // gleichmäßig verteilter Versatz aus der Kennung: benachbarte Bahnhöfe pulsen nicht im Gleichschritt
  const versatz = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0) / 4294967296; };

  // ---------- Daten ----------
  function aufbereiten(d) {
    const fenster = App.konfig.fenster_min * 60, raffer = App.ansicht.puls_zeitraffer, hoechst = 1000 / App.ansicht.puls_kuerzester_takt_ms;
    const [t1, t2] = App.ansicht.puls_takt;
    const halte = d.halte.features.map(f => {
      const p = f.properties, echt = p.e > 0;
      return { ...f, properties: { i: p.i, n: p.n, m: p.m, a: p.a, e: p.e, s: echt ? stufe(p.m) : "",
        f: echt ? Math.min(hoechst, p.n / fenster * raffer) : 0, o: versatz(p.i), l: echt ? 1 : 0,
        r: Math.min(9, 2 + 1.1 * Math.sqrt(p.n)), w: 8 + 2.2 * Math.min(12, Math.max(0, p.m)) } };
    });
    const abschnitte = d.abschnitte.features.map(f => {
      const p = f.properties;
      return { ...f, properties: { n: p.n, d: p.d, l: p.l, s: stufe(p.d), t: p.n >= t2 ? 2 : p.n >= t1 ? 1 : 0 } };
    });
    return [{ type: "FeatureCollection", features: halte }, { type: "FeatureCollection", features: abschnitte }];
  }
  // derselbe Zeitpunkt wie die Uhr, am letzten Tag der Auswahl; heute heißt live
  function zeitpunkt() {
    const jetzt = new Date(), tag = App.a.bis || App.heute();
    if (tag === App.heute()) return { live: true, zeit: jetzt };
    const [j, m, t] = tag.split("-").map(Number);
    return { live: false, zeit: new Date(j, m - 1, t, jetzt.getHours(), jetzt.getMinutes()) };
  }
  function rahmen() {
    const b = Karte.map.getBounds(), r = App.konfig.rand || 0;
    const bx = (b.getEast() - b.getWest()) * r, by = (b.getNorth() - b.getSouth()) * r;
    return [b.getWest() - bx, b.getSouth() - by, b.getEast() + bx, b.getNorth() + by];
  }
  function enthalten(r) {
    const b = Karte.map.getBounds();
    return b.getWest() >= r[0] && b.getSouth() >= r[1] && b.getEast() <= r[2] && b.getNorth() <= r[3];
  }
  // im Hintergrund, ohne Ladefenster: der Puls schmückt die Karte, die Auswertung rechts geht vor
  async function lade(neu = false) {
    if (!aktiv() || !nah()) { zeigeHud(); halte(); return; }
    const zp = zeitpunkt(), minute = new Date(Math.floor(zp.zeit.getTime() / 60000) * 60000).toISOString();
    if (!neu && geladen && geladen.minute === minute && enthalten(geladen.rahmen)) { laufe(); return; }
    const r = rahmen(), meine = ++nr;
    if (steuerung) steuerung.abort();
    steuerung = new AbortController();
    stand = { ...zp, laedt: true }; zeigeHud();
    try {
      const q = new URLSearchParams({ zeit: minute, rahmen: r.map(v => v.toFixed(4)).join(","), zoom: Karte.map.getZoom().toFixed(1) });
      const d = await FS.json("/karte/lage?" + q, undefined, { signal: steuerung.signal });
      if (meine !== nr) return;
      const [h, a] = aufbereiten(d);
      Karte.setzeDaten("puls-halte", h); Karte.setzeDaten("puls-abschnitte", a);
      geladen = { minute, rahmen: r };
      anzahl = d.halte_gesamt; fehler = "";
      stand = { ...zp, zeit: new Date(d.zeit) };
    } catch (e) {
      if (meine !== nr || e.name === "AbortError") return;
      fehler = e.message; geladen = null; stand = zp;
    }
    zeigeHud(); laufe();
  }

  // ---------- Bewegung ----------
  // Phase je Bahnhof: Bruchteil von Zeit mal Takt plus Versatz; der Ring wächst um w und blendet dabei aus
  const phase = t => ["%", ["+", ["*", t, ["get", "f"]], ["get", "o"]], 1];
  function male(t) {
    const m = Karte.map;
    if (!FS.stilBereit(m) || !m.getLayer("puls-ring")) return;
    const p = phase(t);
    m.setPaintProperty("puls-ring", "circle-radius", ["+", ["get", "r"], ["*", ["get", "w"], p]]);
    m.setPaintProperty("puls-ring", "circle-stroke-opacity", ["*", ["get", "l"], .85, ["^", ["-", 1, p], 2]]);
    FLUSS.forEach((id, k) => m.setPaintProperty(id, "line-dasharray", MUSTER[Math.floor(t * SCHRITTE[k]) % MUSTER.length]));
  }
  function laufe() {
    cancelAnimationFrame(uhr);
    if (!aktiv() || !nah() || !geladen) return;
    if (ruhig()) { male(.5); return; } // still: halber Ring, die Weite zeigt weiter die Verspätung
    const schritt = jetzt => {
      if (jetzt - letzte >= 33) { letzte = jetzt; male(jetzt / 1000); } // rund 30 Bilder je Sekunde reichen
      uhr = requestAnimationFrame(schritt);
    };
    uhr = requestAnimationFrame(schritt);
  }
  function halte() { cancelAnimationFrame(uhr); }

  // ---------- Anzeige ----------
  const uhrzeit = d => d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  function zeigeHud() {
    const hud = $("pulsHud");
    hud.hidden = !aktiv();
    if (hud.hidden) return;
    hud.dataset.live = String(!!(stand && stand.live && nah() && !fehler));
    if (!nah()) {
      hud.dataset.zustand = "fern";
      $("pulsText").textContent = "Heranzoomen: Bahnhöfe pulsen im Takt ihrer Ankünfte";
      return;
    }
    hud.dataset.zustand = fehler ? "fehler" : "da";
    const wann = stand ? (stand.live ? `Live ${uhrzeit(stand.zeit)}` : `${stand.zeit.getDate()}.${stand.zeit.getMonth() + 1}. ${uhrzeit(stand.zeit)}`) : "";
    $("pulsText").textContent = fehler ? `Puls nicht verfügbar: ${fehler}`
      : stand && stand.laedt ? `${wann} · Lage wird geladen …`
      : `${wann} · ±${App.konfig.fenster_min / 2} min · ${zahl(anzahl)} Halte · Puls ${App.ansicht.puls_zeitraffer}-fach`;
  }

  Karte.ebenen("ueberblick", {
    ids: ["puls-spur", ...FLUSS, "puls-ring", "puls-kern"],
    sichtbar: () => App.a.experte,
    anlegen(map, d) {
      if (map.getSource("puls-halte")) return;
      const ab = App.ansicht ? App.ansicht.puls_ab_zoom : 10;
      map.addSource("puls-halte", { type: "geojson", data: d["puls-halte"] || leer });
      map.addSource("puls-abschnitte", { type: "geojson", data: d["puls-abschnitte"] || leer });
      const breite = ["min", 5, ["+", .8, ["*", .35, ["sqrt", ["get", "n"]]]]];
      // Spur: der Abschnitt schwach leuchtend, darüber der Fluss
      map.addLayer({ id: "puls-spur", type: "line", source: "puls-abschnitte", minzoom: ab, layout: { "line-cap": "round" },
        paint: { "line-color": farbe(), "line-width": ["*", 3, breite], "line-opacity": .12, "line-blur": 2 } });
      FLUSS.forEach((id, k) => map.addLayer({ id, type: "line", source: "puls-abschnitte", minzoom: ab, filter: ["==", ["get", "t"], k],
        paint: { "line-color": farbe(), "line-width": breite, "line-opacity": .8, "line-dasharray": MUSTER[0] } }));
      map.addLayer({ id: "puls-ring", type: "circle", source: "puls-halte", minzoom: ab,
        paint: { "circle-color": "rgba(0,0,0,0)", "circle-radius": ["get", "r"], "circle-stroke-color": farbe(), "circle-stroke-width": 1.2,
          "circle-stroke-opacity": 0, "circle-pitch-alignment": "map" } });
      map.addLayer({ id: "puls-kern", type: "circle", source: "puls-halte", minzoom: ab,
        paint: { "circle-color": farbe(), "circle-radius": ["get", "r"], "circle-opacity": .95, "circle-pitch-alignment": "map",
          "circle-stroke-color": ["case", [">", ["get", "a"], 0], ton("--schlecht"), ton("--leiste")], "circle-stroke-width": ["case", [">", ["get", "a"], 0], 2, 1] } });
    },
  });
  Karte.tipp("ueberblick", "puls-kern", p => {
    const echt = +p.e > 0;
    return `<b>${zahl(+p.n)} Ankünfte</b> in ±${App.konfig.fenster_min / 2} min<br><span class="leise">${echt ? `Ø ${zahl(+p.m, 1)} min verspätet, Echtzeit für ${zahl(+p.e)} %` : "ohne Echtzeit"}` +
      `${+p.a ? ` · ${zahl(+p.a)} ausgefallen` : ""}</span>`;
  });
  Karte.tipp("ueberblick", "puls-spur", p => `<b>${zahl(+p.n)} Fahrten</b>${p.l ? ` · ${esc(p.l)}` : ""}<br><span class="leise">Ø ${zahl(+p.d, 1)} min verspätet bei Ankunft</span>`);

  function farbenNeu() {
    const m = Karte.map;
    if (!FS.stilBereit(m) || !m.getLayer("puls-kern")) return;
    for (const id of ["puls-spur", ...FLUSS]) m.setPaintProperty(id, "line-color", farbe());
    m.setPaintProperty("puls-ring", "circle-stroke-color", farbe());
    m.setPaintProperty("puls-kern", "circle-color", farbe());
  }
  function start() {
    let warte = 0;
    Karte.wenn(m => {
      m.on("moveend", () => { clearTimeout(warte); warte = setTimeout(lade, 250); });
      m.on("zoom", zeigeHud);
      lade();
    });
    App.beiAuswahl(() => { geladen = null; lade(); });
    App.beiSicht(s => { if (aktiv(s)) setTimeout(lade, 0); else { halte(); $("pulsHud").hidden = true; } });
    App.beiModus(() => { farbenNeu(); geladen = null; setTimeout(lade, 0); });
    // live: die Lage regelmäßig neu holen; im verborgenen Tab ruht die Bewegung ohnehin (requestAnimationFrame)
    auffrischUhr = setInterval(() => { if (stand && stand.live && aktiv() && nah() && !document.hidden) lade(true); }, App.ansicht.puls_auffrischen_ms);
  }
  // Einträge für die Legende des Überblicks im Expertenmodus
  function legende() {
    if (!App.a.experte) return [];
    return [`<i class="punkt puls-legende"></i><span>Ab Zoom ${App.ansicht.puls_ab_zoom}: Ring je Bahnhof im Takt seiner Ankünfte (${App.ansicht.puls_zeitraffer}-fach beschleunigt); weiter und röter, je mehr Verspätung. Grau und still: ohne Echtzeit. Roter Rand: Ausfälle</span>`,
      `<i class="strich puls-fluss-legende"></i><span>Fluss auf den Abschnitten: je mehr Fahrten, desto schneller; Farbe nach der Verspätung bei Ankunft</span>`];
  }
  App.modul("puls", { start, lade() {} });
  return { legende };
})();
