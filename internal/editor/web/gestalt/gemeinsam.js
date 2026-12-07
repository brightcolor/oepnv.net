// Gemeinsamer Datenteil der Entwürfe unter /entwurf/: Karte, Kennzahlen, Stunden je Gattung, Suche, Zeitregler.
// Jeder Entwurf bringt seine eigene Gestaltung; dieses Skript liefert nur Daten und Verhalten.
"use strict";
const FS = (() => {
  const $ = id => document.getElementById(id);
  const zahl = (x, d = 0) => x == null || Number.isNaN(x) ? "–" : Number(x).toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d });
  const gross = x => x >= 1e6 ? zahl(x / 1e6, 1) + " Mio." : zahl(x);
  const zwei = n => String(n).padStart(2, "0");

  async function json(url, body, { signal, meta } = {}) {
    let r;
    try {
      r = await fetch(url, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal } : { signal });
    } catch (e) {
      if (e.name === "AbortError") throw e;
      throw new Error("Der Server ist gerade nicht erreichbar. Verbindung prüfen und die Seite neu laden.");
    }
    const text = await r.text();
    if (meta) meta({ status: r.status, bytes: new Blob([text]).size });
    let d = null;
    try { d = JSON.parse(text); } catch { /* CSV oder Fehlerseite */ }
    if (!r.ok) {
      const lang = [502, 503, 504].includes(r.status);
      const e = new Error((d && d.fehler) || (lang ? `Der Server rechnet gerade länger als erlaubt, etwa direkt nach einem Neustart (Status ${r.status}).`
        : `Der Dienst antwortet mit Status ${r.status}. Später erneut versuchen.`));
      e.status = r.status; e.nochmal = lang;
      throw e;
    }
    return d ?? text;
  }

  // Tag in Ortszeit (Europe/Berlin) als JJJJ-MM-TT aus einem RFC-3339-Zeitpunkt der Auskunft
  const tagAus = iso => iso.slice(0, 10);

  // Pivot (CSV) Gattung × Stunde: je Gattung 24 Werte {p: Pünktlichkeit %, m: Verspätung min, a: Ausfall %, n: Halte}
  async function stundenJeGattung(tag, filter) {
    const csv = await json("/erkunden/pivot", { von: tag, bis: tag, toleranz_min: Toleranz, filter, dimensionen: ["gattung", "stunde"] });
    const aus = {};
    for (const zeile of String(csv).trim().split("\n").slice(1)) {
      const f = zeile.split(",");
      if (f.length < 10) continue;
      const g = f[0], h = parseInt(f[1], 10);
      (aus[g] ||= Array.from({ length: 24 }, () => null))[h] = { n: +f[2], mit: +f[3], p: +f[7], m: +f[8], a: +f[9] };
    }
    return aus;
  }

  const Toleranz = 5;
  function tagesLage(tag, filter) {
    return json("/erkunden/abfrage", {
      kennzahl: "puenktlichkeit", toleranz_min: Toleranz, von: tag, bis: tag, filter, verlauf: true,
      kacheln: ["puenktlichkeit", "mittel", "ausfall", "halte", "echtzeitanteil"],
      listen: [
        { dimension: "gattung", anzahl: 20, reihenfolge: "meiste" },
        { dimension: "linie", anzahl: 8, reihenfolge: "schlechteste" },
        { dimension: "bahnhof", anzahl: 6, reihenfolge: "schlechteste" },
      ],
    });
  }
  const kachel = (d, k) => (d.kacheln.find(x => x.kennzahl === k) || {}).wert;
  const liste = (d, dim) => (d.listen.find(l => l.dimension === dim) || { eintraege: [] }).eintraege;

  // Karte: MapLibre mit Halten (mittlere Verspätung) und Abschnitten (Verspätung bei Ankunft)
  function ladeSkript(src) {
    return new Promise((ok, fehler) => {
      const s = document.createElement("script");
      s.src = src; s.onload = ok;
      s.onerror = () => fehler(new Error("Die Kartenbibliothek ließ sich nicht laden. Internetverbindung prüfen und neu laden."));
      document.head.appendChild(s);
    });
  }
  const WIEDERHOLEN = 6, WIEDERHOLEN_NACH_MS = 8000; // Lage nach Zeitüberschreitung erneut anfragen
  async function karte(el, { konfig, stil, stufen, randFarbe, onStatus, steuerung = true }) {
    if (!window.maplibregl) { // eine andere Karte der Seite hat die Bibliothek vielleicht schon geladen
      const css = document.createElement("link");
      css.rel = "stylesheet"; css.href = konfig.bibliothek + ".css";
      document.head.appendChild(css);
      await ladeSkript(konfig.bibliothek + ".js");
    }
    const url = (konfig.stile.find(s => s.name === stil) || konfig.stile[0]).url;
    const map = new maplibregl.Map({ container: el, style: url, bounds: [[5.6, 47.2], [15.2, 55.1]], fitBoundsOptions: { padding: 12 }, attributionControl: false });
    map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: "Fahrplan und Echtzeit: DELFI (CC BY 4.0) · Gleise: © OpenStreetMap (ODbL)" }));
    if (steuerung) map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    const farbe = wert => { const e = ["step", ["get", wert], stufen[0][1]]; for (const [g, f] of stufen.slice(1)) e.push(g, f); return e; };
    const leer = { type: "FeatureCollection", features: [] };
    let zeit = null, nr = 0;
    await new Promise(ok => map.on("load", ok));
    el.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show"); // Quellen eingeklappt, ein Klick zeigt sie
    map.addSource("abschnitte", { type: "geojson", data: leer });
    map.addSource("halte", { type: "geojson", data: leer });
    map.addLayer({ id: "abschnitte", type: "line", source: "abschnitte", layout: { "line-cap": "round" },
      paint: { "line-color": farbe("d"), "line-opacity": 0.9,
        "line-width": ["interpolate", ["linear"], ["zoom"], 5, ["min", 5, ["+", 0.7, ["*", 0.06, ["get", "n"]]]], 12, ["min", 9, ["+", 2, ["*", 0.3, ["get", "n"]]]]] } });
    map.addLayer({ id: "halte", type: "circle", source: "halte",
      paint: { "circle-color": farbe("m"), "circle-stroke-color": randFarbe, "circle-stroke-width": 0.8,
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 5, ["min", 6, ["+", 1.4, ["*", 0.02, ["get", "n"]]]], 12, ["min", 12, ["+", 3, ["*", 0.08, ["get", "n"]]]]] } });
    async function lade(versuch = 0) {
      if (!zeit) return;
      const z = map.getZoom(), b = map.getBounds(), meine = ++nr;
      const verkehr = z <= konfig.bahn_bis_zoom ? "zug,sbahn" : konfig.klassen.join(",");
      const q = new URLSearchParams({ zeit: zeit.toISOString(), verkehr, zoom: z.toFixed(1),
        rahmen: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].map(x => x.toFixed(3)).join(",") });
      onStatus && onStatus("lädt");
      try {
        const d = await json("/karte/lage?" + q);
        if (meine !== nr) return;
        map.getSource("halte").setData(d.halte);
        map.getSource("abschnitte").setData(d.abschnitte);
        onStatus && onStatus("bereit", d);
      } catch (e) {
        if (meine !== nr) return;
        if (e.nochmal && versuch < WIEDERHOLEN) {
          onStatus && onStatus("fehler", new Error(e.message + " Neuer Versuch läuft …"));
          setTimeout(() => { if (meine === nr) lade(versuch + 1); }, WIEDERHOLEN_NACH_MS);
          return;
        }
        onStatus && onStatus("fehler", e);
      }
    }
    map.on("moveend", () => lade());
    return { map, setzeZeit(t) { zeit = t; lade(); } };
  }

  // Zeitregler: Viertelstunden eines Tages, Abspielen in konfig-Schritten; ruft onZeit(Date).
  // Vor FRUEH_BIS Uhr hat der laufende Tag kaum Fahrten: dann zeigt der Regler den Vortag ab START_UHR.
  const FRUEH_BIS = 6, START_UHR = 8;
  // tagWahl (Date, optional) legt den Tag fest; sonst gilt die Regel FRUEH_BIS.
  function zeitregler({ konfig, tagWahl, onZeit, onSchritt }) {
    const echt = new Date(konfig.jetzt);
    const heute = new Date(echt.getFullYear(), echt.getMonth(), echt.getDate());
    const tag = tagWahl ? new Date(tagWahl.getFullYear(), tagWahl.getMonth(), tagWahl.getDate()) : new Date(heute.getFullYear(), heute.getMonth(), heute.getDate() - (echt.getHours() < FRUEH_BIS ? 1 : 0));
    const gestern = tag.getTime() < heute.getTime();
    const jetzt = gestern ? new Date(tag.getFullYear(), tag.getMonth(), tag.getDate(), 23, 59) : echt;
    let t = gestern ? new Date(tag.getFullYear(), tag.getMonth(), tag.getDate(), START_UHR) : new Date(Math.floor(echt.getTime() / 900000) * 900000), timer = 0;
    const setze = neu => {
      t = new Date(Math.min(Math.max(neu.getTime(), tag.getTime()), tag.getTime() + 86399000));
      onZeit(t, t > jetzt);
    };
    return {
      tag, jetzt, gestern, tagText: `${tag.getFullYear()}-${zwei(tag.getMonth() + 1)}-${zwei(tag.getDate())}`, get zeit() { return t; }, setze,
      stunde(h, m = 0) { setze(new Date(tag.getFullYear(), tag.getMonth(), tag.getDate(), h, m)); },
      spielt: () => timer !== 0,
      abspielen() {
        if (timer) { clearInterval(timer); timer = 0; onSchritt && onSchritt(false); return; }
        if (t.getTime() >= tag.getTime() + 86400000 - konfig.abspielen_schritt_min * 60000) setze(tag);
        onSchritt && onSchritt(true);
        timer = setInterval(() => {
          const n = new Date(t.getTime() + konfig.abspielen_schritt_min * 60000);
          if (n.getDate() !== tag.getDate()) { clearInterval(timer); timer = 0; onSchritt && onSchritt(false); return; }
          setze(n);
        }, konfig.abspielen_takt_ms);
      },
    };
  }

  // Suche: Linien über Name, Halt und Ort (/editor/werte); onWahl(wert) setzt den Filter
  function suche(feld, liste, tag, onWahl, dimension = "linie") {
    let zeitgeber = 0, nr = 0;
    const zu = () => { liste.hidden = true; feld.setAttribute("aria-expanded", "false"); };
    feld.addEventListener("input", () => {
      clearTimeout(zeitgeber);
      const s = feld.value.trim();
      if (s.length < 2) { zu(); return; }
      zeitgeber = setTimeout(async () => {
        const meine = ++nr;
        try {
          const d = await json("/editor/werte", { dimension, suche: s, frage: { von: typeof tag === "function" ? tag() : tag, bis: typeof tag === "function" ? tag() : tag } });
          if (meine !== nr) return;
          liste.innerHTML = d.werte.slice(0, 8).map(w => `<li role="option" tabindex="-1" data-w="${esc(w.wert)}"><b>${esc(w.wert)}</b><span>${esc(w.treffer ? "hält in " + w.treffer : w.zusatz || "")}</span></li>`).join("")
            || `<li class="leer">Nichts zu „${esc(s)}“ gefunden. Anders schreiben oder weniger Buchstaben eingeben.</li>`;
          liste.hidden = false; feld.setAttribute("aria-expanded", "true");
        } catch (e) { liste.innerHTML = `<li class="leer">${esc(e.message)}</li>`; liste.hidden = false; }
      }, 220);
    });
    liste.addEventListener("click", e => { const li = e.target.closest("li[data-w]"); if (li) { feld.value = li.dataset.w; zu(); onWahl(li.dataset.w); } });
    feld.addEventListener("keydown", e => { if (e.key === "Escape") { feld.value = ""; zu(); onWahl(null); } });
    document.addEventListener("click", e => { if (!liste.contains(e.target) && e.target !== feld) zu(); });
  }
  // HTML-Escapen für Text und Attributwerte (auch in einfachen Anführungszeichen)
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // Gattungen in fester Lesereihenfolge, nur die vorhandenen
  const GATTUNGEN = ["ICE", "IC", "EC", "RE", "RB", "S-Bahn", "U-Bahn", "Straßenbahn", "Bus"];
  const gattungen = stunden => GATTUNGEN.filter(g => stunden[g]);

  // Stil der Karte geladen; isStyleLoaded() wartet zusätzlich auf alle Kacheln und bleibt beim Laden der Grundkarte lange falsch
  const stilBereit = k => !!(k && k.style && k.style._loaded);
  // „12 Räder und 30 Roller“ aus den Arten einer Antwort der Leihfahrzeuge; leer, wenn nichts frei stand
  const leihText = arten => (arten || []).filter(a => a.anzahl).map(a => `${zahl(a.anzahl)} ${a.anzahl === 1 ? a.art : a.mehrzahl}`).join(" und ");
  return { stilBereit, leihText, $, zahl, gross, zwei, json, tagAus, stundenJeGattung, tagesLage, kachel, liste, karte, zeitregler, suche, esc, gattungen, Toleranz };
})();
