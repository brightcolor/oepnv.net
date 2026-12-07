// Sicht „Abfrage“: eine Frage als Satz („Pünktlichkeit je Linie, nur wenn …“). Zeitraum, Toleranz, Kennzahl und
// Bedingungen sind die der gemeinsamen Auswahl; dazu kommen die Dimensionen, nach denen aufgeteilt wird.
// Der Reiter Pivot dreht dieselbe Auswahl frei in Perspective.
"use strict";
(() => {
  const { $, esc } = FS;
  const zahl = (v, s = 1) => v == null ? "–" : Number(v).toLocaleString("de-DE", { maximumFractionDigits: s });
  const KREUZ = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3L3 9"/></svg>';
  const vz = () => App.vz;
  const kz = s => vz().kennzahlen.find(k => k.schluessel === s);
  const dimInfo = s => vz().dimensionen.find(d => d.schluessel === s) || { name: s };
  const wertKurz = w => w.length === 0 ? "bitte wählen" : w.length <= 2 ? w.join(", ") : `${w.slice(0, 2).join(", ")} und ${w.length - 2} weitere`;
  let offen = [], antwort = null, vorlage = null, nr = 0;
  const frage = () => App.a.m.frage || (App.a.m.frage = { dimensionen: [] });

  // ---------- Satz ----------
  function zeichneSatz() {
    const f = frage(), k = kz(App.a.kennzahl), filter = App.a.filter;
    const teile = [`<button class="baustein" type="button" data-art="kennzahl">${esc(k ? k.name : App.a.kennzahl)}</button>`];
    teile.push(f.dimensionen.length
      ? "je " + f.dimensionen.map((d, i) => `<button class="baustein" type="button" data-art="dimension" data-i="${i}">${esc(dimInfo(d).name)}<span class="weg" data-weg="dimension" data-i="${i}" role="button" aria-label="${esc(dimInfo(d).name)} entfernen">${KREUZ}</span></button>`).join(" und ")
      : '<span class="leise">insgesamt</span>');
    if (f.dimensionen.length < (vz().max_dimensionen || 3)) teile.push('<button class="plus" type="button" data-art="neueDimension">+ aufteilen nach</button>');
    const bed = [...filter.map((fl, i) => ({ fl, i, offen: false })), ...offen.map((fl, i) => ({ fl, i, offen: true }))];
    if (bed.length) teile.push("<br>nur wenn " + bed.map(({ fl, i, offen: o }) =>
      `${esc(dimInfo(fl.dimension).name)} ${fl.operator === "ist_nicht" ? "nicht" : ""} <button class="baustein${o ? " offen" : ""}" type="button" data-art="filter" data-i="${i}" data-offen="${o ? 1 : 0}">${esc(wertKurz(fl.werte))}<span class="weg" data-weg="filter" data-i="${i}" data-offen="${o ? 1 : 0}" role="button" aria-label="Bedingung entfernen">${KREUZ}</span></button>`).join(" und "));
    teile.push('<button class="plus" type="button" data-art="neuerFilter">+ Bedingung</button>');
    $("frageSatz").innerHTML = teile.join(" ");
    $("frageHinweis").textContent = `${App.zeitraumText(App.a.von, App.a.bis)}${App.a.kennzahl === "puenktlichkeit" ? `, pünktlich bis ${App.a.toleranz} min` : ""}. Zeitraum und Toleranz stehen links in der Auswahl.`;
  }

  function klickSatz(e) {
    const weg = e.target.closest("[data-weg]");
    if (weg) {
      e.stopPropagation();
      const i = +weg.dataset.i;
      if (weg.dataset.weg === "dimension") { frage().dimensionen.splice(i, 1); App.merke({}); zeichneSatz(); return; }
      if (weg.dataset.offen === "1") { offen.splice(i, 1); zeichneSatz(); return; }
      App.setze({ filter: App.a.filter.filter((_, j) => j !== i) });
      return;
    }
    const b = e.target.closest("[data-art]");
    if (!b) return;
    const i = +b.dataset.i, f = frage();
    if (b.dataset.art === "kennzahl") waehle("Kennzahl", "Was soll gezählt werden?", vz().kennzahlen.map(k => ({ wert: k.schluessel, text: k.name, hinweis: k.erklaerung })), [App.a.kennzahl], false, w => App.setze({ kennzahl: w[0] }));
    if (b.dataset.art === "dimension" || b.dataset.art === "neueDimension") {
      const frei = vz().dimensionen.filter(d => !f.dimensionen.includes(d.schluessel) || f.dimensionen[i] === d.schluessel);
      waehle("Aufteilen nach", "Jede Stufe bekommt eine eigene Zeile oder Spalte.", frei.map(d => ({ wert: d.schluessel, text: d.name, hinweis: d.erklaerung })),
        b.dataset.art === "dimension" ? [f.dimensionen[i]] : [], false, w => { if (b.dataset.art === "dimension") f.dimensionen[i] = w[0]; else f.dimensionen.push(w[0]); App.merke({}); zeichneSatz(); });
    }
    if (b.dataset.art === "neuerFilter") waehle("Bedingung", "Nur Halte, bei denen …", vz().dimensionen.map(d => ({ wert: d.schluessel, text: d.name, hinweis: d.erklaerung })), [], false,
      w => { offen.push({ dimension: w[0], operator: "ist", werte: [] }); zeichneSatz(); waehleWerte(offen.length - 1, true); });
    if (b.dataset.art === "filter") waehleWerte(i, b.dataset.offen === "1");
  }

  function waehleWerte(i, ausOffen) {
    const fl = ausOffen ? offen[i] : App.a.filter[i], d = dimInfo(fl.dimension);
    const andere = App.a.filter.filter((x, j) => ausOffen || j !== i);
    const text = "Einen oder mehrere Werte wählen. Die Zahl nennt die Halte im gewählten Zeitraum" + (andere.length ? ", passend zu den übrigen Bedingungen." : ".");
    waehle(d.name, text, null, fl.werte, true, w => {
      if (ausOffen) { offen.splice(i, 1); App.setze({ filter: [...App.a.filter, { ...fl, werte: w }] }); }
      else App.setze({ filter: App.a.filter.map((x, j) => j === i ? { ...x, werte: w } : x) });
    }, fl.dimension, andere);
  }

  // ---------- Auswahlfenster ----------
  const wahl = { fertig: null, gewaehlt: new Set(), fest: null, mehrfach: false, dimension: null, filter: [], zeit: 0 };
  function waehle(titel, text, liste, gewaehlt, mehrfach, fertig, dimension, filter = []) {
    $("wahlTitel").textContent = titel; $("wahlText").textContent = text;
    Object.assign(wahl, { fertig, gewaehlt: new Set(gewaehlt), fest: liste, mehrfach, dimension: dimension || null, filter });
    $("wahlSuche").value = "";
    $("wahlSuche").placeholder = (dimension && dimInfo(dimension).suche_hinweis) || "Suchen";
    zeigeWahl("");
    $("wahl").showModal();
    $("wahlSuche").focus();
  }
  async function zeigeWahl(suche) {
    let liste = wahl.fest;
    if (!liste) {
      $("wahlListe").innerHTML = '<p class="klein leise">Die Werte werden gesucht …</p>';
      try {
        const d = await App.hole("/editor/werte", { dimension: wahl.dimension, suche, frage: { kennzahl: App.a.kennzahl, von: App.a.von, bis: App.a.bis, filter: wahl.filter } }, { grund: "Die Werte werden gesucht …" });
        liste = d.werte.map(w => ({ wert: w.wert, text: w.wert, zahl: w.halte, zusatz: [w.treffer ? "hält in " + w.treffer : "", w.zusatz].filter(Boolean).join(" · ") }));
      } catch (e) { $("wahlListe").innerHTML = `<p class="fehler" style="padding:8px 0;border:0">${esc(e.message)}</p>`; return; }
    } else if (suche) liste = liste.filter(x => x.text.toLowerCase().includes(suche.toLowerCase()));
    for (const w of wahl.gewaehlt) if (!liste.some(x => x.wert === w)) liste = [{ wert: w, text: w }, ...liste];
    const typ = wahl.mehrfach ? "checkbox" : "radio";
    $("wahlListe").innerHTML = liste.length ? liste.map(x => `<label title="${esc(x.hinweis || "")}"><input type="${typ}" name="wahl" value="${esc(x.wert)}"${wahl.gewaehlt.has(x.wert) ? " checked" : ""}><span>${esc(x.text)}${x.zusatz ? `<small>${esc(x.zusatz)}</small>` : ""}</span>${x.zahl ? `<span class="n">${zahl(x.zahl, 0)} Halte</span>` : "<span></span>"}</label>`).join("")
      : '<p class="klein leise">Nichts gefunden. Anders schreiben oder weniger Buchstaben eingeben.</p>';
  }

  // ---------- Vorlagen ----------
  function zeichneVorlagen() {
    $("vorlagen").innerHTML = vz().vorlagen.map(v => `<button class="vorlage" type="button" data-v="${esc(v.schluessel)}" aria-pressed="${vorlage === v.schluessel}"><b>${esc(v.titel)}</b><span>${esc(v.beispiel)}</span></button>`).join("");
  }
  function nimmVorlage(v) {
    vorlage = v.schluessel;
    App.a.m.frage = { dimensionen: [...(v.frage.dimensionen || [])] };
    // Bedingungen der Vorlage kommen zur Auswahl dazu; ohne Wert warten sie im Satz auf eine Wahl
    const neu = (v.frage.filter || []).filter(f => f.werte && f.werte.length);
    offen = (v.frage.filter || []).filter(f => !f.werte || !f.werte.length).map(f => ({ ...f, werte: [] }));
    const filter = [...App.a.filter.filter(f => !neu.some(n => n.dimension === f.dimension)), ...neu];
    App.setze({ kennzahl: v.frage.kennzahl || App.a.kennzahl, filter });
    zeichneVorlagen(); zeichneSatz();
    if (offen.length) waehleWerte(0, true);
  }

  // ---------- Fragen und Antwort ----------
  async function fragen() {
    if (offen.length) { App.zeigeFehler(`Für „${dimInfo(offen[0].dimension).name}“ fehlt noch ein Wert. Auf den gestrichelten Baustein klicken und einen Wert wählen.`); return; }
    const a = App.a, f = { kennzahl: a.kennzahl, toleranz_min: a.kennzahl === "puenktlichkeit" ? a.toleranz : 0, dimensionen: frage().dimensionen, filter: a.filter, von: a.von, bis: a.bis };
    const meine = ++nr;
    App.zeigeFehler("");
    App.merke({ fragen: 1 });
    $("fragen").disabled = true;
    $("antwort").hidden = false;
    $("antwortSatz").textContent = "Die Antwort wird berechnet …";
    try {
      const d = await App.hole("/editor/abfrage", f, { grund: "Die Frage wird berechnet …" });
      if (meine !== nr) return;
      antwort = d;
      zeichneAntwort();
    } catch (e) {
      if (meine === nr) { $("antwort").hidden = true; App.zeigeFehler(e.message); }
    } finally { if (meine === nr) $("fragen").disabled = false; }
  }
  // Farbe: grün gut, rot schlecht, je nach Richtung der Kennzahl
  function farbe(wert, min, max, hoeherBesser) {
    if (wert == null || max === min) return "transparent";
    let t = (wert - min) / (max - min);
    if (!hoeherBesser) t = 1 - t;
    return t >= 0.5 ? `color-mix(in srgb, var(--gut) ${Math.round(((t - 0.5) * 1.2 + 0.08) * 100)}%, transparent)` : `color-mix(in srgb, var(--schlecht) ${Math.round(((0.5 - t) * 1.2 + 0.08) * 100)}%, transparent)`;
  }
  function sortiere(werte, d, zellen, index) {
    if (d.sortierung === "stufen" && d.stufen) return [...werte].sort((a, b) => d.stufen.indexOf(a) - d.stufen.indexOf(b));
    if (d.sortierung === "anzahl") {
      const n = new Map();
      for (const z of zellen) n.set(z.stufen[index], (n.get(z.stufen[index]) || 0) + z.halte);
      return [...werte].sort((a, b) => n.get(b) - n.get(a));
    }
    return [...werte].sort((a, b) => a.localeCompare(b, "de", { numeric: true }));
  }
  function waermeTabelle(zellen, dims, k, min, max) {
    const zeilen = sortiere([...new Set(zellen.map(z => z.stufen[0]))], dims[0], zellen, 0);
    const spalten = sortiere([...new Set(zellen.map(z => z.stufen[1]))], dims[1], zellen, 1);
    const finde = new Map(zellen.map(z => [z.stufen[0] + "\u0000" + z.stufen[1], z]));
    let h = `<table><thead><tr><th>${esc(dims[0].name)} \\ ${esc(dims[1].name)}</th>${spalten.map(s => `<th>${esc(s)}</th>`).join("")}</tr></thead><tbody>`;
    for (const r of zeilen) {
      h += `<tr><th>${esc(r)}</th>`;
      for (const s of spalten) {
        const z = finde.get(r + "\u0000" + s);
        if (!z) { h += "<td></td>"; continue; }
        h += `<td class="zahl${z.wenig_daten ? " wenig" : ""}" style="background:${z.wenig_daten ? "transparent" : farbe(z.wert, min, max, k.hoeher_besser)}" title="${esc(r)} · ${esc(s)}: ${zahl(z.wert)} ${esc(k.einheit)}, ${zahl(z.halte, 0)} Halte, davon ${zahl(z.mit_echtzeit, 0)} mit Echtzeit">${zahl(z.wert)}</td>`;
      }
      h += "</tr>";
    }
    return h + "</tbody></table>";
  }
  function flacheTabelle(zellen, dims, k, min, max) {
    const ordnung = dims.map((d, i) => sortiere([...new Set(zellen.map(z => z.stufen[i]))], d, zellen, i));
    const rang = ordnung.map(o => new Map(o.map((w, j) => [w, j])));
    const zeilen = [...zellen].sort((x, y) => { for (let i = 0; i < dims.length; i++) { const d = rang[i].get(x.stufen[i]) - rang[i].get(y.stufen[i]); if (d) return d; } return 0; });
    let h = `<table><thead><tr>${dims.map(x => `<th>${esc(x.name)}</th>`).join("")}<th>${esc(k.name)}</th><th>Halte</th></tr></thead><tbody>`;
    for (const z of zeilen) h += `<tr>${z.stufen.map(s => `<td>${esc(s)}</td>`).join("")}<td class="zahl${z.wenig_daten ? " wenig" : ""}" style="background:${z.wenig_daten ? "transparent" : farbe(z.wert, min, max, k.hoeher_besser)}">${zahl(z.wert)} ${esc(k.einheit)}</td><td class="zahl">${zahl(z.halte, 0)}</td></tr>`;
    return h + "</tbody></table>";
  }
  function zeichneAntwort() {
    const a = antwort, k = a.kennzahl, dims = a.dimensionen || [];
    $("antwortSatz").textContent = a.kernsatz;
    $("antwortHinweise").innerHTML = (a.hinweise || []).map(h => `<li>${esc(h)}</li>`).join("");
    const g = a.gesamt;
    $("antwortWerte").innerHTML = g ? `<div><dt>${esc(k.name)} insgesamt</dt><dd>${zahl(g.wert)}<small>${esc(k.einheit)}</small></dd></div><div><dt>Halte</dt><dd>${zahl(g.halte, 0)}</dd></div><div><dt>mit Echtzeit</dt><dd>${zahl(g.halte ? g.mit_echtzeit / g.halte * 100 : null)}<small>%</small></dd></div>` : "";
    const gute = a.zellen.filter(z => !z.wenig_daten && z.wert != null).map(z => z.wert);
    const min = Math.min(...gute), max = Math.max(...gute);
    let d = "";
    if (dims.length === 1) {
      const ordnung = sortiere(a.zellen.map(z => z.stufen[0]), dims[0], a.zellen, 0);
      const spitze = Math.max(...a.zellen.map(z => z.wert || 0), 0) || 1;
      d = `<div class="saeulen">` + ordnung.map(s => {
        const z = a.zellen.find(x => x.stufen[0] === s);
        const breite = Math.max(0, (z.wert || 0) / spitze * 100);
        return `<div>${esc(s)}</div><div class="bahn"><div class="wert" style="width:${breite}%;background:${z.wenig_daten ? "var(--linie-2)" : farbe(z.wert, min, max, k.hoeher_besser).replace(/\d+%, transparent/, "85%, transparent")}"></div></div><div class="zahl" title="${zahl(z.halte, 0)} Halte">${zahl(z.wert)} ${esc(k.einheit)} <span class="leise">${zahl(z.halte, 0)}</span></div>`;
      }).join("") + `</div>`;
    } else if (dims.length === 2) d = waermeTabelle(a.zellen, dims, k, min, max);
    else if (dims.length === 3) {
      const gruppen = sortiere([...new Set(a.zellen.map(z => z.stufen[2]))], dims[2], a.zellen, 2);
      d = gruppen.map(gr => `<h3 class="klein" style="margin:14px 0 6px">${esc(dims[2].name)}: ${esc(gr)}</h3>${waermeTabelle(a.zellen.filter(z => z.stufen[2] === gr), dims, k, min, max)}`).join("");
    } else if (dims.length > 3) d = flacheTabelle(a.zellen, dims, k, min, max);
    if (dims.length && a.zellen.length) d += `<p class="quelle">Schraffiert: weniger als ${zahl(vz().mindestfahrten, 0)} Halte mit Echtzeit. Die kleine Zahl nennt die Halte.</p>`;
    $("diagramm").innerHTML = d;
    const tag = s => s ? new Date(s + "T12:00:00").toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) : "";
    $("rechnung").innerHTML = `<p><b>${esc(k.name)}:</b> ${esc(k.erklaerung)}</p>` + (k.schluessel === "puenktlichkeit" ? `<p>Toleranz: ${esc(a.toleranz_min)} min.</p>` : "") +
      dims.map(x => `<p><b>${esc(x.name)}:</b> ${esc(x.erklaerung)}</p>`).join("") +
      `<p>Zeitraum: ${esc(tag(a.von))} bis ${esc(tag(a.bis))}. Grundlage ist die Aufzeichnung der Echtzeit (DELFI, gtfs.de) mit dem Fahrplan; jede Zeile ist ein Halt einer Fahrt. Ausgefallene und ausgelassene Halte zählen als unpünktlich. Fahrten ohne Echtzeit zählen nur beim Anteil mit Echtzeit und bei der Zahl der Halte.</p>`;
    $("json").textContent = JSON.stringify(a.frage, null, 2);
    $("sql").textContent = a.sql;
  }

  // ---------- Pivot ----------
  let perspektive = null, pivotGeladen = false;
  const pivot = () => App.a.m.pivot || (App.a.m.pivot = { dimensionen: ["tag", "gattung"], teil: "frage" });
  function zeigeTeil(t) {
    pivot().teil = t; App.merke({});
    for (const b of document.querySelectorAll("#s-abfrage .reiter button")) b.setAttribute("aria-selected", String(b.dataset.teil === t));
    $("teil-frage").hidden = t !== "frage"; $("teil-pivot").hidden = t !== "pivot";
    if (t === "pivot") zeichnePivotWahl();
  }
  function zeichnePivotWahl() {
    $("pivotwahl").innerHTML = vz().pivot_dimensionen.map(d => `<label><input type="checkbox" value="${esc(d)}"${pivot().dimensionen.includes(d) ? " checked" : ""}> ${esc(dimInfo(d).name)}</label>`).join("");
    if (pivotGeladen) $("pivotStand").textContent = "Auswahl geändert: „Pivot laden“ holt die neuen Zahlen.";
  }
  async function ladePerspective() {
    if (perspektive) return perspektive;
    const url = p => vz().perspective_url.replace("{paket}", p);
    for (const css of [url("viewer") + "/dist/css/themes.css", url("viewer") + "/dist/css/intl/de.css"]) {
      const l = document.createElement("link"); l.rel = "stylesheet"; l.href = css; document.head.appendChild(l);
    }
    try {
      await import(url("viewer") + "/dist/cdn/perspective-viewer.js");
      await Promise.all([import(url("viewer-datagrid") + "/dist/cdn/perspective-viewer-datagrid.js"), import(url("viewer-charts") + "/dist/cdn/perspective-viewer-charts.js")]);
      const modul = await import(url("client") + "/dist/cdn/perspective.js");
      perspektive = await modul.default.worker();
      return perspektive;
    } catch (e) {
      console.error("Perspective", e);
      throw new Error("Der Pivot ließ sich nicht laden (Perspective vom CDN). Internetverbindung prüfen und erneut versuchen; Einzelheiten stehen in der Browser-Konsole.");
    }
  }
  async function ladePivot(aufgeklappt) {
    const p = pivot(), a = App.a;
    if (!p.dimensionen.length) { App.zeigeFehler("Für den Pivot mindestens eine Dimension wählen."); return; }
    $("pivotStand").textContent = "Die Zahlen werden geladen …";
    try {
      const [csv, worker] = await Promise.all([
        App.hole("/erkunden/pivot", { toleranz_min: a.toleranz, von: a.von, bis: a.bis, filter: a.filter, dimensionen: p.dimensionen }, { grund: "Die Zahlen für den Pivot werden geladen …" }),
        ladePerspective()]);
      const tabelle = await worker.table(String(csv));
      const v = $("pivotviewer");
      v.hidden = false;
      await v.load(tabelle);
      const namen = p.dimensionen.map(d => dimInfo(d).name);
      const gewichtet = gewicht => ["weighted mean", [gewicht]];
      await v.restore({ plugin: "Datagrid", group_by: aufgeklappt ? namen : namen.slice(0, 1), split_by: [], settings: true, theme: App.a.experte ? "Pro Dark" : "Pro Light",
        columns: ["Pünktlichkeit %", "Verspätung min", "Ausfallquote %", "Halte"],
        aggregates: { "Pünktlichkeit %": gewichtet("Halte mit Echtzeit"), "Verspätung min": gewichtet("gefahren"), "Ausfallquote %": gewichtet("Halte mit Echtzeit") } });
      pivotGeladen = true;
      $("pivotStand").textContent = `${zahl(String(csv).split("\n").length - 2, 0)} vorsummierte Zeilen. Spalten ziehen, gruppieren, filtern; oben links Tabelle oder Diagramm wählen.`;
      App.zeigeFehler("");
    } catch (e) { $("pivotStand").textContent = ""; App.zeigeFehler(e.message); }
  }

  function start() {
    $("frageSatz").addEventListener("click", klickSatz);
    $("fragen").addEventListener("click", fragen);
    $("vorlagen").addEventListener("click", e => { const b = e.target.closest("[data-v]"); if (b) nimmVorlage(vz().vorlagen.find(v => v.schluessel === b.dataset.v)); });
    $("wahlSuche").addEventListener("input", e => { clearTimeout(wahl.zeit); wahl.zeit = setTimeout(() => zeigeWahl(e.target.value), App.ansicht.suche_verzug_ms); });
    $("wahlListe").addEventListener("change", e => { if (!wahl.mehrfach) wahl.gewaehlt.clear(); e.target.checked ? wahl.gewaehlt.add(e.target.value) : wahl.gewaehlt.delete(e.target.value); });
    $("wahl").addEventListener("close", () => { if ($("wahl").returnValue === "ok" && wahl.fertig && wahl.gewaehlt.size) wahl.fertig([...wahl.gewaehlt]); });
    $("csv").addEventListener("click", () => {
      const a = antwort; if (!a) return;
      const zelle = v => `"${String(v ?? "").replace(/"/g, '""')}"`, z = v => v == null ? "" : String(v).replace(".", ",");
      const zeilen = [[...(a.dimensionen || []).map(d => d.name), `${a.kennzahl.name} (${a.kennzahl.einheit})`, "Halte", "mit Echtzeit", "wenig Daten"].map(zelle).join(";")];
      for (const x of a.zellen.length ? a.zellen : [a.gesamt]) if (x) zeilen.push([...x.stufen.map(zelle), z(x.wert), x.halte, x.mit_echtzeit, x.wenig_daten ? "ja" : "nein"].join(";"));
      const l = document.createElement("a");
      l.href = URL.createObjectURL(new Blob(["﻿" + zeilen.join("\r\n")], { type: "text/csv;charset=utf-8" }));
      l.download = `fahrtenschreiber-${a.kennzahl.schluessel}-${a.von}-${a.bis}.csv`; l.click(); URL.revokeObjectURL(l.href);
    });
    $("zumPivot").addEventListener("click", () => {
      const dims = frage().dimensionen.filter(d => vz().pivot_dimensionen.includes(d));
      pivot().dimensionen = dims.length ? dims : ["tag"];
      zeigeTeil("pivot"); ladePivot(true);
    });
    document.querySelector("#s-abfrage .reiter").addEventListener("click", e => { const b = e.target.closest("[data-teil]"); if (b) zeigeTeil(b.dataset.teil); });
    $("pivotwahl").addEventListener("change", () => { pivot().dimensionen = [...$("pivotwahl").querySelectorAll("input:checked")].map(i => i.value); App.merke({}); });
    $("pivotLaden").addEventListener("click", () => ladePivot(false));
    zeichneVorlagen();
  }
  function lade() {
    zeichneSatz();
    if (App.a.m.fragen) fragen();
    if (pivotGeladen) $("pivotStand").textContent = "Auswahl geändert: „Pivot laden“ holt die neuen Zahlen.";
  }
  function zeige() {
    zeichneSatz();
    zeigeTeil(pivot().teil || "frage");
    if (pivot().sofort) { pivot().sofort = false; ladePivot(true); }
  }
  App.modul("abfrage", { start, lade, zeige });
})();
