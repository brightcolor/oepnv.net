// Die eine Karte der Anwendung. Jede Sicht meldet ihre Ebenen an (Karte.ebenen); sichtbar sind nur die Ebenen
// der aktiven Sicht. Die Grundkarte folgt dem Modus (hell, im Expertenmodus dunkel) oder der Wahl des Betrachters.
// Für den Vergleich zweier Tage legt Karte.vergleich eine zweite Karte mit denselben Ebenen dazu; sie folgt dem
// Ausschnitt der ersten und ist links bzw. oben vom Schieber sichtbar oder steht links daneben. Ortsnamen der
// Grundkarte (auskunft.karte_ortsnamen) liegen über den Daten und folgen den Token --karte-ort* aus app.css.
"use strict";
const Karte = (() => {
  const { $, esc } = FS;
  const leer = { type: "FeatureCollection", features: [] };
  const anmeldungen = {};  // Sicht -> [{ anlegen(map), ids, sichtbar(id) }]
  const daten = {};        // Quelle -> GeoJSON; nach einem Stilwechsel legt anlegen die Ebenen mit diesen Daten neu an
  const klicks = {};       // Sicht -> Funktion(Ereignis)
  const zeigerIds = [];     // Ebenen, über denen der Mauszeiger zur Hand wird
  const tipps = {};        // Sicht -> [{ id, text(Eigenschaften) }]: Hinweis beim Überfahren, die erste getroffene Ebene zählt
  const warteschlange = [];  // Aufgaben, die laufen, sobald die Karte ihren ersten Stil geladen hat
  const datenB = {};       // Quelle -> GeoJSON der zweiten Karte (Vergleich)
  let fertig = false;
  const wenn = f => { if (fertig) f(Karte.map); else warteschlange.push(f); };
  let karte = null, zweite = null, sicht = "ueberblick", bereit = null, konfig = null, stilName = "", stilUrl = "", zeigerBereit = false;
  function zeigerAn(m, id) {
    m.on("mouseenter", id, () => { m.getCanvas().style.cursor = "pointer"; });
    m.on("mouseleave", id, () => { m.getCanvas().style.cursor = ""; });
  }

  // Hinweis beim Überfahren (nur mit Maus): ein paar Pixel Spielraum wie beim Klick; ohne Treffer verschwindet er
  function tippAn(m) {
    if (!matchMedia("(hover: hover)").matches) return;
    let popup = null;
    const weg = () => { if (popup) popup.remove(); };
    m.on("mousemove", e => {
      const r = 6, feld = [[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]];
      for (const t of (tipps[sicht] || [])) {
        if (!m.getLayer(t.id)) continue;
        const f = m.queryRenderedFeatures(feld, { layers: [t.id] })[0];
        const html = f && t.text(f.properties);
        if (!html) continue;
        popup ||= new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "kartentipp", offset: 12, maxWidth: "300px" });
        popup.setLngLat(e.lngLat).setHTML(html).addTo(m);
        return;
      }
      weg();
    });
    m.getCanvas().addEventListener("mouseleave", weg);
    m.on("movestart", weg);
  }

  const stilBereit = () => FS.stilBereit(karte);
  const speicherSchluessel = () => "fahrtenschreiber-grundkarte-" + (App.a.experte ? "dunkel" : "hell");
  function stilWahl() {
    const stile = konfig.stile;
    let name = null;
    try { name = localStorage.getItem(speicherSchluessel()); } catch { /* ohne Speicher */ }
    if (!stile.some(s => s.name === name)) name = App.a.experte && konfig.stil_dunkel ? konfig.stil_dunkel : stile[0].name;
    return stile.find(s => s.name === name) || stile[0];
  }
  function zeichneGrundkartenWahl() {
    $("grundkarte").innerHTML = konfig.stile.map(s => `<option${s.name === stilName ? " selected" : ""}>${esc(s.name)}</option>`).join("");
  }

  // Ortsnamen der OpenStreetMap-Kacheln (Quelle openmaptiles) in der eingestellten Sprache, sonst Landessprache
  function spracheSetzen(m) {
    if (!konfig.sprache) return;
    for (const l of m.getStyle().layers) {
      if (l.type !== "symbol" || l.source !== "openmaptiles" || !l.layout || !l.layout["text-field"]) continue;
      if (!JSON.stringify(l.layout["text-field"]).includes("name")) continue;
      m.setLayoutProperty(l.id, "text-field", ["coalesce", ["get", "name:" + konfig.sprache], ["get", "name"]]);
    }
  }
  // Ortsnamen lesbar: über die eigenen Ebenen legen, Farbe und Rand aus den Token des Modus, Schrift größer.
  // Die Größe nur einmal je geladenem Stil setzen, sonst wüchse sie mit jedem Aufruf.
  const ortsEbenen = m => m.getStyle().layers.filter(l => l.type === "symbol" && (konfig.ortsnamen || []).includes(l["source-layer"]) && l.layout && l.layout["text-field"]);
  const token = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  function ortsnamenNachOben(m) { for (const l of ortsEbenen(m)) m.moveLayer(l.id); }
  function ortsnamenFarbe(m) {
    if (!FS.stilBereit(m)) return;
    const farbe = token("--karte-ort"), rand = token("--karte-ort-rand"), breite = parseFloat(token("--karte-ort-randbreite")), weich = parseFloat(token("--karte-ort-randweich"));
    for (const l of ortsEbenen(m)) {
      if (farbe) m.setPaintProperty(l.id, "text-color", farbe);
      if (rand) m.setPaintProperty(l.id, "text-halo-color", rand);
      if (!isNaN(breite)) m.setPaintProperty(l.id, "text-halo-width", breite);
      if (!isNaN(weich)) m.setPaintProperty(l.id, "text-halo-blur", weich);
    }
  }
  // Schriftgröße mal f: Zahlen direkt, bei Stufen über die Zoomstufe nur die Ausgaben, sonst als Ausdruck
  function vergroessert(w, f) {
    if (typeof w === "number") return Math.round(w * f * 10) / 10;
    if (Array.isArray(w) && w[0] === "interpolate") return w.map((x, i) => i >= 4 && (i - 4) % 2 === 0 ? vergroessert(x, f) : x);
    if (Array.isArray(w) && w[0] === "step") return w.map((x, i) => i >= 2 && (i - 2) % 2 === 0 ? vergroessert(x, f) : x);
    if (Array.isArray(w)) return ["*", f, w];
    if (w && Array.isArray(w.stops)) return { ...w, stops: w.stops.map(([z, v]) => [z, vergroessert(v, f)]) };
    return w;
  }
  function ortsnamenGroesse(m) {
    const f = parseFloat(token("--karte-ort-groesse"));
    if (isNaN(f) || f === 1) return;
    for (const l of ortsEbenen(m)) m.setLayoutProperty(l.id, "text-size", vergroessert(l.layout["text-size"] ?? 16, f));
  }
  function anlegen(m, d) {
    spracheSetzen(m);
    for (const liste of Object.values(anmeldungen)) for (const e of liste) e.anlegen(m, d);
    ortsnamenNachOben(m); ortsnamenFarbe(m); ortsnamenGroesse(m);
    zeigeEbenen();
  }
  // Sichtbarkeit: Ebenen der aktiven Sicht nach ihrer eigenen Regel, alle anderen aus; auf beiden Karten gleich
  function zeigeEbenen() {
    for (const m of [karte, zweite]) {
      if (!FS.stilBereit(m)) continue;
      for (const [s, liste] of Object.entries(anmeldungen)) for (const e of liste) for (const id of e.ids) {
        if (!m.getLayer(id)) continue;
        const an = s === sicht && (!e.sichtbar || e.sichtbar(id));
        m.setLayoutProperty(id, "visibility", an ? "visible" : "none");
      }
    }
  }

  function wechsleStil(stil) {
    if (!karte || stil.name === stilName) return;
    stilName = stil.name; stilUrl = stil.url;
    zeichneGrundkartenWahl();
    $("karte").classList.add("wechsel");
    karte.once("idle", () => $("karte").classList.remove("wechsel"));
    karte.setStyle(stil.url, { diff: false }); // ganz neu laden: beim Abgleich feuert style.load nicht und die eigenen Ebenen gingen verloren
    if (zweite) zweite.setStyle(stil.url, { diff: false });
  }

  // ---------- Vergleich: zweite Karte zum Schieben (senkrecht, waagerecht) oder nebeneinander ----------
  let entkoppeln = null, anteil = .5, ziehen = false, art = "senkrecht";
  // beide Karten zeigen denselben Ausschnitt; wer bewegt wird, führt, die andere springt mit
  function koppeln(a, b) {
    let fuehrt = null;
    const folge = (von, zu) => () => {
      if (fuehrt && fuehrt !== von) return;
      fuehrt = von;
      zu.jumpTo({ center: von.getCenter(), zoom: von.getZoom(), bearing: von.getBearing(), pitch: von.getPitch() });
      fuehrt = null;
    };
    const fa = folge(a, b), fb = folge(b, a);
    a.on("move", fa); b.on("move", fb);
    return () => { a.off("move", fa); b.off("move", fb); };
  }
  // anteil: Teil der Karte vor dem Schieber (links bzw. oben, 0 bis 1); der Steg mit den Tagen bleibt ganz im Bild
  // und waagerecht unter den Knöpfen oben in der Karte
  function setzeSchnitt(x) {
    anteil = Math.min(1, Math.max(0, x));
    const bereich = $("kartenbereich"), steg = $("schieberSteg"), quer = art === "waagerecht";
    bereich.style.setProperty("--schnitt", anteil * 100 + "%");
    const laenge = quer ? bereich.clientHeight : bereich.clientWidth, halb = (quer ? steg.offsetHeight : steg.offsetWidth) / 2;
    const rand = parseFloat(getComputedStyle(bereich).getPropertyValue("--steg-rand")) || 0;
    const w = $("kartenwerkzeug"), oben = quer && w.offsetParent ? w.offsetTop + w.offsetHeight : 0;
    const mitte = anteil * laenge, min = oben + halb + rand, max = laenge - halb - rand;
    steg.style.setProperty("--versatz", (max > min ? Math.min(Math.max(mitte, min), max) - mitte : 0) + "px");
    const g = $("schieberGriff");
    g.setAttribute("aria-valuenow", String(Math.round(anteil * 100)));
    g.setAttribute("aria-valuetext", `${Math.round(anteil * 100)} Prozent der Karte zeigen ${$("schieberLinks").textContent}, der Rest ${$("schieberRechts").textContent}`);
  }
  // Mitte des sichtbaren Teils: auf schmalen Bildschirmen liegt unten das Blatt über der Karte
  function startAnteil() {
    if (art !== "waagerecht" || !App.istSchmal()) return .5;
    const b = $("kartenbereich").getBoundingClientRect(), e = $("ergebnis").getBoundingClientRect();
    return (Math.min(e.top, b.bottom) - b.top) / 2 / b.height;
  }
  function gleite(ziel) {
    const bereich = $("kartenbereich");
    bereich.classList.add("gleitet");
    $("karteB").addEventListener("transitionend", () => bereich.classList.remove("gleitet"), { once: true });
    setzeSchnitt(ziel);
  }
  function richteSchieberEin() {
    const s = $("schieber"), g = $("schieberGriff");
    const bewege = e => {
      const r = $("kartenbereich").getBoundingClientRect();
      setzeSchnitt(art === "waagerecht" ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width);
    };
    s.addEventListener("pointerdown", e => {
      if (e.button !== 0 || art === "nebeneinander") return;
      e.preventDefault(); g.focus({ preventScroll: true });
      $("kartenbereich").classList.remove("gleitet"); // Ziehen folgt dem Finger ohne Nachlauf
      s.setPointerCapture(e.pointerId); ziehen = true; s.classList.add("zieht"); bewege(e);
    });
    s.addEventListener("pointermove", e => { if (ziehen) bewege(e); });
    const los = () => { ziehen = false; s.classList.remove("zieht"); };
    s.addEventListener("pointerup", los); s.addEventListener("pointercancel", los);
    // Pfeiltasten rücken um editor.ansicht_vergleich_schritt Prozent in Richtung des Pfeils, Bild auf und ab um das Doppelte
    g.addEventListener("keydown", e => {
      const w = App.ansicht.vergleich_schritt / 100, quer = art === "waagerecht";
      const richtung = quer ? { ArrowUp: -1, ArrowDown: 1, PageUp: -2, PageDown: 2 } : { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -2, PageUp: 2 };
      const neu = e.key === "Home" ? 0 : e.key === "End" ? 1 : richtung[e.key] ? anteil + richtung[e.key] * w : undefined;
      if (neu === undefined) return;
      e.preventDefault(); setzeSchnitt(neu);
    });
  }
  // neu: "senkrecht" (links/rechts), "waagerecht" (oben/unten) oder "nebeneinander" legt die zweite Karte an oder
  // wechselt ihre Art; null entfernt sie und gibt den Speicher der Grafik frei
  function vergleich(neu) {
    if (!karte) return null;
    const bereich = $("kartenbereich");
    if (!neu) {
      if (zweite) { entkoppeln(); entkoppeln = null; zweite.remove(); zweite = null; }
      for (const k of Object.keys(datenB)) delete datenB[k];
      delete bereich.dataset.vergleich;
      $("karteB").hidden = true; $("schieber").hidden = true;
      karte.resize(); // die erste Karte hat wieder die ganze Breite
      return null;
    }
    const vorher = zweite ? art : "";
    art = neu;
    bereich.dataset.vergleich = art;
    $("schieberGriff").setAttribute("aria-orientation", art === "waagerecht" ? "vertical" : "horizontal");
    $("karteB").hidden = false; $("schieber").hidden = false;
    // Größe gleich übernehmen: nebeneinander halbiert die Breite beider Karten
    if (zweite) {
      karte.resize(); zweite.resize();
      if (vorher !== art) gleite(startAnteil());
      return zweite;
    }
    karte.resize();
    zweite = new maplibregl.Map({ container: "karteB", style: stilUrl, center: karte.getCenter(), zoom: karte.getZoom(), bearing: karte.getBearing(), pitch: karte.getPitch(),
      minZoom: karte.getMinZoom(), maxZoom: karte.getMaxZoom(), attributionControl: false });
    const m = zweite;
    m.on("style.load", () => anlegen(m, datenB));
    m.on("click", e => { const f = klicks[sicht]; if (f) f(e, m); });
    zeigerIds.forEach(id => zeigerAn(m, id));
    tippAn(m);
    entkoppeln = koppeln(karte, m);
    // der Schieber gleitet einmal vom Rand zur Mitte, sobald die zweite Karte gezeichnet ist
    setzeSchnitt(art === "nebeneinander" ? .5 : 0);
    m.once("load", () => { if (zweite === m) gleite(startAnteil()); });
    return m;
  }

  // Ausschnitt um die gewählten Orte: Bahnhöfe des Filters über /erkunden/karte
  let ortNr = 0;
  async function zeigeOrt() {
    // Orte der Suche und Gebiete (editor.ansicht_suche_dimensionen, editor.ansicht_linien_bei)
    const ort = App.a.filter.filter(f => f.operator === "ist" && (App.ortDimensionen.includes(f.dimension) || App.ansicht.linien_bei.includes(f.dimension)));
    if (!ort.length || !karte) return;
    const nr = ++ortNr;
    try {
      const d = await App.hole("/erkunden/karte", { kennzahl: "halte", toleranz_min: App.a.toleranz, von: App.a.von, bis: App.a.bis, filter: ort }, { grund: "Der Ort wird auf der Karte gesucht …" });
      if (nr !== ortNr || !d.bahnhoefe.length) return;
      const b = d.bahnhoefe.slice(0, App.ansicht.ort_bahnhoefe);
      const lon = b.map(x => x.lon), lat = b.map(x => x.lat);
      passe([[Math.min(...lon), Math.min(...lat)], [Math.max(...lon), Math.max(...lat)]]);
    } catch { /* ohne Ausschnitt bleibt die Karte, wo sie ist */ }
  }
  // Rand für fitBounds: auf schmalen Bildschirmen liegt unten das Blatt über der Karte
  function rand() {
    const r = App.ansicht.karte_rand_px;
    if (!App.istSchmal()) return { top: r, bottom: r, left: r, right: r };
    const blatt = $("ergebnis").getBoundingClientRect().height;
    return { top: r, left: r, right: r, bottom: Math.min(blatt + r, $("kartenbereich").getBoundingClientRect().height * .7) };
  }
  function passe(grenzen, maxZoom = App.ansicht.karte_max_zoom) {
    if (!karte) return;
    karte.fitBounds(grenzen, { padding: rand(), maxZoom, duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 900 });
  }

  async function start() {
    konfig = App.konfig;
    // die Sicht gleich anmelden: der erste Wechsel (etwa ein Link auf die Lage) kommt, während die Bibliothek noch lädt
    sicht = App.a.sicht;
    App.beiSicht(s => { sicht = s; zeigeEbenen(); });
    try {
      if (!window.maplibregl) {
        const css = document.createElement("link"); css.rel = "stylesheet"; css.href = konfig.bibliothek + ".css"; document.head.appendChild(css);
        await new Promise((ok, nein) => { const s = document.createElement("script"); s.src = konfig.bibliothek + ".js"; s.onload = ok; s.onerror = () => nein(new Error("Die Kartenbibliothek ließ sich nicht laden. Internetverbindung prüfen und die Seite neu laden.")); document.head.appendChild(s); });
      }
    } catch (e) { $("kartenhinweis").textContent = e.message; $("kartenhinweis").hidden = false; return; }
    const stil = stilWahl();
    stilName = stil.name; stilUrl = stil.url;
    zeichneGrundkartenWahl();
    karte = new maplibregl.Map({ container: "karte", style: stil.url, bounds: [[5.6, 47.2], [15.2, 55.1]], fitBoundsOptions: { padding: 20 }, minZoom: 4.5, maxZoom: 17,
      attributionControl: { compact: true, customAttribution: "Fahrplan und Echtzeit: DELFI, gtfs.de · Autobahn GmbH · NINA/BBK · Auswertung: " + App.name() +
        (konfig.strecken_odbl ? ' · Strecken: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap-Mitwirkende</a>, <a href="/karte/strecken-odbl.json.gz">Daten unter ODbL</a>' : "") } });
    karte.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
    karte.on("style.load", () => anlegen(karte, daten));
    karte.on("error", e => {
      $("kartenhinweis").textContent = "Kartenfehler: " + ((e.error && e.error.message) || "unbekannt") + ". Netz prüfen oder eine andere Grundkarte wählen (Einstellung auskunft.karte_stile).";
      $("kartenhinweis").hidden = false;
    });
    karte.on("click", e => { const f = klicks[sicht]; if (f) f(e, karte); });
    tippAn(karte);
    bereit = new Promise(ok => karte.once("style.load", ok));
    // Quellen eingeklappt; ein Klick auf das i zeigt sie
    bereit.then(() => { const q = $("karte").querySelector(".maplibregl-ctrl-attrib"); if (q) q.classList.remove("maplibregl-compact-show"); });
    bereit.then(() => { zeigerBereit = true; zeigerIds.forEach(id => zeigerAn(karte, id)); fertig = true; for (const f of warteschlange.splice(0)) f(karte); });
    new ResizeObserver(() => { karte.resize(); if (zweite) { zweite.resize(); setzeSchnitt(anteil); } }).observe($("kartenbereich"));
    richteSchieberEin();
    $("grundkarte").addEventListener("change", e => {
      const s = konfig.stile.find(x => x.name === e.target.value);
      if (!s) return;
      try { localStorage.setItem(speicherSchluessel(), s.name); } catch { /* ohne Speicher */ }
      wechsleStil(s);
    });
    // gleiche Grundkarte in beiden Modi: wechsleStil lädt nichts neu, die Ortsnamen brauchen trotzdem die Farben des Modus
    App.beiModus(() => { wechsleStil(stilWahl()); ortsnamenFarbe(karte); ortsnamenFarbe(zweite); });
    App.beiAuswahl(zeigeOrt);
    zeigeOrt();
  }
  App.modul("karte", { start, lade() {} });

  return {
    get map() { return karte; }, get zweite() { return zweite; }, get sicht() { return sicht; }, get art() { return art; }, wenn, vergleich,
    // nach neuen Beschriftungen des Stegs: Lage und Ansage des Schiebers neu
    ordneSchieber() { if (zweite) setzeSchnitt(anteil); },
    // Ebenen einer Sicht anmelden: anlegen(map, daten) legt Quellen und Ebenen an (nach jedem Stilwechsel erneut)
    ebenen(s, e) { (anmeldungen[s] ||= []).push(e); if (stilBereit()) { e.anlegen(karte, daten); ortsnamenNachOben(karte); zeigeEbenen(); } },
    // Klick auf die Karte der Sicht s: f(Ereignis, Karte), die Karte ist Karte.map oder Karte.zweite
    beiKlick(s, f) { klicks[s] = f; },
    // Daten einer Quelle; seite "b" meint die zweite Karte des Vergleichs
    setzeDaten(name, geo, seite = "a") {
      const [m, d] = seite === "b" ? [zweite, datenB] : [karte, daten];
      d[name] = geo;
      const q = FS.stilBereit(m) && m.getSource(name);
      if (q) q.setData(geo);
    },
    daten: name => daten[name] || leer,
    zeigeEbenen, passe, leer,
    // Hinweis beim Überfahren einer Ebene der Sicht s: text(Eigenschaften) liefert HTML oder nichts
    tipp(s, id, text) { (tipps[s] ||= []).push({ id, text }); },
    // Mauszeiger über klickbaren Ebenen
    zeiger(ids) { zeigerIds.push(...ids); if (zeigerBereit) ids.forEach(id => zeigerAn(karte, id)); if (zweite) ids.forEach(id => zeigerAn(zweite, id)); },
  };
})();
