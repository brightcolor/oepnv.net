// Sicht „Erkunden“: Kennzahlen der Auswahl, Verlauf und Listen je Dimension. Die gewählte Kennzahl färbt die
// Bahnhöfe auf der Karte; ein Klick auf einen Wert oder Bahnhof filtert, mit Umschalt schließt er ihn aus.
"use strict";
(() => {
  const { $, esc, zahl, gross } = FS;
  const KENNZAHLEN = ["puenktlichkeit", "mittel", "ausfall", "halte", "echtzeitanteil"];
  const FARBEN = { gut: "#2e8b57", gutMitte: "#8bb33a", mitte: "#e0a020", mittelGelb: "#c9b20f", schlecht: "#c0392b", leer: "#9aa6b4" };
  const listen = {}; // je Dimension: Anzahl, Reihenfolge, Suchwort
  let nr = 0, steuerung = null, kartenNr = 0, kartenDaten = null, antwort = null;
  const vz = () => App.vz;
  const kz = s => vz().kennzahlen.find(k => k.schluessel === s);
  const dim = s => vz().dimensionen.find(d => d.schluessel === s);
  const filterWerte = (d, op) => { const f = App.a.filter.find(x => x.dimension === d && x.operator === op); return f ? f.werte : []; };
  function wertText(k, v) {
    if (v == null) return "–";
    if (k.schluessel === "halte") return gross(v);
    return zahl(v, 1) + (k.einheit ? (k.einheit === "%" ? " %" : " " + k.einheit) : "");
  }
  // Farbe eines Werts: Pünktlichkeit nach festen Stufen der Normalansicht, sonst neutral
  function farbe(k, v) {
    if (v == null || k.schluessel !== "puenktlichkeit") return "var(--tinte)";
    return v >= App.ansicht.gut_ab ? "var(--gut)" : v >= App.ansicht.mittel_ab ? "var(--mittel)" : "var(--schlecht)";
  }

  function listenAnfrage() {
    return vz().listen.map(d => {
      const stufen = dim(d)?.werte === "stufen"; // Gattung, Tageszeit, Wochentag …: alle Werte holen
      const l = listen[d] || (listen[d] = { anzahl: stufen ? vz().liste_max : vz().liste_anzahl, reihenfolge: stufen ? "meiste" : "schlechteste", suche: "" });
      return { dimension: d, anzahl: l.anzahl, reihenfolge: l.reihenfolge, suche: l.suche };
    });
  }
  async function lade() {
    const a = App.a, meine = ++nr;
    if (steuerung) steuerung.abort();
    steuerung = new AbortController();
    $("s-erkunden").classList.add("laed");
    try {
      const d = await App.hole("/erkunden/abfrage", { kennzahl: a.kennzahl, toleranz_min: a.toleranz, von: a.von, bis: a.bis, filter: a.filter, verlauf: true, kacheln: KENNZAHLEN, listen: listenAnfrage() },
        { grund: "Kennzahlen und Listen werden berechnet …", signal: steuerung.signal });
      if (meine !== nr) return;
      antwort = d;
      App.zeigeFehler("");
      zeichne();
    } catch (e) {
      if (e.name !== "AbortError" && meine === nr) App.zeigeFehler(e.message);
    } finally { if (meine === nr) $("s-erkunden").classList.remove("laed"); }
    ladeKarte();
    ladeGleis(meine);
  }

  // ---------- Gleiswechsel ----------
  async function ladeGleis(meine) {
    const a = App.a, ort = a.filter.find(f => f.dimension === "bahnhof" && f.operator === "ist" && f.werte.length === 1);
    $("erkGleis").classList.add("laed");
    try {
      const g = await App.hole("/muster/gleiswechsel", { von: a.von, bis: a.bis, bahnhof: ort ? ort.werte[0] : "" }, { grund: "Gleiswechsel werden ausgewertet …" });
      if (meine !== nr) return;
      zeichneGleis(g);
    } catch (e) {
      if (meine === nr) { $("gleisSatz").textContent = e.message; $("gleisStunden").innerHTML = ""; $("gleisBahnhoefe").innerHTML = ""; }
    } finally { if (meine === nr) $("erkGleis").classList.remove("laed"); }
  }
  function zeichneGleis(g) {
    const zeit = App.zeitraumText(App.a.von, App.a.bis);
    $("gleisSatz").textContent = g.gefunden ? `${zeit}${g.bahnhof ? ` in ${g.bahnhof}` : ""} hielten ${zahl(g.prozent, 1)} % der Züge an einem anderen Gleis als geplant (${gross(g.wechsel)} von ${gross(g.halte)} Halten).` : g.hinweis;
    const max = Math.max(1, ...g.stunden.map(s => s.prozent));
    const je = new Map(g.stunden.map(s => [s.stunde, s]));
    $("gleisStunden").innerHTML = g.gefunden ? Array.from({ length: 24 }, (_, h) => {
      const s = je.get(h);
      return `<div title="${String(h).padStart(2, "0")}–${String(h + 1).padStart(2, "0")} Uhr: ${s ? `${zahl(s.prozent, 1)} % (${gross(s.wechsel)} von ${gross(s.halte)})` : "keine Halte"}"><span style="height:${s ? Math.max(2, s.prozent / max * 100) : 0}%"></span></div>`;
    }).join("") : "";
    const liste = g.bahnhoefe || [];
    $("gleisListeKopf").hidden = !liste.length;
    $("gleisBahnhoefe").innerHTML = liste.map(b => `<li title="${esc(b.bahnhof)}: ${gross(b.wechsel)} von ${gross(b.halte)} Halten"><span>${esc(b.bahnhof)}</span><b>${zahl(b.prozent, 1)} %</b></li>`).join("");
    $("gleisHinweis").textContent = g.gefunden ? g.hinweis + (liste.length ? ` Die Liste nennt Bahnhöfe ab ${zahl(g.min_halte)} Halten.` : "") : "";
  }
  function zeichne() {
    const a = antwort, k = kz(App.a.kennzahl);
    const reihe = [...KENNZAHLEN, App.a.kennzahl].filter((s, i, l) => l.indexOf(s) === i);
    $("kennzahlen").innerHTML = reihe.map(s => a.kacheln.find(x => x.kennzahl === s)).filter(Boolean).map(x => {
      const kk = kz(x.kennzahl), an = x.kennzahl === App.a.kennzahl;
      return `<button type="button" role="radio" aria-checked="${an}" data-k="${x.kennzahl}" title="${esc(kk.erklaerung)}"><span>${esc(kk.name)}${kk.schluessel === "puenktlichkeit" ? ` (≤ ${a.toleranz_min} min)` : ""}</span><b style="color:${farbe(kk, x.wert)}">${wertText(kk, x.wert)}</b></button>`;
    }).join("");
    $("kernsatz").textContent = a.kernsatz;
    $("erkHinweise").textContent = (a.hinweise || []).join(" ");
    zeichneVerlauf(a, k);
    zeichneListen(a, k);
  }

  function zeichneVerlauf(a, k) {
    const v = a.verlauf || [];
    $("verlaufTitel").textContent = `${k.name} je ${a.verlauf_stufe === "stunde" ? "Stunde" : "Tag"}`;
    if (!v.length) { $("verlauf").innerHTML = '<p class="klein leise">Keine Halte im Zeitraum.</p>'; return; }
    const werte = v.map(p => p.kennzahl ?? 0), prozent = k.einheit === "%";
    const oben = prozent ? 100 : Math.max(...werte) * 1.1 || 1;
    const unten = prozent ? Math.max(0, Math.floor((Math.min(...werte.filter(x => x > 0)) - 5) / 10) * 10) : 0;
    const B = 1000, H = 150, rand = 22, breite = (B - 40) / v.length;
    const y = w => H - rand - (Math.max(w, unten) - unten) / (oben - unten) * (H - rand - 8);
    const tag = s => new Date(s.slice(0, 10) + "T12:00:00").toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" });
    const jede = Math.max(1, Math.ceil(v.length / 12));
    const saeulen = v.map((p, i) => {
      const x = 40 + i * breite, wy = y(p.kennzahl ?? unten);
      const titel = `${a.verlauf_stufe === "stunde" ? p.wert + " Uhr" : tag(p.wert)}: ${wertText(k, p.kennzahl)} (${gross(p.halte)} Halte)`;
      const beschr = i % jede ? "" : a.verlauf_stufe === "stunde" ? (p.wert.endsWith(" 00") ? tag(p.wert) : p.wert.slice(11) + " Uhr") : tag(p.wert);
      const f = p.wenig_daten ? "var(--linie-2)" : k.schluessel === "puenktlichkeit" ? farbe(k, p.kennzahl) : "var(--tinte-2)";
      return `<rect data-tag="${esc(p.wert.slice(0, 10))}" x="${x + 1}" y="${wy}" width="${Math.max(breite - 2, 1)}" height="${H - rand - wy}" rx="1.5" fill="${f}"><title>${esc(titel)}</title></rect>` +
        (beschr && breite * jede > 60 ? `<text x="${x + breite / 2}" y="${H - 6}" text-anchor="middle" font-size="11" fill="var(--tinte-3)">${esc(beschr)}</text>` : "");
    }).join("");
    const raster = [unten, (unten + oben) / 2, oben].map(w => `<line x1="40" x2="${B}" y1="${y(w)}" y2="${y(w)}" stroke="var(--linie)"/><text x="34" y="${y(w) + 4}" text-anchor="end" font-size="11" fill="var(--tinte-3)">${zahl(w, prozent ? 0 : 1)}</text>`).join("");
    $("verlauf").innerHTML = `<svg viewBox="0 0 ${B} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(k.name)} im Verlauf">${raster}${saeulen}</svg>`;
  }

  function zeichneListen(a, k) {
    $("listen").innerHTML = a.listen.map(l => {
      const d = dim(l.dimension), cfg = listen[l.dimension];
      const max = Math.max(1, ...l.eintraege.map(x => k.schluessel === "halte" ? x.halte : (x.kennzahl ?? 0)));
      const ist = filterWerte(l.dimension, "ist"), nicht = filterWerte(l.dimension, "ist_nicht");
      let eintraege = l.eintraege;
      if (cfg.reihenfolge === "meiste" && d.werte === "stufen" && d.stufen) eintraege = [...eintraege].sort((x, y) => d.stufen.indexOf(x.wert) - d.stufen.indexOf(y.wert));
      const zeilen = eintraege.map(x => {
        const w = k.schluessel === "halte" ? x.halte : x.kennzahl;
        const breite = w == null ? 0 : k.einheit === "%" && k.schluessel !== "halte" ? w : w / max * 100;
        const kl = [x.wenig_daten ? "wenig" : "", ist.includes(x.wert) ? "gewaehlt" : "", nicht.includes(x.wert) ? "ausgeschlossen" : ""].join(" ");
        const balken = k.schluessel === "puenktlichkeit" && x.kennzahl != null ? farbe(k, x.kennzahl) : "var(--tinte-3)";
        return `<div class="eintrag ${kl}" data-w="${esc(x.wert)}" title="${esc(x.wert)}: ${wertText(k, x.kennzahl)} · ${gross(x.halte)} Halte${x.wenig_daten ? ` · weniger als ${vz().mindestfahrten} mit Echtzeit` : ""}">` +
          `<div class="balken" style="width:${Math.max(0, Math.min(100, breite))}%;background:${balken}"></div>` +
          `<span>${esc(x.wert)}${x.treffer ? `<span class="zusatz">hält in ${esc(x.treffer)}</span>` : ""}${x.zusatz ? `<span class="zusatz">${esc(x.zusatz)}</span>` : ""}</span><span class="z">${k.schluessel === "halte" ? gross(x.halte) : wertText(k, x.kennzahl)}</span></div>`;
      }).join("") || '<p class="klein leise">Keine Werte in der Auswahl.</p>';
      const mehr = l.werte > l.eintraege.length && cfg.anzahl < vz().liste_max ? `<button class="mehr" type="button" data-mehr="${esc(l.dimension)}">${zahl(Math.min(l.werte, vz().liste_max) - l.eintraege.length)} weitere zeigen</button>` : "";
      return `<section class="liste" data-d="${esc(l.dimension)}"><div class="liste-kopf"><h2 title="${esc(d.erklaerung)}">${esc(d.name)}<span>${zahl(l.werte)} Werte</span></h2></div>` +
        `<div class="liste-werkzeug"><input type="search" placeholder="${esc(d.suche_hinweis || "Suchen")}" value="${esc(cfg.suche)}" aria-label="${esc(d.name)} suchen">` +
        `<select aria-label="Reihenfolge"><option value="schlechteste"${cfg.reihenfolge === "schlechteste" ? " selected" : ""}>schlechteste</option><option value="beste"${cfg.reihenfolge === "beste" ? " selected" : ""}>beste</option><option value="meiste"${cfg.reihenfolge === "meiste" ? " selected" : ""}>meiste Halte</option></select>` +
        `<button class="knopf" type="button" data-csv="${esc(l.dimension)}" title="Als CSV herunterladen">CSV</button></div>${zeilen}${mehr}</section>`;
    }).join("");
    const fokus = listen.fokus;
    if (fokus) { const i = document.querySelector(`.liste[data-d="${fokus}"] input`); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
  }

  // ---------- Karte: Bahnhöfe nach Kennzahl ----------
  function bild() {
    const k = kz(App.a.kennzahl), b = kartenDaten.bahnhoefe, an = App.ansicht;
    const werte = b.map(x => x.kennzahl).filter(x => x != null).sort((x, y) => x - y);
    const q = p => werte.length ? werte[Math.floor(p * (werte.length - 1))] : 0;
    const stufen = k.schluessel === "puenktlichkeit" ? null : [q(0.25), q(0.5), q(0.75)];
    const farbeVon = v => {
      if (v == null) return FARBEN.leer;
      if (!stufen) return v >= an.gut_ab ? FARBEN.gut : v >= an.mittel_ab ? FARBEN.mittelGelb : FARBEN.schlecht;
      const rang = v <= stufen[0] ? 0 : v <= stufen[1] ? 1 : v <= stufen[2] ? 2 : 3;
      return [FARBEN.gut, FARBEN.gutMitte, FARBEN.mitte, FARBEN.schlecht][k.hoeher_besser ? 3 - rang : rang];
    };
    const maxHalte = Math.max(1, ...b.map(x => x.halte));
    return {
      geo: { type: "FeatureCollection", features: b.map(x => ({ type: "Feature", geometry: { type: "Point", coordinates: [x.lon, x.lat] },
        properties: { name: x.name, farbe: farbeVon(x.kennzahl), r: 2 + 9 * Math.sqrt(x.halte / maxHalte), text: `${k.name}: ${wertText(k, x.kennzahl)} · ${gross(x.halte)} Halte` } })) },
      legende: stufen
        ? [[FARBEN.gut, k.hoeher_besser ? "bestes Viertel" : "kleinstes Viertel"], [FARBEN.mitte, "Mitte"], [FARBEN.schlecht, k.hoeher_besser ? "schlechtestes Viertel" : "größtes Viertel"]]
        : [[FARBEN.gut, `ab ${an.gut_ab} %`], [FARBEN.mittelGelb, `${an.mittel_ab} bis ${an.gut_ab} %`], [FARBEN.schlecht, `unter ${an.mittel_ab} %`]],
      hinweis: `Farbe: ${k.name}. Größe: Zahl der Halte. ${zahl(b.length)} Bahnhöfe${b.length >= kartenDaten.grenze ? " (die mit den meisten Halten)" : ""}. Ein Klick filtert, mit Umschalt schließt er aus.`,
    };
  }
  async function ladeKarte() {
    const a = App.a, meine = ++kartenNr;
    try {
      const d = await App.hole("/erkunden/karte", { kennzahl: a.kennzahl, toleranz_min: a.toleranz, von: a.von, bis: a.bis, filter: a.filter }, { grund: "Die Bahnhöfe der Auswahl werden berechnet …" });
      if (meine !== kartenNr) return;
      kartenDaten = d;
      zeichneKarte();
    } catch (e) { if (meine === kartenNr) App.zeigeFehler(e.message); }
  }
  function zeichneKarte() {
    if (!kartenDaten) return;
    const b = bild();
    Karte.setzeDaten("erkunden", b.geo);
    if (Karte.sicht === "erkunden") $("legende").innerHTML = b.legende.map(([f, t]) => `<i class="punkt" style="background:${f}"></i><span>${esc(t)}</span>`).join("") + `<span class="lang">${esc(b.hinweis)}</span>`;
  }
  Karte.ebenen("erkunden", {
    ids: ["erkunden"],
    anlegen(map, d) {
      if (map.getSource("erkunden")) return;
      map.addSource("erkunden", { type: "geojson", data: d.erkunden || Karte.leer });
      map.addLayer({ id: "erkunden", type: "circle", source: "erkunden", paint: {
        "circle-color": ["get", "farbe"], "circle-opacity": 0.88, "circle-stroke-color": App.a.experte ? "rgba(9, 11, 14, .6)" : "#ffffff", "circle-stroke-width": 0.6,
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 5, ["*", 0.6, ["get", "r"]], 11, ["*", 2.2, ["get", "r"]]] } });
    },
  });
  Karte.zeiger(["erkunden"]);
  Karte.beiKlick("erkunden", e => {
    const f = Karte.map.queryRenderedFeatures(e.point, { layers: ["erkunden"] })[0];
    if (f) App.schalteFilter("bahnhof", f.properties.name, e.originalEvent.shiftKey ? "ist_nicht" : "ist");
  });

  function start() {
    $("kennzahlen").addEventListener("click", e => { const b = e.target.closest("[data-k]"); if (b) App.setze({ kennzahl: b.dataset.k }); });
    $("verlauf").addEventListener("click", e => { const r = e.target.closest("rect[data-tag]"); if (r) App.setze({ von: r.dataset.tag, bis: r.dataset.tag }); });
    $("listen").addEventListener("click", e => {
      const liste = e.target.closest(".liste");
      if (!liste) return;
      const d = liste.dataset.d, zeile = e.target.closest(".eintrag");
      if (zeile) { App.schalteFilter(d, zeile.dataset.w, e.shiftKey || e.altKey ? "ist_nicht" : "ist"); return; }
      if (e.target.dataset.mehr) { listen[d].anzahl = Math.min(vz().liste_max, listen[d].anzahl + vz().liste_anzahl * 3); lade(); return; }
      if (e.target.dataset.csv) {
        const l = antwort.listen.find(x => x.dimension === d), k = kz(App.a.kennzahl);
        const zeilen = [[dim(d).name, k.name + (k.einheit ? " (" + k.einheit + ")" : ""), "Halte", "Halte mit Echtzeit"], ...l.eintraege.map(x => [x.wert, x.kennzahl ?? "", x.halte, x.mit_echtzeit])];
        const text = zeilen.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(";")).join("\r\n");
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob(["﻿" + text], { type: "text/csv;charset=utf-8" }));
        a.download = `fahrtenschreiber-${d}-${App.a.von}-${App.a.bis}.csv`; a.click(); URL.revokeObjectURL(a.href);
      }
    });
    $("listen").addEventListener("change", e => { const liste = e.target.closest(".liste"); if (liste && e.target.tagName === "SELECT") { listen[liste.dataset.d].reihenfolge = e.target.value; lade(); } });
    let suchzeit = 0;
    $("listen").addEventListener("input", e => {
      const liste = e.target.closest(".liste");
      if (!liste || e.target.tagName !== "INPUT") return;
      listen[liste.dataset.d].suche = e.target.value; listen.fokus = liste.dataset.d;
      clearTimeout(suchzeit); suchzeit = setTimeout(lade, App.ansicht.suche_verzug_ms);
    });
    App.beiModus(() => { const m = Karte.map; if (m && FS.stilBereit(m) && m.getLayer("erkunden")) m.setPaintProperty("erkunden", "circle-stroke-color", App.a.experte ? "rgba(9, 11, 14, .6)" : "#ffffff"); });
  }
  App.modul("erkunden", { start, lade, zeige: zeichneKarte, verlasse() { listen.fokus = null; } });
})();
