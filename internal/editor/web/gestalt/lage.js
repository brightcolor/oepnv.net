// Sicht „Lage“: Halte und Abschnitte zu einem Zeitpunkt, zum Abspielen über den Tag, dazu Wetter (DWD), Autobahn-
// Baustellen und aktuelle NINA-Warnungen. Rechts stehen die Zahlen des Tages; ein Klick auf die Karte öffnet das Detail.
// „Vergleichen“ (Knopf oben in der Karte) zeigt einen zweiten Tag zur selben Uhrzeit: mit Schieber links/rechts oder
// oben/unten, auf zwei Karten nebeneinander oder als eine Karte nur mit den Halten, die sich um eine Schwelle unterscheiden.
"use strict";
(() => {
  const { $, esc, zwei } = FS;
  const zahl = v => Number(v).toLocaleString("de-DE", { maximumFractionDigits: 1 });
  const uhr = s => new Date(s).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  const datum = s => new Date(s).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
  const lokal = d => `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}T${zwei(d.getHours())}:${zwei(d.getMinutes())}`;
  const tagVon = d => `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`;
  const WOCHENTAGE = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
  const tagKurz = d => `${WOCHENTAGE[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}.`;
  const tagLang = t => new Date(t + "T12:00:00").toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" });
  const leer = { type: "FeatureCollection", features: [] };
  const dienstName = { closure: "Sperrung", roadworks: "Baustelle", warning: "Verkehrswarnung" };
  const schwereName = { Extreme: "extrem", Severe: "schwer", Moderate: "mittel", Minor: "gering", Unknown: "unbekannt" };
  const quelleName = { mowas: "Bevölkerungsschutz (MoWaS)", dwd: "Deutscher Wetterdienst", lhp: "Hochwasserzentralen", police: "Polizei", katwarn: "KATWARN", biwapp: "BIWAPP" };
  const schwereFarbe = ["match", ["get", "schwere"], "Extreme", "#8e0000", "Severe", "#c0392b", "Moderate", "#e08a00", "Minor", "#c9b20f", "#7f8c8d"];
  const baustelleFarbe = ["case", ["==", ["get", "gesperrt"], true], "#6a1b9a", ["match", ["get", "dienst"], "closure", "#6a1b9a", "roadworks", "#d35400", "warning", "#b7950b", "#7f8c8d"]];
  const klassenName = { zug: "Zug", sbahn: "S-Bahn", stadtbahn: "U-Bahn, Tram", bus: "Bus", faehre: "Fähre", sonst: "Sonstiges" };
  const ANLAGE_FARBE = "#3d7ab8"; // Kartenfarbe karte-anlage (DESIGN.md)
  const LEIH_FARBE = "#2a9d8f";   // Kartenfarbe karte-leih (DESIGN.md)
  const z = { zeit: new Date(), wissen: "ist", verkehr: new Set(["zug", "sbahn", "stadtbahn", "bus"]), spiel: 0, tag: "", tagNr: 0 };
  // Vergleich: der zweite Tag liegt tage Tage vor dem gewählten (negativ: danach), zur selben Uhrzeit. art ist
  // senkrecht, waagerecht, nebeneinander oder unterschiede; u die Schwelle der Unterschiede
  const ARTEN = ["senkrecht", "waagerecht", "nebeneinander", "unterschiede"];
  const vergleich = { an: false, tage: 0, art: "senkrecht", u: {} };
  // eine Seite je Tag: a ist der gewählte Tag auf der Karte der Anwendung, b der zweite Tag (zweite Karte oder nur Daten)
  const neueSeite = name => ({ name, zeit: new Date(), anfrage: 0, anfrageB: 0, geladen: null, geladenB: null, anlagen: "", leih: "", leihNr: 0, wetter: "", halte: null,
    teile: new Map(), status: "", hinweis: "", fehler: false, zusatz: {} });
  const seiten = { a: neueSeite("a"), b: neueSeite("b") };
  const veraltet = s => s !== seiten[s.name]; // die Seite b wurde inzwischen ab- oder neu angelegt
  const mitVergleich = () => vergleich.an && aktiv();
  const nurUnterschiede = () => mitVergleich() && vergleich.art === "unterschiede";
  const aktiveSeiten = () => mitVergleich() ? [seiten.a, seiten.b] : [seiten.a];
  // Wörter für die beiden Seiten je Art: Status rechts und Spaltenkopf der Gegenüberstellung
  const SEITEN = { senkrecht: ["Links", "Rechts", "links", "rechts"], nebeneinander: ["Links", "Rechts", "links", "rechts"], waagerecht: ["Oben", "Unten", "oben", "unten"],
    unterschiede: ["Zweiter Tag", "Gewählter Tag", "zweiter Tag", "gewählt"] };
  const seitenWort = (s, klein) => SEITEN[vergleich.art][(s.name === "b" ? 0 : 1) + (klein ? 2 : 0)];
  const seiteVon = m => m && m === Karte.zweite ? seiten.b : seiten.a;
  const karteVon = s => s.name === "b" ? Karte.zweite : Karte.map;
  const setze = (s, name, geo) => { if (!veraltet(s)) Karte.setzeDaten(name, geo, s.name); };
  const zeitB = d => new Date(d.getFullYear(), d.getMonth(), d.getDate() - vergleich.tage, d.getHours(), d.getMinutes());
  let konfig = null, uhrAbstand = 0, warnTakt = 0;
  const warnungen = { geo: null, anzahl: 0, geholt: "", hinweise: [], fehler: "" };
  const aktiv = () => Karte.sicht === "lage";
  const jetztServer = () => Date.now() + uhrAbstand;

  // Zeilen über den Zahlen: je Seite die Lage und die Zusatzebenen, im Vergleich je Tag eine Zeile, links zuerst;
  // Hinweise, die für beide Seiten gelten, stehen einmal darunter
  function zeigeStatus() {
    const beide = mitVergleich(), liste = beide ? [seiten.b, seiten.a] : [seiten.a];
    const zeile = (text, fehler) => text ? `<p${fehler ? ' class="fehler"' : ""}>${text}</p>` : "";
    $("lageStatus").innerHTML = liste.map(s => {
      const zs = Object.values(s.zusatz).filter(x => x && x.t);
      const zusatz = esc(zs.map(x => x.t).join(" · ")), zusatzFehler = zs.some(x => x.f);
      if (!beide) return zeile(esc([s.status, s.hinweis].filter(Boolean).join(" · ")), s.fehler) + zeile(zusatz, zusatzFehler);
      return zeile(`<b>${esc(seitenWort(s))}, ${esc(tagKurz(s.zeit))}:</b> ${esc([s.status, ...zs.map(x => x.t)].filter(Boolean).join(" · "))}`, s.fehler || zusatzFehler);
    }).join("") + (beide ? zeile(esc([...new Set(liste.map(s => s.hinweis).filter(Boolean))].join(" · "))) : "") + zeile(esc(warnungenText()), !!warnungen.fehler);
  }
  // NINA kennt nur den aktuellen Stand: eine Karte zeigt die Warnungen nur, wenn ihr Zeitpunkt nah an jetzt liegt
  // (editor.ansicht_warnungen_aktuell); für frühere Zeitpunkte gilt die Ebene Wetter (DWD)
  const aktuell = s => Math.abs(s.zeit.getTime() - jetztServer()) <= App.ansicht.warnungen_aktuell_ms;
  function warnungenText() {
    if (!$("ebeneWarnungen").checked) return "";
    if (warnungen.fehler) return "NINA: " + warnungen.fehler;
    if (!warnungen.geholt) return "";
    const fern = aktiveSeiten().some(s => !aktuell(s));
    return `NINA: ${zahl(warnungen.anzahl)} aktuelle Warnungen, Stand ${uhr(warnungen.geholt)}` +
      (fern ? ` · ${aktiveSeiten().every(s => !aktuell(s)) ? "nicht" : "nur auf der aktuellen Seite"} auf der Karte, das Wetter zum gewählten Zeitpunkt zeigt die Ebene Wetter (DWD)` : "") +
      (warnungen.hinweise.length ? " · " + warnungen.hinweise.join(" ") : "");
  }
  function zeigeWarnungen() {
    for (const s of aktiveSeiten()) setze(s, "warnungen", warnungen.geo && aktuell(s) ? warnungen.geo : leer);
  }

  // ---------- Ebenen ----------
  const alsStrecken = () => { const w = $("darstellung").value; return w === "strecken" || (w === "auto" && Karte.map.getZoom() <= konfig.strecken_bis_zoom); };
  const NUR_LAGE = ["halte", "abschnitte", "abschnitte-durch", "durchfahrt", "hervor", "strecken"]; // in „Unterschiede“ ersetzt
  function sichtbar(id) {
    if (id === "unterschiede") return nurUnterschiede();
    if (nurUnterschiede() && NUR_LAGE.includes(id)) return false;
    if (["warnungen", "warnungen-rand"].includes(id)) return $("ebeneWarnungen").checked;
    if (id === "wetter") return $("ebeneWetter").checked;
    if (["baustellen", "baustellen-linie"].includes(id)) return $("ebeneBaustellen").checked;
    if (id === "halte") return $("ebeneHalte").checked;
    if (id === "anlagen") return $("ebeneAnlagen").checked;
    if (id === "leih") return $("ebeneLeih").checked;
    if (id === "strecken") return $("ebeneAbschnitte").checked && alsStrecken();
    return $("ebeneAbschnitte").checked && !alsStrecken(); // abschnitte, abschnitte-durch, durchfahrt, hervor
  }
  Karte.ebenen("lage", {
    ids: ["warnungen", "warnungen-rand", "wetter", "baustellen-linie", "baustellen", "strecken", "hervor", "abschnitte", "abschnitte-durch", "durchfahrt", "leih", "halte", "anlagen", "unterschiede"],
    sichtbar,
    anlegen(karte, d) {
      if (karte.getSource("halte")) return;
      for (const name of ["warnungen", "wetter", "baustellen", "abschnitte", "strecken", "durchfahrt", "leih", "halte", "anlagen", "unterschiede"]) karte.addSource(name, { type: "geojson", data: d[name] || leer });
      karte.addLayer({ id: "warnungen", type: "fill", source: "warnungen", paint: { "fill-color": schwereFarbe, "fill-opacity": 0.16 } });
      karte.addLayer({ id: "warnungen-rand", type: "line", source: "warnungen", paint: { "line-color": schwereFarbe, "line-width": 1.2, "line-opacity": 0.8 } });
      // Wetter (DWD) zum Zeitpunkt: weiche Fläche um die Bahnhöfe einer Gemeinde mit Warnung, etwa so groß wie eine Gemeinde
      karte.addLayer({ id: "wetter", type: "circle", source: "wetter",
        paint: { "circle-color": schwereFarbe, "circle-opacity": 0.3, "circle-blur": 0.45, "circle-radius": ["interpolate", ["exponential", 1.75], ["zoom"], 5, 4, 13, 330] } });
      karte.addLayer({ id: "baustellen-linie", type: "line", source: "baustellen", filter: ["==", ["geometry-type"], "LineString"], layout: { "line-cap": "round" },
        paint: { "line-color": baustelleFarbe, "line-width": ["interpolate", ["linear"], ["zoom"], 6, 2, 12, 6], "line-opacity": 0.9 } });
      karte.addLayer({ id: "baustellen", type: "circle", source: "baustellen", filter: ["==", ["geometry-type"], "Point"],
        paint: { "circle-color": baustelleFarbe, "circle-radius": ["interpolate", ["linear"], ["zoom"], 5, 2, 12, 6], "circle-stroke-color": "#ffffff", "circle-stroke-width": 1, "circle-opacity": 0.9 } });
      const zuwachsFarbe = ["step", ["get", "z"], "#2e8b57", 0.25, "#c9b20f", 1, "#e08a00", 2, "#c0392b"];
      const breite = ["interpolate", ["linear"], ["zoom"], 5, ["min", 6, ["+", 0.6, ["*", 0.08, ["get", "n"]]]], 12, ["min", 10, ["+", 2, ["*", 0.4, ["get", "n"]]]]];
      karte.addLayer({ id: "strecken", type: "line", source: "strecken", layout: { "line-cap": "round" }, paint: { "line-color": zuwachsFarbe, "line-width": breite, "line-opacity": 0.85 } });
      karte.addLayer({ id: "hervor", type: "line", source: "abschnitte", filter: ["==", ["get", "v"], ""], layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#ffffff", "line-width": ["interpolate", ["linear"], ["zoom"], 5, 7, 12, 14], "line-opacity": 0.9,
          "line-offset": ["interpolate", ["linear"], ["zoom"], 5, ["case", [">", ["get", "u"], 0], 3, 0], 12, ["case", [">", ["get", "u"], 0], 8, 0]] } });
      karte.addLayer({ id: "abschnitte", type: "line", source: "abschnitte", filter: ["==", ["get", "u"], 0], layout: { "line-cap": "round" }, paint: { "line-color": zuwachsFarbe, "line-width": breite, "line-opacity": 0.85 } });
      // ohne Halt durchfahren: gestrichelt und seitlich versetzt, damit die Verbindung neben den haltenden Zügen sichtbar bleibt
      karte.addLayer({ id: "abschnitte-durch", type: "line", source: "abschnitte", filter: [">", ["get", "u"], 0], layout: { "line-join": "round" },
        paint: { "line-color": zuwachsFarbe, "line-width": breite, "line-opacity": 0.9, "line-dasharray": [2, 1.2], "line-offset": ["interpolate", ["linear"], ["zoom"], 5, 3, 12, 8] } });
      karte.addLayer({ id: "durchfahrt", type: "circle", source: "durchfahrt", minzoom: 7,
        paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 7, 2.5, 13, 5], "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": "#9aa5b1", "circle-stroke-width": 1.5 } });
      // Leihräder und Roller: ein Kreis je Feld des Rasters, Fläche nach Zahl der freien Fahrzeuge, unter den Halten
      karte.addLayer({ id: "leih", type: "circle", source: "leih",
        paint: { "circle-color": LEIH_FARBE, "circle-opacity": 0.55, "circle-stroke-color": LEIH_FARBE, "circle-stroke-width": 1,
          "circle-radius": ["interpolate", ["linear"], ["sqrt", ["get", "g"]], 1, 3, 10, 14] } });
      karte.addLayer({ id: "halte", type: "circle", source: "halte",
        paint: { "circle-color": ["case", ["==", ["get", "e"], 0], "#9aa5b1", ["step", ["get", "m"], "#2e8b57", 1, "#c9b20f", 3, "#e08a00", 6, "#c0392b"]],
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 5, ["min", 7, ["+", 1.5, ["*", 0.35, ["sqrt", ["get", "n"]]]]], 13, ["min", 14, ["+", 4, ["*", 0.8, ["sqrt", ["get", "n"]]]]]],
          "circle-stroke-color": ["case", [">", ["get", "a"], 0], "#c0392b", "#ffffff"], "circle-stroke-width": ["case", [">", ["get", "a"], 0], 2.5, 0.8] } });
      // Aufzüge und Rolltreppen außer Betrieb: Punkte in eigener Farbe, über den Halten
      karte.addLayer({ id: "anlagen", type: "circle", source: "anlagen", minzoom: 6,
        paint: { "circle-color": ANLAGE_FARBE, "circle-radius": ["interpolate", ["linear"], ["zoom"], 6, 2.5, 13, 6.5], "circle-stroke-color": "#ffffff", "circle-stroke-width": 1.2, "circle-pitch-alignment": "map" } });
      // Unterschiede zwischen den Tagen: rot schlechter, grün besser am gewählten Tag; Größe nach Vielfachem der Schwelle
      karte.addLayer({ id: "unterschiede", type: "circle", source: "unterschiede",
        paint: { "circle-color": ["case", ["==", ["get", "f"], 1], "#c0392b", "#2e8b57"], "circle-opacity": 0.9, "circle-stroke-color": "#ffffff", "circle-stroke-width": 1,
          "circle-radius": ["interpolate", ["linear"], ["min", 6, ["get", "g"]], 1, 4, 6, 13] } });
    },
  });
  Karte.zeiger(["unterschiede", "wetter", "anlagen", "leih", "halte", "abschnitte", "abschnitte-durch", "strecken", "durchfahrt", "baustellen", "baustellen-linie", "warnungen"]);

  // ---------- Daten der Karte ----------
  // beide Karten zeigen denselben Ausschnitt; Zoom und Rahmen kommen deshalb immer von der Karte der Anwendung
  function verkehrJetzt() {
    const k = [...z.verkehr];
    return Karte.map.getZoom() <= konfig.bahn_bis_zoom ? k.filter(x => x === "zug" || x === "sbahn") : k;
  }
  // Ausschnitt mit Rand: solange der sichtbare Ausschnitt darin liegt, fragt die Karte beim Verschieben nicht neu
  function rahmenMitRand() {
    const b = Karte.map.getBounds(), r = konfig.rand || 0;
    const bx = (b.getEast() - b.getWest()) * r, by = (b.getNorth() - b.getSouth()) * r;
    return [b.getWest() - bx, b.getSouth() - by, b.getEast() + bx, b.getNorth() + by];
  }
  function enthalten(aussen) {
    if (!aussen) return true;
    const b = Karte.map.getBounds();
    return b.getWest() >= aussen[0] && b.getSouth() >= aussen[1] && b.getEast() <= aussen[2] && b.getNorth() <= aussen[3];
  }
  const rahmenText = r => r.map(v => v.toFixed(4)).join(",");
  const zeitMinute = s => new Date(Math.floor(s.zeit.getTime() / 60000) * 60000).toISOString();

  async function ladeBaustellen(s) {
    if (!$("ebeneBaustellen").checked || !aktiv()) return;
    const linien = Karte.map.getZoom() >= konfig.baustellen_linien_ab_zoom ? "1" : "0";
    const schluessel = `${zeitMinute(s)}|${linien}`;
    if (s.geladenB && s.geladenB.schluessel === schluessel && enthalten(s.geladenB.rahmen)) return;
    const nr = ++s.anfrageB, rahmen = rahmenMitRand();
    try {
      const d = await App.hole("/karte/baustellen?" + new URLSearchParams({ zeit: zeitMinute(s), linien, rahmen: rahmenText(rahmen) }), undefined, { grund: "Die Autobahn-Ereignisse werden gelesen …" });
      if (nr !== s.anfrageB || veraltet(s)) return;
      s.geladenB = { schluessel, rahmen };
      setze(s, "baustellen", d.baustellen);
      s.zusatz.baustellen = { t: d.hinweis || `Autobahn: ${zahl(d.anzahl)} Baustellen, Sperrungen und Warnungen im Ausschnitt${d.gesamt > d.anzahl ? ` (von ${zahl(d.gesamt)})` : ""}` };
    } catch (e) {
      if (nr !== s.anfrageB || veraltet(s)) return;
      s.zusatz.baustellen = { t: "Autobahn: " + e.message, f: true };
    }
    zeigeStatus();
  }
  async function ladeWarnungen() {
    if (!$("ebeneWarnungen").checked || !aktiv()) return;
    try {
      const d = await App.hole("/karte/warnungen", undefined, { grund: "Die Warnungen werden bei NINA abgefragt …" });
      Object.assign(warnungen, { geo: d.warnungen, anzahl: d.anzahl, geholt: d.geholt, hinweise: d.hinweise || [], fehler: "" });
    } catch (e) { warnungen.fehler = e.message; }
    zeigeWarnungen();
    zeigeStatus();
  }
  // Wetter zum Zeitpunkt der Seite: Gemeinden mit DWD-Warnung an ihren Bahnhöfen (/muster/wetter/lage)
  const ereignisText = e => String(e || "").toLowerCase().replace(/(^|\s)(\p{L})/gu, (_, a, b) => a + b.toUpperCase()).replace(/ (Mit|Und|Oder|Von) /g, w => w.toLowerCase());
  async function ladeWetter(s) {
    if (!$("ebeneWetter").checked || !aktiv()) return;
    const schluessel = zeitMinute(s);
    if (schluessel === s.wetter) return;
    s.wetter = schluessel;
    try {
      const d = await App.hole("/muster/wetter/lage", { zeit: schluessel }, { grund: "Das Wetter wird gelesen …" });
      if (schluessel !== s.wetter || veraltet(s)) return;
      setze(s, "wetter", { type: "FeatureCollection", features: d.orte.map(o => ({ type: "Feature", geometry: { type: "Point", coordinates: [o.lon, o.lat] },
        properties: { gemeinde: o.gemeinde, schwere: o.schwere, ereignis: o.ereignis, halte: o.halte, zeit: schluessel } })) });
      s.zusatz.wetter = { t: d.orte.length ? `Wetter: Warnungen des DWD in ${zahl(d.orte.length)} ${d.orte.length === 1 ? "Gemeinde" : "Gemeinden"} mit Bahnhof` : "Wetter: keine Warnung des DWD an Bahnhöfen" };
    } catch (e) {
      if (schluessel !== s.wetter || veraltet(s)) return;
      s.wetter = "";
      s.zusatz.wetter = { t: "Wetter: " + e.message, f: true };
    }
    zeigeStatus();
  }

  // Fehlertext für die Statuszeile: Meldungen des Servers sind schon verständlich; ein Fehler im Skript selbst wird
  // als Programmfehler benannt, mit dem nächsten Schritt
  const verstaendlich = e => e instanceof TypeError || e instanceof ReferenceError
    ? "Die Seite konnte die Antwort nicht lesen (Programmfehler). Seite neu laden; tritt es wieder auf, bitte melden."
    : e.message;
  async function ladeAnlagen(s) {
    if (!$("ebeneAnlagen").checked || !aktiv()) return;
    const schluessel = zeitMinute(s);
    if (schluessel === s.anlagen) return;
    s.anlagen = schluessel;
    try {
      const d = await App.hole("/muster/anlagen/lage", { zeit: schluessel }, { grund: "Aufzüge und Rolltreppen werden gelesen …" });
      if (schluessel !== s.anlagen || veraltet(s)) return;
      setze(s, "anlagen", { type: "FeatureCollection", features: d.anlagen.map(a => ({ type: "Feature", geometry: { type: "Point", coordinates: [a.lon, a.lat] },
        properties: { typ: a.typ, beschreibung: a.beschreibung, bahnhof: a.bahnhof, seit: a.seit, seit_beginn: a.seit_beginn, grund: a.erlaeuterung } })) });
      s.zusatz.anlagen = { t: `Aufzüge und Rolltreppen der DB: ${zahl(d.anlagen.length)} außer Betrieb in ganz Deutschland` };
    } catch (e) {
      if (schluessel !== s.anlagen || veraltet(s)) return;
      s.anlagen = "";
      s.zusatz.anlagen = { t: "Aufzüge und Rolltreppen ließen sich nicht laden: " + verstaendlich(e), f: true };
    }
    zeigeStatus();
  }

  // Leihräder und Roller im Ausschnitt, ab editor.leih_ab_zoom
  async function ladeLeih(s) {
    const karte = Karte.map;
    if (!$("ebeneLeih").checked || !aktiv()) return;
    const ab = App.ansicht.leih_ab_zoom;
    if (karte.getZoom() < ab) {
      s.leih = "";
      setze(s, "leih", leer);
      s.zusatz.leih = { t: `Leihräder und Roller ab Zoomstufe ${ab}` };
      zeigeStatus();
      return;
    }
    const b = karte.getBounds();
    const rahmen = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].map(v => +v.toFixed(3));
    const schluessel = zeitMinute(s) + "|" + rahmen.join(",");
    if (schluessel === s.leih) return;
    s.leih = schluessel;
    const meine = ++s.leihNr;
    try {
      const d = await App.hole("/muster/leihfahrzeuge/karte", { zeit: zeitMinute(s), rahmen }, { grund: "Leihräder und Roller werden gezählt …" });
      if (meine !== s.leihNr || veraltet(s)) return;
      // ohne Fahrzeuge im Ausschnitt fehlt zellen in der Antwort (12.10.2026: Fehler „reading 'map'“ um Wismar)
      setze(s, "leih", { type: "FeatureCollection", features: (d.zellen || []).map(c => ({ type: "Feature", geometry: { type: "Point", coordinates: [c.lon, c.lat] },
        properties: { g: c.gesamt, text: FS.leihText(c.arten), zeit: d.zeit } })) });
      s.zusatz.leih = { t: `Leihräder und Roller: ${FS.leihText(d.arten) || "keine"} frei im Ausschnitt` };
    } catch (e) {
      if (meine !== s.leihNr || veraltet(s)) return;
      s.leih = "";
      s.zusatz.leih = { t: "Leihräder und Roller ließen sich nicht laden: " + verstaendlich(e), f: true };
    }
    zeigeStatus();
  }

  async function aktualisiereSeite(s) {
    const karte = Karte.map;
    ladeBaustellen(s);
    ladeAnlagen(s);
    ladeLeih(s);
    ladeWetter(s);
    const verkehr = verkehrJetzt();
    const uebersicht = karte.getZoom() <= konfig.bahn_bis_zoom; // nur Züge und S-Bahnen: ganz Deutschland auf einmal
    const abZoom = konfig.gleise_ab_zoom || [];
    let stufe = abZoom.findIndex(g => karte.getZoom() >= g);
    if (stufe < 0) stufe = abZoom.length;
    const schluessel = `${zeitMinute(s)}|${z.wissen}|${verkehr.join(",")}|${uebersicht}|${stufe}`;
    if (verkehr.length && s.geladen && s.geladen.schluessel === schluessel && enthalten(s.geladen.rahmen)) return;
    const nr = ++s.anfrage;
    if (!verkehr.length) {
      s.geladen = null;
      setze(s, "halte", leer); setze(s, "abschnitte", leer); ableiten(s, leer); s.halte = leer; zeigeUnterschiede();
      s.status = z.verkehr.size ? "In dieser Zoomstufe zeigt die Karte nur Züge und S-Bahnen. Hineinzoomen oder Zug wählen." : "Kein Verkehrsmittel gewählt. Links unter „Verkehrsmittel“ eines anhaken.";
      s.fehler = false; s.hinweis = "";
      zeigeStatus();
      return;
    }
    const rahmen = uebersicht ? null : rahmenMitRand();
    const q = new URLSearchParams({ zeit: zeitMinute(s), wissen: z.wissen, verkehr: verkehr.join(","), zoom: karte.getZoom().toFixed(1) });
    if (rahmen) q.set("rahmen", rahmenText(rahmen));
    s.status = "Die Lage wird berechnet …"; s.fehler = false;
    zeigeStatus();
    try {
      const d = await App.hole("/karte/lage?" + q, undefined, { grund: "Die Lage der Fahrten wird berechnet. Beim ersten Aufruf eines Tages lädt der Dienst zuerst dessen Echtzeit." });
      if (nr !== s.anfrage || veraltet(s)) return;
      s.geladen = { schluessel, rahmen };
      setze(s, "halte", d.halte); setze(s, "abschnitte", d.abschnitte); ableiten(s, d.abschnitte);
      s.halte = d.halte; zeigeUnterschiede();
      const gekappt = d.halte_gesamt > d.grenze || d.abschnitte_gesamt > d.grenze ? ` (gezeigt: die ${zahl(d.grenze)} mit den meisten Fahrten)` : "";
      s.hinweis = uebersicht && z.verkehr.size > verkehr.length ? "Übersicht nur mit Zügen und S-Bahnen, für Bus und Tram hineinzoomen" : "";
      s.status = `${zahl(d.halte_gesamt)} Halte, ${zahl(d.abschnitte_gesamt)} Abschnitte · ±${konfig.fenster_min / 2} min um ${uhr(d.zeit)}${gekappt}`;
    } catch (e) {
      if (nr !== s.anfrage || veraltet(s)) return;
      s.status = e.message; s.fehler = true; s.hinweis = "";
    }
    zeigeStatus();
  }
  function aktualisiere() {
    if (!aktiv() || !Karte.map) return;
    for (const s of aktiveSeiten()) aktualisiereSeite(s);
  }

  // Strecken und Durchfahrtspunkte aus den Abschnitten: jedes Stück zwischen zwei Bahnhöfen einmal, Zuwachs nach Fahrten gewichtet
  function ableiten(s, fc) {
    s.teile.clear();
    const punkte = new Map();
    for (const f of fc.features) {
      const c = f.geometry.coordinates, pr = f.properties;
      for (let i = 1; i < c.length; i++) {
        const a = c[i - 1].join(","), b = c[i].join(","), k = a < b ? a + "|" + b : b + "|" + a;
        let t = s.teile.get(k);
        if (!t) { t = { c: [c[i - 1], c[i]], n: 0, zn: 0, dn: 0, k: 0, liste: [] }; s.teile.set(k, t); }
        t.n += pr.n; t.zn += pr.z * pr.n; t.dn += pr.d * pr.n; t.k |= pr.k; t.liste.push(pr);
      }
      const ids = (pr.p || "").split(",").filter(Boolean);
      for (let i = 1; i < c.length - 1; i++) if (ids[i - 1]) punkte.set(ids[i - 1], { type: "Feature", geometry: { type: "Point", coordinates: c[i] }, properties: { i: ids[i - 1] } });
    }
    const strecken = [];
    for (const [k, t] of s.teile) strecken.push({ type: "Feature", geometry: { type: "LineString", coordinates: t.c },
      properties: { s: k, n: t.n, z: Math.round(t.zn / t.n * 10) / 10, d: Math.round(t.dn / t.n * 10) / 10, k: t.k } });
    setze(s, "strecken", { type: "FeatureCollection", features: strecken });
    setze(s, "durchfahrt", { type: "FeatureCollection", features: [...punkte.values()] });
  }

  // ---------- Zeitpunkt ----------
  const TAG_MS = 86400000;
  const tagesBeginn = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const ersterTag = () => tagesBeginn(new Date(konfig.aufzeichnung_ab));
  function reglerZeit() {
    const tag = new Date(ersterTag().getTime() + Number($("reglerTag").value) * TAG_MS + 12 * 3600000); // Mittag: sicher über Zeitumstellungen
    const min = Number($("reglerUhr").value);
    return new Date(tag.getFullYear(), tag.getMonth(), tag.getDate(), Math.floor(min / 60), min % 60);
  }
  function reglerAnzeige(d) {
    $("anzeigeTag").textContent = d.toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" });
    $("anzeigeUhr").textContent = `${zwei(d.getHours())}:${zwei(d.getMinutes())}`;
  }
  function reglerSetzen(d) {
    const tage = Math.round((tagesBeginn(new Date(jetztServer())) - ersterTag()) / TAG_MS);
    $("reglerTag").max = Math.max(0, tage);
    $("reglerTag").value = Math.min(Math.max(0, Math.round((tagesBeginn(d) - ersterTag()) / TAG_MS)), Math.max(0, tage));
    $("reglerUhr").value = d.getHours() * 60 + Math.floor(d.getMinutes() / 5) * 5;
    reglerAnzeige(d);
  }
  function setzeZeit(d, merken = true) {
    const ab = new Date(konfig.aufzeichnung_ab);
    const hinweis = `Echtzeit aufgezeichnet ab ${ab.toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" })}, ${uhr(ab)} Uhr.`;
    if (d < ab) {
      d = new Date(Math.ceil(ab.getTime() / 300000) * 300000);
      $("reglerHinweis").textContent = hinweis + " Früher gibt es keine Echtzeit, die Karte zeigt deshalb den Beginn.";
    } else $("reglerHinweis").textContent = hinweis;
    reglerSetzen(d);
    z.zeit = d; seiten.a.zeit = d; seiten.b.zeit = zeitB(d);
    $("zeit").value = lokal(d);
    $("prognose").hidden = Math.max(d.getTime(), mitVergleich() ? seiten.b.zeit.getTime() : 0) <= jetztServer();
    if (merken) App.merke({ zeit: lokal(d) });
    zeigeVergleich();
    zeigeWarnungen();
    aktualisiere();
    ladeTag();
  }
  function halteAn(hinweis) {
    if (!z.spiel) return;
    clearInterval(z.spiel); z.spiel = 0;
    $("abspielen").classList.remove("laeuft"); $("abspielen").lastElementChild.textContent = "Abspielen";
    if (hinweis) $("reglerHinweis").textContent += " " + hinweis;
  }
  // spätester Zeitpunkt beider Karten: Abspielen hält an, sobald einer davon die aktuelle Zeit erreicht
  const spaetester = t => Math.max(t, mitVergleich() ? zeitB(new Date(t)).getTime() : t);
  // Zeitpunkt aus der Auswahl: der letzte Tag des Zeitraums zur eingestellten Stunde, heute die aktuelle Zeit
  function zeitAusAuswahl() {
    const bis = App.a.bis, heute = App.heute();
    if (bis === heute) return new Date(Math.floor(jetztServer() / 300000) * 300000);
    const [j, m, t] = bis.split("-").map(Number);
    const alt = z.zeit;
    return new Date(j, m - 1, t, z.tag ? alt.getHours() : App.ansicht.lage_stunde, z.tag ? alt.getMinutes() : 0);
  }

  // ---------- Vergleich ----------
  const abstandName = n => n === 1 ? "Vortag" : n === 7 ? "Vorwoche" : n % 7 === 0 ? `${n / 7} Wochen davor` : `${n} Tage davor`;
  // liegt der zweite Tag bei n Tagen Abstand noch in der Aufzeichnung?
  const mitEchtzeit = n => new Date(z.zeit.getFullYear(), z.zeit.getMonth(), z.zeit.getDate() - n) >= ersterTag();
  const ARTEN_HINWEIS = {
    senkrecht: "Links vom Schieber steht der zweite Tag, rechts der unter „Zeitpunkt“ gewählte. Beide zeigen dieselbe Uhrzeit; Abspielen läuft auf beiden.",
    waagerecht: "Über dem Schieber steht der zweite Tag, darunter der unter „Zeitpunkt“ gewählte. Beide zeigen dieselbe Uhrzeit; Abspielen läuft auf beiden.",
    nebeneinander: "Links steht der zweite Tag, rechts der unter „Zeitpunkt“ gewählte. Beide zeigen dieselbe Uhrzeit; Abspielen läuft auf beiden.",
    unterschiede: "Die Karte zeigt nur Halte, an denen der gewählte Tag um mindestens die Schwelle vom zweiten Tag abweicht, beide zur selben Uhrzeit. Abspielen rechnet bei jedem Schritt neu.",
  };
  function zeigeVergleich() {
    const an = vergleich.an;
    $("vergleichKnopf").setAttribute("aria-pressed", String(an));
    $("vergleichArten").hidden = !an;
    for (const k of $("vergleichArten").querySelectorAll("button")) k.setAttribute("aria-pressed", String(k.dataset.art === vergleich.art));
    $("vergleichAus").hidden = an;
    $("vergleichFelder").hidden = !an;
    $("unterschiedFelder").hidden = vergleich.art !== "unterschiede";
    $("lageUnterschiede").hidden = !nurUnterschiede();
    if (!an) return;
    const b = seiten.b.zeit;
    $("vergleichTag").value = tagVon(b);
    for (const k of $("vergleichSchnell").querySelectorAll("button")) {
      k.setAttribute("aria-pressed", String(+k.dataset.tage === vergleich.tage));
      k.disabled = !mitEchtzeit(+k.dataset.tage);
      k.title = k.disabled ? `Für diesen Tag gibt es noch keine Echtzeit (Aufzeichnung ab ${ersterTag().toLocaleDateString("de-DE")}).` : "";
    }
    $("vergleichHinweis").textContent = vergleich.tage === 0 ? "Beide Seiten zeigen denselben Tag. Oben einen anderen zweiten Tag wählen."
      : !mitEchtzeit(vergleich.tage) ? `Am ${tagLang(tagVon(b))} gab es noch keine Echtzeit (Aufzeichnung ab ${tagLang(tagVon(ersterTag()))}). Für ihn gilt deshalb nur der Fahrplan.`
      : ARTEN_HINWEIS[vergleich.art];
    const u = vergleich.u;
    $("uKennzahl").value = u.kennzahl;
    if (document.activeElement !== $("uSchwelle")) $("uSchwelle").value = zahl(u.schwelle);
    for (const k of $("uMessung").querySelectorAll("button")) k.setAttribute("aria-pressed", String(k.dataset.messung === u.messung));
    $("uMessung").querySelector('[data-messung="absolut"]').textContent = U_EINHEIT[u.kennzahl];
    for (const k of $("uRichtung").querySelectorAll("button")) k.setAttribute("aria-pressed", String(k.dataset.richtung === u.richtung));
    $("schieberLinks").textContent = tagKurz(b);
    $("schieberRechts").textContent = tagKurz(z.zeit);
    $("schieberUhr").textContent = `${zwei(z.zeit.getHours())}:${zwei(z.zeit.getMinutes())}`;
    Karte.ordneSchieber();
  }
  // Karten passend zur Art: eine zweite Karte für Schieber und nebeneinander; „Unterschiede“ braucht nur die Daten
  // des zweiten Tags. Eine neu angelegte zweite Karte lädt ihre Daten neu.
  function starteVergleich() {
    if (!vergleich.an || !aktiv() || !Karte.map) return;
    if (vergleich.art === "unterschiede") Karte.vergleich(null);
    else {
      const neu = !Karte.zweite;
      Karte.vergleich(vergleich.art);
      if (neu) Object.assign(seiten.b, { geladen: null, geladenB: null, anlagen: "", leih: "", wetter: "" });
    }
    Karte.zeigeEbenen();
  }
  function beendeVergleich() {
    Karte.vergleich(null);
    seiten.b = neueSeite("b");
    setze(seiten.a, "unterschiede", leer);
    Karte.zeigeEbenen();
  }
  function schalteVergleich(an) {
    vergleich.an = an;
    if (an) {
      // Vorgabe aus editor.ansicht_vergleich_vorgabe; liegt sie vor der Aufzeichnung, der weiteste Abstand mit Echtzeit
      const moeglich = [App.ansicht.vergleich_vorgabe, ...App.ansicht.vergleich_abstaende].filter(n => n > 0 && mitEchtzeit(n));
      vergleich.tage = mitEchtzeit(App.ansicht.vergleich_vorgabe) || !moeglich.length ? App.ansicht.vergleich_vorgabe : Math.max(...moeglich);
      seiten.b = neueSeite("b");
      seiten.b.zeit = zeitB(z.zeit);
      starteVergleich();
    } else beendeVergleich();
    App.merke({ vergleich: an ? vergleich.tage : undefined, vergleichArt: vergleich.art });
    setzeZeit(z.zeit, false);
    zeigeStatus();
  }
  function setzeAbstand(n) {
    vergleich.tage = n;
    App.merke({ vergleich: n });
    setzeZeit(z.zeit, false);
  }
  function setzeArt(art) {
    if (!ARTEN.includes(art) || art === vergleich.art) return;
    vergleich.art = art;
    App.merke({ vergleichArt: art });
    starteVergleich();
    zeigeVergleich(); zeigeStatus(); zeigeTage(); zeigeUnterschiede();
    aktualisiere();
  }

  // ---------- Unterschiede ----------
  // Halte beider Tage aus /karte/lage über ihre Kennung verbunden; Schwelle absolut in der Einheit der Kennzahl oder
  // relativ in Prozent des zweiten Tags. Mindestzahl Ankünfte und Mindestwert für „relativ“ aus editor.ansicht_unterschied_*
  const U_FELD = { verspaetung: "m", ausfaelle: "a", ankuenfte: "n" }; // Schlüssel der Halte in /karte/lage
  const U_EINHEIT = { verspaetung: "min", ausfaelle: "Ausfälle", ankuenfte: "Ankünfte" };
  const U_TITEL = { verspaetung: "Verspätung im Mittel", ausfaelle: "Ausfälle", ankuenfte: "Ankünfte" };
  const U_SATZ = { verspaetung: "die Verspätung im Mittel", ausfaelle: "die Zahl der Ausfälle", ankuenfte: "die Zahl der Ankünfte" };
  const U_SCHLECHTER = { verspaetung: 1, ausfaelle: 1, ankuenfte: -1 }; // Vorzeichen des Unterschieds, das „schlechter“ heißt
  const uZahl = (k, v) => FS.zahl(v, k === "verspaetung" ? 1 : 0);
  const schwelleText = u => u.messung === "relativ" ? `${zahl(u.schwelle)} %` : `${zahl(u.schwelle)} ${U_EINHEIT[u.kennzahl]}`;
  const namenCache = new Map();
  async function holeNamen(ids) {
    const fehlt = ids.filter(i => !namenCache.has(i));
    if (!fehlt.length) return;
    const n = await App.hole("/karte/namen?" + new URLSearchParams({ ids: fehlt.slice(0, 500).join(",") }));
    for (const i of fehlt) namenCache.set(i, n[i] || "");
  }
  let unterschiedNr = 0;
  function zeigeUnterschiede() {
    if (!nurUnterschiede()) return;
    const a = seiten.a, b = seiten.b, u = vergleich.u;
    if (!a.halte || !b.halte) { $("lageUnterschiedeSatz").textContent = "Die Lage beider Tage wird berechnet …"; return; }
    const feld = U_FELD[u.kennzahl], min = App.ansicht.unterschied_min_ankuenfte, basis = App.ansicht.unterschied_basis_min;
    const vonB = new Map(b.halte.features.map(f => [f.properties.i, f.properties]));
    const treffer = [];
    let gemeinsam = 0;
    for (const f of a.halte.features) {
      const pa = f.properties, pb = vonB.get(pa.i);
      if (!pb || pa.n < min || pb.n < min || (feld === "m" && (!pa.e || !pb.e))) continue; // Verspätung nur mit Echtzeit an beiden Tagen
      gemeinsam++;
      const va = pa[feld], vb = pb[feld], d = va - vb;
      if (u.messung === "relativ" && Math.abs(vb) < basis) continue;
      const mass = u.messung === "relativ" ? d / Math.abs(vb) * 100 : d;
      const hoeher = mass > 0 && mass >= u.schwelle, niedriger = mass < 0 && -mass >= u.schwelle;
      if (!((hoeher && u.richtung !== "weniger") || (niedriger && u.richtung !== "mehr"))) continue;
      treffer.push({ i: pa.i, lage: f.geometry.coordinates, va, vb, d, mass, f: Math.sign(d) === U_SCHLECHTER[u.kennzahl] ? 1 : 0 });
    }
    treffer.sort((x, y) => Math.abs(y.mass) - Math.abs(x.mass));
    setze(a, "unterschiede", { type: "FeatureCollection", features: treffer.map(x => ({ type: "Feature", geometry: { type: "Point", coordinates: x.lage },
      properties: { i: x.i, va: x.va, vb: x.vb, d: x.d, mass: x.mass, f: x.f, g: u.schwelle > 0 ? Math.abs(x.mass) / u.schwelle : 1 + Math.abs(x.mass) } })) });
    const wort = { mehr: "höher", weniger: "niedriger", beide: "höher oder niedriger" }[u.richtung];
    $("lageUnterschiedeSatz").textContent = gemeinsam === 0
      ? `Im Ausschnitt gibt es keine Halte mit mindestens ${min} Ankünften an beiden Tagen. Hinauszoomen oder einen anderen Zeitpunkt wählen.`
      : `An ${zahl(treffer.length)} von ${zahl(gemeinsam)} Halten im Ausschnitt war ${U_SATZ[u.kennzahl]} am ${tagLang(tagVon(a.zeit))} um mindestens ${schwelleText(u)} ${wort} als am ${tagLang(tagVon(b.zeit))}.`;
    z.unterschiede = treffer.slice(0, App.ansicht.unterschied_liste);
    zeigeUnterschiedListe();
  }
  async function zeigeUnterschiedListe() {
    const meine = ++unterschiedNr, liste = z.unterschiede, k = vergleich.u.kennzahl;
    const zeichne = () => {
      $("lageUnterschiedeListe").innerHTML = liste.map((x, i) => `<li data-i="${i}" data-f="${x.f}"><span class="wo">${esc(namenCache.get(x.i) || "Halt")}</span>` +
        `<span class="wieviel">${uZahl(k, x.vb)} → ${uZahl(k, x.va)} ${esc(U_EINHEIT[k])}</span></li>`).join("");
    };
    zeichne();
    if (!liste.length) return;
    try { await holeNamen(liste.map(x => x.i)); if (meine === unterschiedNr) zeichne(); } catch { /* ohne Namen bleibt „Halt“ */ }
  }
  async function zeigeUnterschied(p) {
    const d = App.zeigeDetail(), k = vergleich.u.kennzahl, tA = tagKurz(seiten.a.zeit), tB = tagKurz(seiten.b.zeit);
    const rel = Math.abs(p.vb) >= App.ansicht.unterschied_basis_min ? ` (${p.d > 0 ? "+" : ""}${zahl(p.d / Math.abs(p.vb) * 100)} %)` : "";
    const zeichne = () => {
      d.innerHTML = `<h2>${esc(namenCache.get(p.i) || "Halt")}</h2>
        <p class="klein leise">${esc(U_TITEL[k])} ±${konfig.fenster_min / 2} min um ${uhr(seiten.a.zeit)}, mindestens ${App.ansicht.unterschied_min_ankuenfte} Ankünfte an beiden Tagen</p>
        <dl class="werte"><div><dt>${esc(tB)}</dt><dd>${uZahl(k, p.vb)}<small>${esc(U_EINHEIT[k])}</small></dd></div>
          <div><dt>${esc(tA)}</dt><dd>${uZahl(k, p.va)}<small>${esc(U_EINHEIT[k])}</small></dd></div>
          <div><dt>Unterschied</dt><dd style="color:var(${p.f ? "--schlecht" : "--gut"})">${p.d > 0 ? "+" : ""}${uZahl(k, p.d)}<small>${esc(U_EINHEIT[k] + rel)}</small></dd></div></dl>
        <div class="zeile"><button type="button" class="knopf" id="unterschiedFahrten">Fahrten am ${esc(tA)} zeigen</button></div>`;
      $("unterschiedFahrten").onclick = () => {
        const f = seiten.a.halte && seiten.a.halte.features.find(x => x.properties.i === p.i);
        zeigeHalt(f ? f.properties : { i: p.i, n: 0, e: 0 }, f ? f.geometry.coordinates : null, seiten.a);
      };
    };
    zeichne();
    if (!namenCache.has(p.i)) { try { await holeNamen([p.i]); zeichne(); } catch { /* der Name fehlt, die Werte bleiben */ } }
  }
  function richteUnterschiedeEin() {
    const merke = () => {
      const u = vergleich.u;
      App.merke({ unterschied: { k: u.kennzahl, m: u.messung, s: u.schwelle, r: u.richtung } });
      zeigeVergleich(); zeigeUnterschiede();
    };
    $("uKennzahl").addEventListener("change", e => { vergleich.u.kennzahl = e.target.value; merke(); });
    $("uSchwelle").addEventListener("input", e => {
      const x = Number(String(e.target.value).trim().replace(",", "."));
      const gut = e.target.value.trim() !== "" && Number.isFinite(x) && x >= 0;
      e.target.setCustomValidity(gut ? "" : "Eine Zahl ab 0 eintragen, etwa 2 oder 2,5.");
      e.target.toggleAttribute("aria-invalid", !gut);
      if (gut) { vergleich.u.schwelle = x; merke(); }
    });
    $("uMessung").addEventListener("click", e => {
      const b = e.target.closest("button[data-messung]");
      if (!b || b.dataset.messung === vergleich.u.messung) return;
      vergleich.u.messung = b.dataset.messung;
      vergleich.u.schwelle = b.dataset.messung === "relativ" ? App.ansicht.unterschied_relativ : App.ansicht.unterschied_absolut;
      $("uSchwelle").value = zahl(vergleich.u.schwelle);
      merke();
    });
    $("uRichtung").addEventListener("click", e => { const b = e.target.closest("button[data-richtung]"); if (b) { vergleich.u.richtung = b.dataset.richtung; merke(); } });
    $("lageUnterschiedeListe").addEventListener("click", e => {
      const li = e.target.closest("li[data-i]"), x = li && z.unterschiede && z.unterschiede[+li.dataset.i];
      if (!x) return;
      Karte.passe([x.lage, x.lage], App.ansicht.abschnitt_max_zoom);
      zeigeUnterschied(x);
    });
  }

  // ---------- Die Tage (rechts) ----------
  const kennzahlen = lage => [["pünktlich ≤ " + App.a.toleranz + " min", FS.zahl(FS.kachel(lage, "puenktlichkeit"), 1), "%"], ["Verspätung im Mittel", FS.zahl(FS.kachel(lage, "mittel"), 1), "min"],
    ["Ausfälle", FS.zahl(FS.kachel(lage, "ausfall"), 1), "%"], ["mit Echtzeit", FS.zahl(FS.kachel(lage, "echtzeitanteil")), "%"], ["Halte", FS.gross(FS.kachel(lage, "halte")), ""]];
  const wert = (v, e) => `${v}${e ? `<small>${e}</small>` : ""}`;
  const spalten = (tB, tA) => `<thead><tr><th></th><th scope="col">${esc(tagKurz(new Date(tB + "T12:00:00")))}<small>${esc(seitenWort(seiten.b, true))}</small></th>` +
    `<th scope="col">${esc(tagKurz(new Date(tA + "T12:00:00")))}<small>${esc(seitenWort(seiten.a, true))}</small></th></tr></thead>`;
  function zeigeZahlen(lage, lageB, tA, tB) {
    const w = kennzahlen(lage);
    $("lageVergleichSatz").hidden = !lageB;
    if (!lageB) {
      $("lageZahlen").innerHTML = `<dl class="werte">${w.map(([k, v, e]) => `<div><dt>${k}</dt><dd>${wert(v, e)}</dd></div>`).join("")}</dl>`;
      return;
    }
    const wB = kennzahlen(lageB);
    $("lageZahlen").innerHTML = `<table class="gegenueber">${spalten(tB, tA)}<tbody>` +
      w.map(([k, v, e], i) => `<tr><th scope="row">${k}</th><td>${wert(wB[i][1], e)}</td><td>${wert(v, e)}</td></tr>`).join("") + "</tbody></table>";
    const pA = FS.kachel(lage, "puenktlichkeit"), pB = FS.kachel(lageB, "puenktlichkeit");
    const d = pA != null && pB != null ? Math.round((pA - pB) * 10) / 10 : null;
    $("lageVergleichSatz").hidden = d === null;
    $("lageVergleichSatz").textContent = d === null ? "" : d === 0 ? `An beiden Tagen waren ${FS.zahl(pA, 1)} % der Halte pünktlich.`
      : `Am ${tagLang(tA)} waren ${FS.zahl(pA, 1)} % der Halte pünktlich, ${FS.zahl(Math.abs(d), 1)} Prozentpunkte ${d > 0 ? "mehr" : "weniger"} als am ${tagLang(tB)}.`;
  }
  function zeigeUrsachen(u, uB, tA, tB) {
    const anzahl = App.ansicht.ursachen_anzahl, gA = u.gruppen || [];
    if (!uB) {
      $("lageUrsachen").innerHTML = `<ol class="werte-liste">${gA.slice(0, anzahl).map(g => `<li title="${esc(g.erklaerung)}"><span>${esc(g.name)}</span><b>${FS.zahl(g.anteil, 0)} %</b></li>`).join("")
        || "<li><span>Für diesen Tag liegen keine Begründungen vor.</span></li>"}</ol>`;
      return;
    }
    const gB = uB.gruppen || [];
    const namen = [...new Set([...gA, ...gB].map(g => g.name))].slice(0, anzahl);
    const anteil = (liste, n) => { const g = liste.find(x => x.name === n); return g ? wert(FS.zahl(g.anteil, 0), "%") : "–"; };
    const erkl = n => ([...gA, ...gB].find(x => x.name === n) || {}).erklaerung || "";
    $("lageUrsachen").innerHTML = namen.length ? `<table class="gegenueber klein">${spalten(tB, tA)}<tbody>` +
      namen.map(n => `<tr title="${esc(erkl(n))}"><th scope="row">${esc(n)}</th><td>${anteil(gB, n)}</td><td>${anteil(gA, n)}</td></tr>`).join("") + "</tbody></table>"
      : `<p class="klein leise">Für diese Tage liegen keine Begründungen vor.</p>`;
  }
  // Zahlen und Ursachen aus der letzten Antwort zeichnen; ein Wechsel der Art ändert nur die Spaltenköpfe
  function zeigeTage() {
    const t = z.tage;
    if (!t) return;
    zeigeZahlen(t.lage, t.lageB, t.tA, t.tB);
    zeigeUrsachen(t.ursachen, t.ursachenB, t.tA, t.tB);
    $("lageEntstehungTag").hidden = !t.tB;
    $("lageEntstehungTag").textContent = t.tB ? `Am gewählten Tag, ${tagLang(t.tA)}. Ein Klick zeigt die Stelle auf der Karte.` : "";
  }
  async function ladeTag() {
    const tA = tagVon(seiten.a.zeit), tB = mitVergleich() ? tagVon(seiten.b.zeit) : "";
    const schluessel = `${tA}|${tB}|${JSON.stringify(App.a.filter)}|${App.a.toleranz}`;
    if (schluessel === z.tag) return;
    z.tag = schluessel;
    const meine = ++z.tagNr;
    $("lageTagTitel").textContent = tB ? "Die beiden Tage" : tagLang(tA);
    $("s-lage").classList.add("laed");
    try {
      const grund = "Die Zahlen des Tages werden ausgewertet …";
      const zahlen = t => App.hole("/erkunden/abfrage", { kennzahl: "puenktlichkeit", toleranz_min: App.a.toleranz, von: t, bis: t, filter: App.a.filter, verlauf: false,
        kacheln: ["puenktlichkeit", "mittel", "ausfall", "echtzeitanteil", "halte"], listen: [] }, { grund });
      const [lage, ursachen, entstehung, lageB, ursachenB] = await Promise.all([zahlen(tA), App.hole("/muster/ursachen", { von: tA, bis: tA }, { grund }),
        App.hole("/muster/entstehung", { von: tA, bis: tA }, { grund }), tB ? zahlen(tB) : null, tB ? App.hole("/muster/ursachen", { von: tB, bis: tB }, { grund }) : null]);
      if (meine !== z.tagNr) return;
      z.entstehung = entstehung;
      z.tage = { lage, ursachen, lageB, ursachenB, tA, tB };
      zeigeTage();
      $("lageEntstehung").innerHTML = entstehung.slice(0, App.ansicht.strecken_anzahl).map((x, i) => `<li data-i="${i}"><span class="wo">${esc(x.von)}<span>→</span>${esc(x.nach)}</span><span class="wieviel">${FS.zahl(x.minuten)} min</span></li>`).join("")
        || "<li>Keine Abschnitte mit genug Daten.</li>";
    } catch (e) {
      if (meine === z.tagNr) { $("lageZahlen").innerHTML = `<p class="fehler" style="padding:0;border:0">${esc(e.message)}</p>`; $("lageVergleichSatz").hidden = true; z.tag = ""; }
    } finally { if (meine === z.tagNr) $("s-lage").classList.remove("laed"); }
  }

  // ---------- Detail ----------
  // Zeitfenster eines Klicks; im Vergleich mit dem Tag der angeklickten Seite
  const fenster = s => `${mitVergleich() ? `am ${tagKurz(s.zeit)} ` : ""}±${konfig.fenster_min / 2} min um ${uhr(s.zeit)}`;
  async function zeigeHalt(p, lage, s) {
    const d = App.zeigeDetail();
    // kurze Schlüssel aus /karte/lage: i Kennung, n Ankünfte, a Ausfälle, m Mittel, x Höchstwert, e Echtzeit %
    const kz = `<dl class="werte"><div><dt>Verspätung im Mittel</dt><dd>${zahl(p.m)}<small>min</small></dd></div><div><dt>höchste</dt><dd>${zahl(p.x)}<small>min</small></dd></div><div><dt>Ausfälle</dt><dd>${zahl(p.a)}</dd></div></dl>`;
    const kopf = durch => (p.n ? `${p.n} Ankünfte ${fenster(s)} · Echtzeit für ${zahl(p.e)} %` : fenster(s)) +
      (durch ? ` · ${durch} Durchfahrten ohne Halt (kursiv)` : "");
    d.innerHTML = `<h2>Halt</h2><p class="klein leise">${kopf(0)}</p>${p.n ? kz : ""}<p class="klein leise">Die Fahrten werden geladen …</p>`;
    try {
      const q = new URLSearchParams({ id: p.i, zeit: s.zeit.toISOString(), wissen: z.wissen, verkehr: verkehrJetzt().join(",") });
      const r = await App.hole("/karte/halt?" + q, undefined, { grund: "Die Fahrten dieses Halts werden zusammengestellt …" });
      const zeilen = r.fahrten.map(f => {
        const klasse = f.status === "ausgefallen" ? "ausfall" : f.verspaetung_min > 3 ? "verspaetet" : "puenktlich";
        if (f.durchfahrt) {
          const ist = f.status === "ausgefallen" ? "fällt aus" : f.ist ? `≈ ${uhr(f.ist)} <span class="${klasse}">${f.verspaetung_min > 0 ? "+" : ""}${zahl(f.verspaetung_min)}</span>` : "ohne Echtzeit";
          return `<tr class="durchfahrt"><td>≈ ${uhr(f.soll)}</td><td>${ist}<br><span class="leise">fährt ohne Halt durch</span></td><td><b>${esc(f.linie)}</b><br><span class="leise">${esc(f.richtung)}</span></td></tr>`;
        }
        const ist = f.status === "ausgefallen" ? "fällt aus" : `${uhr(f.ist)} <span class="${klasse}">${f.verspaetung_min > 0 ? "+" : ""}${zahl(f.verspaetung_min)}</span>`;
        return `<tr><td>${uhr(f.soll)}</td><td>${ist}${f.status === "ohne Echtzeit" ? '<br><span class="leise">ohne Echtzeit</span>' : ""}</td><td><b>${esc(f.linie)}</b><br><span class="leise">${esc(f.richtung)}</span></td></tr>`;
      }).join("");
      const durch = r.fahrten.filter(f => f.durchfahrt).length;
      d.innerHTML = `<h2>${esc(r.name)}</h2><p class="klein leise">${kopf(durch)}</p>${p.n ? kz : ""}<p class="satz" id="haltLeih"></p><table><thead><tr><th>Soll</th><th>Ist</th><th>Linie, Richtung</th></tr></thead><tbody>${zeilen || '<tr><td colspan="3">Keine Fahrten im Zeitfenster.</td></tr>'}</tbody></table>`;
    } catch (e) { d.insertAdjacentHTML("beforeend", `<p class="ausfall">${esc(e.message)}</p>`); }
    if (lage && $("ebeneLeih").checked) zeigeLeihAmHalt(lage, s);
  }
  async function zeigeLeihAmHalt([lon, lat], s) {
    try {
      const l = await App.hole("/muster/leihfahrzeuge/punkt", { zeit: zeitMinute(s), lat, lon }, { grund: "Leihräder und Roller werden gezählt …" });
      const ziel = $("haltLeih");
      if (!ziel) return;
      const text = FS.leihText(l.arten);
      ziel.textContent = text ? `Im Umkreis von ${zahl(l.umkreis_m)} m standen ${text} frei${l.anbieter && l.anbieter.length ? ` (${l.anbieter.join(", ")})` : ""}.`
        : `Im Umkreis von ${zahl(l.umkreis_m)} m standen keine Leihräder oder Roller frei.`;
    } catch { /* der Satz entfällt; Fahrten und Kennzahlen bleiben */ }
  }
  const klassenAus = bits => konfig.klassen.filter((_, i) => bits & (1 << i)).map(k => klassenName[k] || k).join(", ");
  function hebeHervor(p, s) {
    const karte = karteVon(s);
    if (FS.stilBereit(karte) && karte.getLayer("hervor")) karte.setFilter("hervor", p ? ["all", ["==", ["get", "v"], p.v], ["==", ["get", "w"], p.w]] : ["==", ["get", "v"], ""]);
  }
  async function zeigeVerbindungen(liste, titel, s) {
    const d = App.zeigeDetail(() => hebeHervor(null, s));
    liste = [...new Map(liste.map(p => [p.v + "|" + p.w, p])).values()].sort((a, b) => b.n - a.n);
    const ids = new Set();
    for (const p of liste) { ids.add(p.v); ids.add(p.w); for (const x of (p.p || "").split(",")) if (x) ids.add(x); }
    const wann = mitVergleich() ? ` (am ${esc(tagKurz(s.zeit))})` : "";
    const zeichne = namen => {
      const name = id => esc(namen[id] || "unbekannter Halt");
      d.innerHTML = `<h2>${titel}</h2><p class="klein leise">${liste.length} ${liste.length === 1 ? "Verbindung" : "Verbindungen"} mit Echtzeit an dieser Stelle${wann}. Ein Klick hebt sie auf der Karte hervor.</p>` +
        liste.map((p, i) => {
          const durch = (p.p || "").split(",").filter(Boolean);
          return `<div class="verbindung" data-i="${i}"><b>${name(p.v)} – ${name(p.w)}</b> <span class="klein leise">${esc(p.l || klassenAus(p.k))}</span>
            <dl class="werte"><div><dt>Zuwachs</dt><dd>${p.z > 0 ? "+" : ""}${zahl(p.z)}<small>min</small></dd></div><div><dt>bei Ankunft</dt><dd>${zahl(p.d)}<small>min</small></dd></div><div><dt>Fahrten</dt><dd>${p.n}</dd></div></dl>
            ${durch.length ? `<p class="klein leise">fährt ohne Halt durch: ${durch.map(name).join(", ")}</p>` : ""}</div>`;
        }).join("") + `<p class="quelle">Zuwachs: Verspätung, die zwischen Abfahrt am ersten und Ankunft am zweiten Halt hinzukommt; negativ heißt aufgeholt. Bei Durchfahrten ist nur der ganze Abschnitt bekannt.</p>`;
      for (const el of d.querySelectorAll(".verbindung")) el.onclick = () => {
        for (const x of d.querySelectorAll(".verbindung")) x.classList.toggle("an", x === el);
        hebeHervor(liste[Number(el.dataset.i)], s);
      };
    };
    zeichne({});
    if (liste.length === 1) hebeHervor(liste[0], s);
    try { zeichne(await App.hole("/karte/namen?" + new URLSearchParams({ ids: [...ids].slice(0, 500).join(",") }))); } catch { /* Namen fehlen, Kennzahlen bleiben */ }
  }
  async function zeigeBaustelle(kurz, s) {
    const d = App.zeigeDetail();
    d.innerHTML = `<h2>${esc(kurz.titel || "Autobahn-Ereignis")}</h2><p class="klein leise">Die Beschreibung wird geladen …</p>`;
    let p;
    try { p = (await App.hole("/karte/baustelle?" + new URLSearchParams({ id: kurz.id, zeit: s.zeit.toISOString() }))).features[0].properties; }
    catch (e) { d.insertAdjacentHTML("beforeend", `<p class="ausfall">${esc(e.message)}</p>`); return; }
    const farbe = p.gesperrt || p.dienst === "closure" ? "#6a1b9a" : p.dienst === "roadworks" ? "#d35400" : "#b7950b";
    d.innerHTML = `<h2>${esc(p.titel)}</h2>
      <p><span class="marke-klein" style="background:${farbe}">${esc(dienstName[p.dienst] || p.dienst)}</span>${p.gesperrt ? '<span class="marke-klein" style="background:#6a1b9a">gesperrt</span>' : ""}${p.kuenftig ? '<span class="marke-klein" style="background:#7f8c8d">angekündigt</span>' : ""}</p>
      ${p.untertitel ? `<p class="klein leise">${esc(p.untertitel)}</p>` : ""}
      <p class="klein leise">${p.beginn ? "Beginn " + datum(p.beginn) + " · " : ""}Stand der Aufzeichnung ${datum(p.seit)}</p>
      <div class="text">${esc(p.text)}</div>
      <p class="quelle">Quelle: Autobahn GmbH des Bundes (autobahn.api.bund.dev), aufgezeichnet von ${esc(App.name())}.</p>`;
  }
  function zeigeAnlage(p) {
    const d = App.zeigeDetail();
    const seit = p.seit ? new Date(p.seit).toLocaleString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
    const ab = new Date(konfig.aufzeichnung_ab).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" });
    d.innerHTML = `<h2>${esc(p.typ)} ${esc(p.beschreibung)}</h2>
      <p class="klein leise">${esc(p.bahnhof || "Bahnhof ohne Namen in den Stammdaten")}</p>
      <dl class="werte"><div><dt>Zustand</dt><dd style="color:var(--schlecht)">außer Betrieb</dd></div>
        <div><dt>seit</dt><dd>${p.seit_beginn === true || p.seit_beginn === "true" ? `mindestens ${ab}` : esc(seit)}</dd></div>
        ${p.grund ? `<div><dt>Grund</dt><dd>${esc(p.grund)}</dd></div>` : ""}</dl>
      <p class="quelle">Quelle: Störungsmeldungen der Aufzüge und Rolltreppen der DB (FaSta), aufgezeichnet von ${esc(App.name())}. „Seit“ nennt die erste Meldung des laufenden Ausfalls.</p>`;
  }
  function zeigeLeihFeld(p) {
    const d = App.zeigeDetail();
    const am = mitVergleich() ? `am ${tagKurz(new Date(p.zeit))} ` : "";
    d.innerHTML = `<h2>Leihräder und Roller</h2>
      <p class="satz">In diesem Feld der Karte standen ${esc(am)}um ${uhr(p.zeit)} Uhr ${esc(p.text || "keine Fahrzeuge")} frei.</p>
      <p class="quelle">Freie Fahrzeuge der Anbieter (GBFS): vorhanden, nicht reserviert, nicht als defekt gemeldet. Ein Kreis fasst die Fahrzeuge eines Feldes zusammen; hineinzoomen verkleinert die Felder.</p>`;
  }
  function zeigeWetter(p) {
    const d = App.zeigeDetail();
    const t = new Date(p.zeit);
    d.innerHTML = `<h2>${esc(ereignisText(p.ereignis) || "Wetterwarnung")}</h2>
      <p class="klein leise">${esc(p.gemeinde)} · Schwere: ${esc(schwereName[p.schwere] || p.schwere)}</p>
      <p class="satz">Am ${esc(tagLang(tagVon(t)))} um ${uhr(t)} Uhr galt für ${esc(p.gemeinde)} eine Warnung des Deutschen Wetterdienstes. Sie betraf ${zahl(p.halte)} Ankünfte im Fenster von ±${App.ansicht.wetter_fenster_min / 2} min.</p>
      <p class="quelle">Quelle: Warnungen des DWD je Gemeinde (CAP), aufgezeichnet von ${esc(App.name())} und den Ankünften an Bahnhöfen der Gemeinde zugeordnet. Der Kreis markiert die Gemeinde, ihre Grenzen zeigt er nicht.</p>`;
  }
  function zeigeWarnung(p) {
    const d = App.zeigeDetail();
    d.innerHTML = `<h2>${esc(p.titel)}</h2>
      <p class="klein leise">${esc(quelleName[p.quelle] || p.quelle)} · Schwere: ${esc(schwereName[p.schwere] || p.schwere || "unbekannt")}</p>
      <p class="klein leise">${p.beginn ? "ab " + datum(p.beginn) : ""}${p.ende ? " bis " + datum(p.ende) : ""}</p>
      <p class="quelle">Quelle: Warn-App NINA, Bundesamt für Bevölkerungsschutz und Katastrophenhilfe (nina.api.bund.dev). Die Karte zeigt den aktuellen Stand.</p>`;
  }
  // ein Klick, die oberste Ebene gewinnt: Halt, Abschnitt, Baustelle, Warnung; im Vergleich gilt die angeklickte Karte
  Karte.beiKlick("lage", (e, m) => {
    const s = seiteVon(m), karte = karteVon(s);
    if (!karte) return;
    const sichtbare = id => karte.getLayer(id) && karte.getLayoutProperty(id, "visibility") !== "none" ? karte.queryRenderedFeatures(e.point, { layers: [id] }) : [];
    let f;
    if ((f = sichtbare("unterschiede")[0])) return zeigeUnterschied(f.properties);
    if ((f = sichtbare("anlagen")[0])) return zeigeAnlage(f.properties);
    if ((f = sichtbare("halte")[0])) return zeigeHalt(f.properties, f.geometry.coordinates, s);
    if ((f = sichtbare("leih")[0])) return zeigeLeihFeld(f.properties);
    if ((f = sichtbare("durchfahrt")[0])) return zeigeHalt({ i: f.properties.i, n: 0, e: 0 }, null, s);
    const strecke = sichtbare("strecken")[0];
    if (strecke) return zeigeVerbindungen((s.teile.get(strecke.properties.s) || { liste: [] }).liste, "Strecke", s);
    const verbindungen = [...sichtbare("abschnitte-durch"), ...sichtbare("abschnitte")].map(x => x.properties);
    if (verbindungen.length) return zeigeVerbindungen(verbindungen, verbindungen.length === 1 ? "Abschnitt" : "Verbindungen", s);
    if ((f = sichtbare("baustellen")[0] || sichtbare("baustellen-linie")[0])) return zeigeBaustelle(f.properties, s);
    if ((f = sichtbare("wetter")[0])) return zeigeWetter(f.properties);
    if ((f = sichtbare("warnungen")[0])) return zeigeWarnung(f.properties);
  });

  // ---------- Legende ----------
  const legende = () => `
    <i class="punkt" style="background:#2e8b57"></i><span>bis 1 min Verspätung im Mittel</span>
    <i class="punkt" style="background:#c9b20f"></i><span>bis 3 min</span>
    <i class="punkt" style="background:#e08a00"></i><span>bis 6 min</span>
    <i class="punkt" style="background:#c0392b"></i><span>über 6 min</span>
    <i class="punkt" style="background:#9aa5b1"></i><span>ohne Echtzeit (Fahrplanzeit)</span>
    <i class="punkt" style="border:2.5px solid #c0392b"></i><span>mit Ausfällen</span>
    <i class="strich" style="background:linear-gradient(90deg,#2e8b57,#c9b20f,#e08a00,#c0392b)"></i><span>Abschnitt: hier entsteht Verspätung</span>
    <i class="strich" style="background:repeating-linear-gradient(90deg,#e08a00 0 6px,transparent 6px 10px)"></i><span>gestrichelt: fährt ohne Halt durch (meist ICE, IC, EC)</span>
    <i class="ring"></i><span>Bahnhof, an dem ohne Halt durchgefahren wird</span>
    <i class="strich" style="background:#6a1b9a"></i><span>Autobahn gesperrt</span>
    <i class="strich" style="background:#d35400"></i><span>Autobahn-Baustelle</span>
    <i class="strich" style="background:#b7950b"></i><span>Verkehrswarnung Autobahn</span>
    <i class="punkt" style="background:#e08a00;opacity:.45"></i><span>Wetterwarnung des DWD zum Zeitpunkt, um die Bahnhöfe einer Gemeinde</span>
    <i class="strich" style="height:10px;background:rgba(224,138,0,.3);border:1px solid #e08a00"></i><span>Warnfläche NINA, nur aktueller Stand</span>
    <i class="punkt" style="background:#c0392b;box-shadow:0 0 0 1.5px #fff inset"></i><span>Unterschiede: am gewählten Tag schlechter</span>
    <i class="punkt" style="background:#2e8b57;box-shadow:0 0 0 1.5px #fff inset"></i><span>Unterschiede: am gewählten Tag besser</span>
    <i class="punkt" style="background:${ANLAGE_FARBE};box-shadow:0 0 0 1.5px #fff inset"></i><span>Aufzug oder Rolltreppe außer Betrieb</span>
    <i class="punkt" style="background:${LEIH_FARBE};opacity:.7"></i><span>freie Leihräder und Roller, je größer, desto mehr</span>
    <span class="lang">Die Lage zeigt alle Fahrten; Ort und Filter wirken auf die Zahlen rechts. Strecken auf den Gleisen von OpenStreetMap (© OpenStreetMap-Mitwirkende, ODbL).</span>`;

  // ---------- Bedienung ----------
  function start() {
    konfig = App.konfig;
    if (konfig.jetzt) uhrAbstand = new Date(konfig.jetzt).getTime() - Date.now();
    for (const id of ["reglerTag", "reglerUhr"]) {
      let warte = 0;
      $(id).addEventListener("input", () => { const d = reglerZeit(); reglerAnzeige(d); clearTimeout(warte); warte = setTimeout(() => setzeZeit(d), 350); });
    }
    $("zeit").addEventListener("change", e => { if (e.target.value) setzeZeit(new Date(e.target.value)); });
    $("jetzt").addEventListener("click", () => setzeZeit(new Date(jetztServer())));
    for (const b of document.querySelectorAll("[data-schritt]")) b.addEventListener("click", () => setzeZeit(new Date(z.zeit.getTime() + Number(b.dataset.schritt) * 60000)));
    $("wissen").addEventListener("change", e => { z.wissen = e.target.value; aktualisiere(); });
    for (const c of document.querySelectorAll("#klassen input")) c.addEventListener("change", () => { c.checked ? z.verkehr.add(c.value) : z.verkehr.delete(c.value); aktualisiere(); });
    for (const id of ["ebeneHalte", "ebeneAbschnitte", "darstellung"]) $(id).addEventListener("change", Karte.zeigeEbenen);
    // Zusatzebene aus: ihre Zeile verschwindet auf beiden Seiten; an: neu laden
    const ebene = (id, art, laden, zuruecksetzen) => $(id).addEventListener("change", e => {
      Karte.zeigeEbenen();
      if (e.target.checked) { for (const s of aktiveSeiten()) { zuruecksetzen(s); laden(s); } }
      else { for (const s of Object.values(seiten)) delete s.zusatz[art]; zeigeStatus(); }
    });
    ebene("ebeneBaustellen", "baustellen", ladeBaustellen, s => { s.geladenB = null; });
    ebene("ebeneLeih", "leih", ladeLeih, s => { s.leih = ""; });
    ebene("ebeneAnlagen", "anlagen", ladeAnlagen, s => { s.anlagen = ""; });
    ebene("ebeneWetter", "wetter", ladeWetter, s => { s.wetter = ""; });
    $("ebeneWarnungen").addEventListener("change", e => { Karte.zeigeEbenen(); if (e.target.checked) ladeWarnungen(); else zeigeStatus(); });
    // Abspielen rückt um auskunft.karte_abspielen_schritt vor und hält an, sobald eine der Karten die aktuelle Zeit erreicht
    $("abspielen").addEventListener("click", () => {
      if (z.spiel) { halteAn(""); return; }
      const schritt = (konfig.abspielen_schritt_min || 15) * 60000;
      if (spaetester(z.zeit.getTime()) >= jetztServer()) { const t = new Date(jetztServer()); t.setHours(0, 0, 0, 0); setzeZeit(t); }
      $("abspielen").classList.add("laeuft"); $("abspielen").lastElementChild.textContent = "Anhalten";
      z.spiel = setInterval(() => {
        const naechste = z.zeit.getTime() + schritt;
        if (spaetester(naechste) >= jetztServer()) {
          const vorlauf = spaetester(z.zeit.getTime()) - z.zeit.getTime(); // liegt der zweite Tag später, hält er an der aktuellen Zeit
          setzeZeit(new Date(Math.floor(jetztServer() / 300000) * 300000 - vorlauf));
          halteAn("Abspielen hat bei der aktuellen Zeit angehalten; spätere Zeiten wären nur Prognose.");
          return;
        }
        setzeZeit(new Date(naechste));
      }, konfig.abspielen_takt_ms || 2500);
    });
    $("lageEntstehung").addEventListener("click", e => {
      const li = e.target.closest("li[data-i]"), x = li && z.entstehung && z.entstehung[+li.dataset.i];
      if (x) Karte.passe([[Math.min(x.lage[0], x.lage[2]), Math.min(x.lage[1], x.lage[3])], [Math.max(x.lage[0], x.lage[2]), Math.max(x.lage[1], x.lage[3])]], App.ansicht.abschnitt_max_zoom);
    });
    // Vergleich: Knopf und Arten oben in der Karte, zweiter Tag als Datum oder über die Schnellwahl (editor.ansicht_vergleich_abstaende)
    $("vergleichKnopf").addEventListener("click", () => schalteVergleich(!vergleich.an));
    $("vergleichArten").addEventListener("click", e => { const b = e.target.closest("button[data-art]"); if (b) setzeArt(b.dataset.art); });
    richteUnterschiedeEin();
    $("vergleichTag").min = tagVon(ersterTag());
    $("vergleichTag").max = App.heute();
    $("vergleichTag").addEventListener("change", e => {
      if (!e.target.value) return;
      const [j, m, t] = e.target.value.split("-").map(Number);
      setzeAbstand(Math.round((tagesBeginn(z.zeit) - new Date(j, m - 1, t)) / TAG_MS));
    });
    $("vergleichSchnell").innerHTML = App.ansicht.vergleich_abstaende.map(n => `<button type="button" data-tage="${n}" aria-pressed="false">${abstandName(n)}</button>`).join("");
    $("vergleichSchnell").addEventListener("click", e => { const b = e.target.closest("button[data-tage]"); if (b) setzeAbstand(+b.dataset.tage); });
    Karte.wenn(karte => {
      let warte = 0;
      karte.on("moveend", () => { clearTimeout(warte); warte = setTimeout(aktualisiere, 250); });
      karte.on("zoomend", Karte.zeigeEbenen);
    });
    // ?zeit=, gemerkter Zeitpunkt und gemerkter Vergleich aus der Adresse
    const wunsch = new Date(App.a.m.zeit || "");
    if (!isNaN(wunsch)) { z.zeit = wunsch; z.tag = "x"; }
    if (Number.isInteger(App.a.m.vergleich)) { vergleich.an = true; vergleich.tage = App.a.m.vergleich; }
    vergleich.art = ARTEN.includes(App.a.m.vergleichArt) ? App.a.m.vergleichArt : App.ansicht.vergleich_art;
    const u = App.a.m.unterschied || {}, an = App.ansicht;
    vergleich.u = { kennzahl: U_FELD[u.k] ? u.k : an.unterschied_kennzahl, messung: ["absolut", "relativ"].includes(u.m) ? u.m : an.unterschied_messung,
      richtung: ["mehr", "weniger", "beide"].includes(u.r) ? u.r : an.unterschied_richtung };
    vergleich.u.schwelle = Number.isFinite(u.s) && u.s >= 0 ? u.s : vergleich.u.messung === "relativ" ? an.unterschied_relativ : an.unterschied_absolut;
  }
  function lade() {
    // Auswahl geändert: Zeitpunkt auf den letzten Tag des Zeitraums, Zahlen des Tages neu
    const d = !isNaN(new Date(App.a.m.zeit || "")) && tagVon(new Date(App.a.m.zeit)) === App.a.bis ? new Date(App.a.m.zeit) : zeitAusAuswahl();
    z.tag = "";
    setzeZeit(d, true);
  }
  function zeige() {
    $("legende").innerHTML = legende();
    zeigeVergleich();
    if (!warnTakt) { ladeWarnungen(); warnTakt = setInterval(ladeWarnungen, Math.max(1, konfig.nina_abstand_min) * 60000); }
    Karte.wenn(() => {
      if (!aktiv()) return;
      starteVergleich();
      seiten.a.geladen = null;
      setzeZeit(z.zeit, false);
    });
  }
  function verlasse() { halteAn(""); clearInterval(warnTakt); warnTakt = 0; beendeVergleich(); }
  App.modul("lage", { start, lade, zeige, verlasse });
})();
