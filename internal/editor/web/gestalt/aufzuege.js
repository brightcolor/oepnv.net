// Aufzüge und Rolltreppen: Bausteine für die Sicht „Zahlen“ (Verlauf, Tageszeiten, Gründe) und die Seite
// „Aufzüge und Rolltreppen“ (Sicht „aufzuege“, ohne eigenen Reiter, verlinkt aus „Zahlen“): was gerade steht und
// seit wann, die längsten und häufigsten Ausfälle, Bahnhöfe mit den meisten Ausfällen. Daten: GET
// /muster/anlagen/uebersicht (abfrage/anlagen_zahlen.go); die Zahlen der Sicht „Zahlen“ liefert /muster/zahlen mit.
"use strict";
const Aufzuege = (() => {
  const { $, esc, zahl } = FS;
  let nr = 0, daten = null;
  const tz = () => (App.konfig && App.konfig.zeitzone) || "Europe/Berlin";
  const FARBEN = ["var(--verbindung-1)", "var(--verbindung-2)", "var(--verbindung-3)", "var(--verbindung-4)"];
  const anteil = (teil, ganz) => ganz ? teil / ganz * 100 : 0;

  // ---------- Zeit ----------
  const fTag = () => new Intl.DateTimeFormat("de-DE", { timeZone: tz(), year: "numeric", month: "2-digit", day: "2-digit" });
  const fKurz = () => new Intl.DateTimeFormat("de-DE", { timeZone: tz(), weekday: "short", day: "numeric", month: "numeric" });
  const fUhr = () => new Intl.DateTimeFormat("de-DE", { timeZone: tz(), hour: "2-digit", minute: "2-digit" });
  const kurzTag = t => fKurz().format(new Date(t * 1000)).replace(/\.?,\s*/, " ");
  const kurzDatum = t => new Intl.DateTimeFormat("de-DE", { timeZone: tz(), day: "numeric", month: "numeric" }).format(new Date(t * 1000));
  const tagUhr = t => `${kurzTag(t)}, ${fUhr().format(new Date(t * 1000))} Uhr`;
  const tagKurz = t => new Intl.DateTimeFormat("de-DE", { timeZone: tz(), day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(t * 1000));
  // Mitternächte (Ortszeit) zwischen zwei Zeitpunkten, stundenweise gesucht
  function mitternaechte(von, bis) {
    const f = fTag(), aus = [];
    let alt = f.format(new Date(von * 1000));
    for (let t = Math.ceil(von / 3600) * 3600; t <= bis; t += 3600) {
      const k = f.format(new Date(t * 1000));
      if (k !== alt) aus.push(t);
      alt = k;
    }
    return aus;
  }
  // gerundete Achse: Schritt aus 1, 2, 2,5, 5 mal Zehnerpotenz, höchstens vier Teile
  function achse(max) {
    const roh = Math.max(1, max);
    for (const p of [1, 10, 100, 1000, 10000]) for (const f of [1, 2, 2.5, 5]) {
      const schritt = f * p;
      if (roh / schritt <= 4) return { schritt, ende: Math.ceil(roh / schritt) * schritt };
    }
    return { schritt: roh, ende: roh };
  }

  // ---------- Verlauf: gestapelte Fläche je Typ, darunter Tage; Zeigen oder Berühren liest einen Punkt ab ----------
  function verlauf(a, { hoch = false } = {}) {
    const v = a.verlauf, n = v && v.aus.length ? v.aus[0].length : 0;
    if (n < 2) return `<p class="z-leise">Für einen Verlauf liegen noch zu wenige Messungen vor.</p>`;
    const t = i => i === n - 1 ? v.bis : v.von + i * v.schritt_s, t0 = t(0), t1 = t(n - 1), dt = Math.max(1, t1 - t0);
    const summen = v.aus.map((_, j) => Array.from({ length: n }, (__, i) => v.aus.slice(0, j + 1).reduce((s, r) => s + r[i], 0)));
    const gesamt = summen[summen.length - 1], ax = achse(Math.max(...gesamt)), X = i => (t(i) - t0) / dt * 1000, Y = w => 300 - w / ax.ende * 300;
    const kante = j => gesamt.map((_, i) => `${X(i).toFixed(1)},${Y(summen[j][i]).toFixed(1)}`);
    const flaechen = v.aus.map((_, j) => {
      const oben = kante(j), unten = j ? kante(j - 1).reverse() : [`1000,300`, `0,300`];
      return `<polygon points="${[...oben, ...unten].join(" ")}" fill="${FARBEN[j % FARBEN.length]}" fill-opacity=".34"/>` +
        `<polyline points="${oben.join(" ")}" fill="none" stroke="${FARBEN[j % FARBEN.length]}" stroke-width="1.6" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`;
    }).join("");
    const gitter = [], ymarken = [];
    for (let w = 0; w <= ax.ende + 1e-9; w += ax.schritt) {
      gitter.push(`<line x1="0" x2="1000" y1="${Y(w).toFixed(1)}" y2="${Y(w).toFixed(1)}" vector-effect="non-scaling-stroke"/>`);
      ymarken.push(`<span class="av-y" style="bottom:${w / ax.ende * 100}%">${zahl(w)}</span>`);
    }
    const nacht = mitternaechte(t0, t1);
    const xmarken = nacht.map(m => `<span class="av-x${(m - t0) / dt > .88 ? " rechts" : ""}" style="left:${(m - t0) / dt * 100}%">${esc(kurzTag(m + 7200))}</span>`).join("");
    const tageLinien = nacht.map(m => `<line x1="${((m - t0) / dt * 1000).toFixed(1)}" x2="${((m - t0) / dt * 1000).toFixed(1)}" y1="0" y2="300" vector-effect="non-scaling-stroke"/>`).join("");
    const letzt = gesamt[n - 1], hoechst = Math.max(...gesamt), iMax = gesamt.indexOf(hoechst), anfang = gesamt[Math.min(1, n - 1)];
    const beschr = `Verlauf der Anlagen außer Betrieb von ${tagUhr(t0)} bis ${tagUhr(t1)}: zuletzt ${letzt}, am meisten ${hoechst} am ${tagUhr(t(iMax))}.`;
    const legende = a.typen.map((ty, j) => `<span><i style="background:${FARBEN[j % FARBEN.length]}"></i>${esc(ty.mehrzahl)}</span>`).join("");
    return `<figure class="av-diagramm${hoch ? " hoch" : ""}">
      <div class="av-rahmen" tabindex="0" aria-describedby="avLese${hoch ? "G" : ""}">
        <svg viewBox="0 0 1000 300" preserveAspectRatio="none" role="img" aria-label="${esc(beschr)}"><g class="av-gitter">${gitter.join("")}${tageLinien}</g>${flaechen}</svg>
        ${ymarken.join("")}${xmarken}
        <div class="av-zeiger" hidden><i></i></div>
      </div>
      <figcaption><span class="av-legende">${legende}</span><span class="av-lese" id="avLese${hoch ? "G" : ""}" role="status">Zeigen oder tippen: der Stand zu einem Zeitpunkt. Zuletzt ${zahl(letzt)} außer Betrieb, am meisten ${zahl(hoechst)} am ${esc(tagUhr(t(iMax)))}. Zu Beginn der Aufzeichnung (${esc(kurzDatum(t0))}) standen schon ${zahl(anfang)}.</span></figcaption>
    </figure>`;
  }
  // Tage nur beschriften, wo sich die Namen nicht berühren (die Breite kennt erst der Browser)
  function beschrifte(rahmen) {
    let ende = -Infinity;
    for (const x of rahmen.querySelectorAll(".av-x")) {
      x.classList.remove("still");
      const r = x.getBoundingClientRect();
      if (r.left < ende + 8) x.classList.add("still"); else ende = r.right;
    }
  }
  // Ablesen: Zeiger und Zeile unter dem Diagramm folgen der Maus oder dem Finger
  function richteVerlaufEin(wurzel, a) {
    const v = a.verlauf, n = v && v.aus.length ? v.aus[0].length : 0;
    if (n < 2) return;
    const t = i => i === n - 1 ? v.bis : v.von + i * v.schritt_s, t0 = t(0), dt = Math.max(1, t(n - 1) - t0);
    for (const rahmen of wurzel.querySelectorAll(".av-rahmen")) {
      beschrifte(rahmen);
      new ResizeObserver(() => beschrifte(rahmen)).observe(rahmen);
      const zeiger = rahmen.querySelector(".av-zeiger"), lese = rahmen.parentElement.querySelector(".av-lese");
      const zeige = x => {
        const r = rahmen.getBoundingClientRect(), s = Math.min(1, Math.max(0, (x - r.left) / r.width)), ziel = t0 + s * dt;
        let i = Math.round((ziel - t0) / v.schritt_s);
        i = Math.max(0, Math.min(n - 1, Math.abs(t(n - 1) - ziel) < v.schritt_s / 2 ? n - 1 : i));
        zeiger.hidden = false;
        zeiger.style.left = (t(i) - t0) / dt * 100 + "%";
        const summe = v.aus.reduce((q, r2) => q + r2[i], 0);
        lese.textContent = `${tagUhr(t(i))}: ${zahl(summe)} außer Betrieb (${a.typen.map((ty, j) => `${zahl(v.aus[j][i])} ${ty.mehrzahl}`).join(", ")})`;
      };
      rahmen.addEventListener("pointermove", e => zeige(e.clientX));
      rahmen.addEventListener("pointerdown", e => zeige(e.clientX));
      rahmen.addEventListener("pointerleave", () => { zeiger.hidden = true; });
      rahmen.addEventListener("keydown", e => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        const r = rahmen.getBoundingClientRect(), jetzt = zeiger.hidden ? 1 : parseFloat(zeiger.style.left) / 100;
        zeige(r.left + Math.min(1, Math.max(0, jetzt + (e.key === "ArrowRight" ? 1 : -1) * v.schritt_s / dt)) * r.width);
      });
    }
  }

  // ---------- Tageszeiten: wann Ausfälle beginnen und wann sie behoben sind ----------
  function stunden(a) {
    const b = a.beginn_je_stunde || [], e = a.ende_je_stunde || [], max = Math.max(1, ...b, ...e);
    if (!b.some(Boolean) && !e.some(Boolean)) return "";
    const spalten = Array.from({ length: 24 }, (_, h) => `<li title="${String(h).padStart(2, "0")}–${String(h + 1).padStart(2, "0")} Uhr: ${zahl(b[h])} Ausfälle begannen, ${zahl(e[h])} Anlagen liefen wieder">` +
      `<span class="av-s"><b class="beginn" style="height:${anteil(b[h], max)}%"></b><b class="ende" style="height:${anteil(e[h], max)}%"></b></span><span class="av-h">${h % 6 === 0 ? h : ""}</span></li>`).join("");
    const top = (w, f) => w.indexOf(Math.max(...w));
    return `<div class="av-stunden" role="img" aria-label="Ausfälle je Stunde des Tages: ${zahl(b.reduce((s, x) => s + x, 0))} Beginne, ${zahl(e.reduce((s, x) => s + x, 0))} Behebungen; die meisten Ausfälle beginnen um ${top(b)} Uhr, die meisten Behebungen um ${top(e)} Uhr">
      <ol>${spalten}</ol>
      <p class="av-legende"><span><i class="beginn"></i>fällt aus</span><span><i class="ende"></i>wieder in Betrieb</span><span class="leise">Uhrzeit in Ortszeit</span></p>
    </div>`;
  }

  // ---------- Gründe ----------
  function gruende(a) {
    const g = (a.gruende || []).filter(x => x.alle > 0);
    if (!g.length) return "";
    const max = Math.max(...g.map(x => x.alle));
    return `<ul class="z-balken av-gruende">${g.map(x => `<li><span class="z-name">${esc(x.grund)}</span>` +
      `<span class="z-spur"><b class="z-rot" style="width:${anteil(x.alle, max)}%"></b><b class="av-jetzt" style="width:${anteil(x.aktuell, max)}%"></b></span>` +
      `<span class="z-wert">${zahl(x.alle)}<small>${zahl(x.aktuell)} jetzt</small></span></li>`).join("")}</ul>`;
  }

  const schrittText = s => s < 3600 ? `${Math.max(1, Math.round(s / 60))} Minuten` : Zahlen.spanne(Math.round(s / 3600));
  // Dauer in Worten wie in der Sicht „Zahlen“
  const dauer = (h, nach) => Zahlen.dauer(h, nach);
  const seitText = z => z.seit_beginn ? `mindestens ${dauer(z.stunden, false)}, schon vor dem ${kurzDatum(z.seit)}` : `seit ${dauer(z.stunden, false)} (${tagKurz(z.seit)} Uhr)`;
  function fakten(a) {
    const gesamt = a.typen.reduce((s, t) => s + t.gesamt, 0), aus = a.typen.reduce((s, t) => s + t.aus, 0);
    const h = (a.ausfaelle_je_typ || []).filter(x => x.dauer_mitte_h != null).map(x => x.dauer_mitte_h);
    const kurzH = x => x < 1 ? `${zahl(Math.max(1, Math.round(x * 60)))} min` : `${zahl(x, 1)} h`;
    const mitte = h.length ? (Math.min(...h) === Math.max(...h) ? kurzH(h[0]) : `${zahl(Math.min(...h), 1)}–${kurzH(Math.max(...h))}`) : "";
    return `<ul class="av-fakten">
      <li><b>${zahl(anteil(aus, gesamt), 1)} %</b><span>aller ${zahl(gesamt)} Anlagen stehen gerade</span></li>
      <li><b>${zahl(a.neu)}</b><span>fielen in den letzten ${a.neu_stunden} Stunden aus</span></li>
      <li><b>${zahl(a.behoben)}</b><span>liefen in den letzten ${a.neu_stunden} Stunden wieder</span></li>
      ${mitte ? `<li><b>${esc(mitte)}</b><span>dauert ein Ausfall höchstens, bis die Hälfte der beendeten Ausfälle behoben ist</span></li>` : ""}
    </ul>`;
  }

  // ---------- Bahnhöfe mit den meisten Ausfällen: absolut oder relativ, alle Anlagen oder je Typ ----------
  // Absolut zählt jeden Ausfall gleich. Relativ bezieht die Ausfälle auf die Zahl der Anlagen und die Zeit: Große Bahnhöfe
  // haben mehr Anlagen und damit absolut mehr Ausfälle, relativ zeigt sich, wo die einzelne Anlage öfter steht.
  const bh = { art: "alle", mass: "absolut" }, bhDaten = {};
  const bhListe = (a, art, mass) => (a.bahnhof_listen || []).find(l => l.art === art && l.mass === mass) || { zeilen: [], min: 1 };
  function bhText(a, ziel) {
    const typ = bh.art === "alle" ? null : a.typen.find(t => t.typ === bh.art), was = typ ? typ.mehrzahl : "Anlagen";
    const abs = bhListe(a, bh.art, "absolut"), rel = bhListe(a, bh.art, "relativ"), a0 = abs.zeilen[0], r0 = rel.zeilen[0];
    const beispiel = a0 && r0 ? `In diesen Daten führt absolut <b>${esc(a0.bahnhof)}</b> mit ${zahl(a0.ausfaelle)} Ausfällen bei ${zahl(a0.anlagen)} ${esc(was)}; relativ führt <b>${esc(r0.bahnhof)}</b>: ${zahl(r0.zeit_aus, 1)} % der Zeit stand dort eine Anlage im Mittel (${zahl(r0.anlagen)} ${esc(was)}).` : "";
    const erkl = bh.mass === "absolut"
      ? `<b>Absolut</b> zählt jeden Ausfall gleich, ob am großen oder am kleinen Bahnhof. Große Bahnhöfe haben viele ${esc(was)} und stehen deshalb vorn, auch wenn jede einzelne zuverlässig läuft.`
      : `<b>Relativ</b> bezieht die Ausfälle auf die Zahl der ${esc(was)} und auf die Zeit. „Zeit außer Betrieb“ ist der Anteil der Aufzeichnung, in dem eine Anlage dort im Mittel stand: Steht eine von 4 ${esc(was)} einen halben Tag, sind es 12,5 % eines Tages. „Ausfälle je Anlage“ zeigt, wie oft jede Anlage ausfiel. So lassen sich große und kleine Bahnhöfe vergleichen. Bahnhöfe mit weniger als ${zahl(rel.min)} ${esc(was)} fehlen, weil dort ein einziger Ausfall das Ergebnis bestimmt.`;
    return `<p class="av-bh-text">${erkl}</p>${beispiel ? `<p class="av-bh-text av-bh-beispiel">${beispiel}</p>` : ""}`;
  }
  function bhInhalt(a, ziel) {
    const l = bhListe(a, bh.art, bh.mass), z = l.zeilen, link = ziel === "seite";
    const arten = [["alle", "Alle"], ...a.typen.map(t => [t.typ, t.mehrzahl])];
    const schalter = `<div class="av-bh-schalter"><div class="segment eng" role="group" aria-label="Anlagen">${arten.map(([k, n]) => `<button type="button" data-bh-art="${esc(k)}" aria-pressed="${k === bh.art}">${esc(n)}</button>`).join("")}</div>` +
      `<div class="segment eng" role="group" aria-label="Maß"><button type="button" data-bh-mass="absolut" aria-pressed="${bh.mass === "absolut"}">Absolut</button><button type="button" data-bh-mass="relativ" aria-pressed="${bh.mass === "relativ"}">Relativ</button></div></div>`;
    const name = b => link ? bahnhofKnopf(b) : esc(b);
    const rel = bh.mass === "relativ", max = Math.max(1e-9, ...z.map(x => rel ? x.zeit_aus : x.ausfaelle));
    const balken = (w, text) => `<td class="z-zahlbalken"><span class="z-spur"><b class="z-rot" style="width:${w / max * 100}%"></b></span>${text}</td>`;
    const zeilen = z.map(x => `<tr><th scope="row">${name(x.bahnhof)}</th>` + (rel
      ? balken(x.zeit_aus, `${zahl(x.zeit_aus, 1)} %`) + `<td>${zahl(x.je_anlage, 1)}</td><td>${zahl(x.anlagen)}</td>`
      : balken(x.ausfaelle, zahl(x.ausfaelle)) + `<td>${zahl(x.anlagen)}<small>${zahl(x.betroffen)} betroffen</small></td>`) +
      `<td data-s="${x.aus ? "zaeh" : "gut"}">${x.aus ? `${zahl(x.aus)} aus` : "keine"}</td>${rel ? "" : `<td>${dauer(x.stunden, false)}</td>`}</tr>`).join("");
    const kopf = rel ? `<th scope="col">Bahnhof</th><th scope="col">Zeit außer Betrieb</th><th scope="col">Ausfälle je Anlage</th><th scope="col">Anlagen</th><th scope="col">Jetzt aus</th>`
      : `<th scope="col">Bahnhof</th><th scope="col">Ausfälle</th><th scope="col">Anlagen</th><th scope="col">Jetzt aus</th><th scope="col">Ausfallzeit</th>`;
    return schalter + `${bhText(a, ziel)}` + (z.length ? `<table class="z-tabelle av-bh-tabelle"><thead><tr>${kopf}</tr></thead><tbody>${zeilen}</tbody></table>` : `<p class="z-leise">Für diese Auswahl liegen keine Ausfälle vor.</p>`);
  }
  function bahnhoefe(a, ziel) {
    bhDaten[ziel] = a;
    return `<div class="av-bh" data-bh="${ziel}">${bhInhalt(a, ziel)}</div>`;
  }
  // Klick auf einen Schalter der Rangliste; liefert true, wenn er einer war
  function schalteBahnhoefe(e) {
    const b = e.target.closest("button[data-bh-art], button[data-bh-mass]");
    if (!b) return false;
    if (b.dataset.bhArt) bh.art = b.dataset.bhArt; else bh.mass = b.dataset.bhMass;
    for (const el of document.querySelectorAll(".av-bh")) if (bhDaten[el.dataset.bh]) el.innerHTML = bhInhalt(bhDaten[el.dataset.bh], el.dataset.bh);
    return true;
  }

  // ---------- Seite „Aufzüge und Rolltreppen“ ----------
  const filter = () => (App.a.m.anlagen = App.a.m.anlagen || {});
  const netz = () => new Set(daten.netz);
  const sortSp = { spalte: "seit", ab: false };
  let offen = false;

  function bahnhofKnopf(name) {
    if (!name) return `<span class="leise">Bahnhof unbekannt</span>`;
    return netz().has(name) ? `<button type="button" class="av-bahnhof" data-bahnhof="${esc(name)}" title="Auswertung dieses Bahnhofs im Überblick öffnen">${esc(name)}</button>` : esc(name);
  }
  function zeilenAus(l) {
    return l.map(z => `<tr><th scope="row"><b>${bahnhofKnopf(z.bahnhof)}</b><small>${esc(z.typ)}${z.beschreibung ? ` · ${esc(z.beschreibung)}` : ""}</small></th>` +
      `<td data-g="${esc(z.grund)}">${esc(z.grund)}</td><td>${esc(seitText(z))}</td><td class="av-mehr">${z.ausfaelle > 1 ? `${zahl(z.ausfaelle)}. Ausfall` : "erster"}</td></tr>`).join("");
  }
  function gefilterteAus() {
    const f = filter(), such = (f.suche || "").toLowerCase();
    const l = daten.aus.filter(z => (!f.typ || z.typ === f.typ) && (!f.grund || z.grund === f.grund) &&
      (!such || `${z.bahnhof} ${z.beschreibung} ${z.typ} ${z.grund}`.toLowerCase().includes(such)));
    const wert = { seit: z => z.seit_beginn ? -Infinity : z.seit, bahnhof: z => z.bahnhof, grund: z => z.grund, ausfaelle: z => z.ausfaelle }[sortSp.spalte];
    l.sort((p, q) => {
      const x = wert(p), y = wert(q), v = typeof x === "string" ? x.localeCompare(y, "de") : x - y;
      return (sortSp.ab ? -v : v) || p.bahnhof.localeCompare(q.bahnhof, "de");
    });
    return l;
  }
  function zeichneAus() {
    const alle = gefilterteAus(), seite = App.ansicht.anlagen_seite, zeigen = offen ? alle : alle.slice(0, seite), f = filter();
    $("avAusListe").innerHTML = zeilenAus(zeigen) || `<tr><td colspan="4" class="leer">Keine Anlage passt zu dieser Auswahl.${f.suche || f.typ || f.grund ? " Die Auswahl ändern oder zurücksetzen." : ""}</td></tr>`;
    $("avAusMehr").hidden = alle.length <= zeigen.length;
    $("avAusMehr").textContent = `Alle ${zahl(alle.length)} zeigen`;
    $("avAusZahl").textContent = alle.length === daten.aus_gesamt ? `${zahl(alle.length)} Anlagen` : `${zahl(alle.length)} von ${zahl(daten.aus_gesamt)} Anlagen`;
    for (const b of document.querySelectorAll("#avAus th button")) {
      if (b.dataset.sp === sortSp.spalte) b.setAttribute("aria-sort", sortSp.ab ? "descending" : "ascending"); else b.removeAttribute("aria-sort");
    }
    for (const b of $("avTyp").querySelectorAll("button")) b.setAttribute("aria-pressed", String((b.dataset.typ || "") === (f.typ || "")));
  }

  function seite(a) {
    const aus = a.typen.reduce((s, t) => s + t.aus, 0), gesamt = a.typen.reduce((s, t) => s + t.gesamt, 0);
    const satz = a.typen.map(t => `<span class="z-gross">${zahl(t.aus)}</span> ${esc(t.aus === 1 ? t.typ : t.mehrzahl)}`).join(" und ");
    const grundOpt = (a.gruende || []).filter(g => g.aktuell).map(g => `<option>${esc(g.grund)}</option>`).join("");
    const lang = (a.laengste || []).map(z => `<tr><th scope="row"><b>${bahnhofKnopf(z.bahnhof)}</b><small>${esc(z.typ)}${z.beschreibung ? ` · ${esc(z.beschreibung)}` : ""}</small></th>` +
      `<td data-g="${esc(z.grund)}">${esc(z.grund)}</td><td>${esc(dauer(z.stunden, false))}</td><td class="av-mehr">${esc(tagKurz(z.seit))} bis ${esc(tagKurz(z.ende))}</td></tr>`).join("");
    const oft = (a.haeufigste || []).map(z => `<tr><th scope="row"><b>${bahnhofKnopf(z.bahnhof)}</b><small>${esc(z.typ)}${z.beschreibung ? ` · ${esc(z.beschreibung)}` : ""}</small></th>` +
      `<td>${zahl(z.ausfaelle)}-mal</td><td>${esc(dauer(z.stunden, false))} zusammen</td><td class="av-mehr" data-s="${z.aus ? "zaeh" : "gut"}">${z.aus ? "steht gerade" : "läuft"}</td></tr>`).join("");
    const orte = (a.bahnhof_listen || []).length;
    const seitMax = Math.max(a.seit_beginn, ...a.seit_stufen.map(s => s.anzahl)), dMax = Math.max(1, ...a.dauer_stufen.map(s => s.anzahl));
    const seitZ = a.seit_stufen.map((s, i) => Zahlen.balkenZeile(Zahlen.stufenName(a.seit_stufen, i), s.anzahl, seitMax, zahl(s.anzahl))).join("") +
      (a.seit_beginn ? Zahlen.balkenZeile("schon vor Beginn der Aufzeichnung", a.seit_beginn, seitMax, zahl(a.seit_beginn), "z-offen") : "");
    const dauerZ = a.dauer_stufen.map((s, i) => Zahlen.balkenZeile(Zahlen.stufenName(a.dauer_stufen, i), s.anzahl, dMax, zahl(s.anzahl))).join("");
    return `<div class="av-zurueck"><button type="button" class="zurueck" id="avZurueck"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3.5L5.5 8l4.5 4.5"/></svg><span>Zurück zu den Zahlen</span></button></div>
    <header class="z-kopf">
      <p class="z-zaehler">Gerade stehen ${satz}.</p>
      <p class="z-unter"><span><b>${zahl(anteil(aus, gesamt), 1)} %</b> von ${zahl(gesamt)} Anlagen</span><span><b>${zahl(a.neu)}</b> neu in den letzten ${a.neu_stunden} Stunden</span>
        <span><b>${zahl(a.behoben)}</b> wieder in Betrieb</span><span>Stand ${esc(tagUhr(Date.parse(a.stand) / 1000))}</span></p>
    </header>
    <section class="z-abschnitt av-voll">
      <div class="z-text"><h2>Wie viele standen wann</h2>
        <p class="z-satz">Seit ${esc(tagKurz(a.verlauf.von))} Uhr zählt die Aufzeichnung ${zahl(a.ausfaelle)} Ausfälle an ${zahl(a.anlagen_mit_ausfall)} der ${zahl(gesamt)} Anlagen.</p>
        <p class="z-leise">Jede Fläche ist ein Typ, die obere Kante die Summe. Die Daten sind die Störungsmeldungen der DB (FaSta), ein Punkt je ${esc(schrittText(a.verlauf.schritt_s))}.</p></div>
      <div class="z-bild">${verlauf(a, { hoch: true })}</div>
    </section>
    <section class="z-abschnitt av-voll" id="avAus">
      <div class="z-text"><h2>Gerade außer Betrieb</h2><p class="z-satz" id="avAusZahl"></p>
        <p class="z-leise">Wer am längsten steht, steht oben. Ein Klick auf einen Bahnhof öffnet seine Auswertung.</p></div>
      <div class="z-bild">
        <div class="av-filter">
          <div class="segment eng" id="avTyp" role="group" aria-label="Typ"><button type="button" data-typ="" aria-pressed="true">Alle</button>${a.typen.map(t => `<button type="button" data-typ="${esc(t.typ)}" aria-pressed="false">${esc(t.mehrzahl)}</button>`).join("")}</div>
          <select id="avGrund" aria-label="Grund"><option value="">Jeder Grund</option>${grundOpt}</select>
          <div class="suche klein-suche"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5"/><path d="M12.5 12.5L17 17"/></svg>
            <input type="search" id="avSuche" placeholder="Bahnhof oder Gleis suchen" autocomplete="off" aria-label="Bahnhof oder Gleis suchen"></div>
        </div>
        <div class="lt-rahmen"><table class="av-tabelle">
          <thead><tr><th scope="col"><button type="button" data-sp="bahnhof">Bahnhof und Anlage</button></th><th scope="col"><button type="button" data-sp="grund">Grund</button></th>
            <th scope="col"><button type="button" data-sp="seit" aria-sort="ascending">Seit wann</button></th><th scope="col" class="av-mehr"><button type="button" data-sp="ausfaelle">Ausfälle</button></th></tr></thead>
          <tbody id="avAusListe"></tbody></table></div>
        <button type="button" class="knopf lt-mehr" id="avAusMehr" hidden></button>
      </div>
    </section>
    <section class="z-abschnitt">
      <div class="z-text"><h2>Warum sie stehen</h2>
        <p class="z-satz z-klein">So begründet die DB die Ausfälle. Die breite Spur zeigt alle Ausfälle seit Beginn der Aufzeichnung, die dunkle die gerade laufenden.</p></div>
      <div class="z-bild">${gruende(a)}</div>
    </section>
    <section class="z-abschnitt">
      <div class="z-text"><h2>Wann es kaputtgeht und wann es repariert wird</h2>
        <p class="z-satz z-klein">Die Stunde, in der ein Ausfall begann, und die, in der die Anlage wieder lief. Daran zeigt sich, wann gemeldet und gearbeitet wird.</p></div>
      <div class="z-bild">${stunden(a)}</div>
    </section>
    <section class="z-abschnitt">
      <div class="z-text"><h3>Seit wann sie stehen</h3>
        <p class="z-satz z-klein">${a.seit_mitte_h != null ? `Von den Anlagen, deren Ausfall in der Aufzeichnung begann, steht die Hälfte seit höchstens <em>${esc(dauer(a.seit_mitte_h))}</em>.` : ""}</p>
        <h3 style="margin-top:28px">Wie lange ein Ausfall dauert</h3>
        <p class="z-satz z-klein">${a.dauer_mitte_h != null ? `Von ${zahl(a.beendet)} beendeten Ausfällen war die Hälfte nach <em>${esc(dauer(a.dauer_mitte_h))}</em> behoben, drei Viertel nach <em>${esc(dauer(a.dauer_dreiviertel_h))}</em>.` : "Noch ist kein Ausfall beendet."}</p></div>
      <div class="z-bild"><ul class="z-balken">${seitZ}</ul><ul class="z-balken" style="margin-top:22px">${dauerZ}</ul></div>
    </section>
    ${lang ? `<section class="z-abschnitt"><div class="z-text"><h2>Am längsten ausgefallen</h2><p class="z-leise">Beendete Ausfälle, die längsten zuerst.</p></div>
      <div class="z-bild"><div class="lt-rahmen"><table class="av-tabelle"><thead><tr><th scope="col">Bahnhof und Anlage</th><th scope="col">Grund</th><th scope="col">Dauer</th><th scope="col" class="av-mehr">Zeitraum</th></tr></thead><tbody>${lang}</tbody></table></div></div></section>` : ""}
    ${oft ? `<section class="z-abschnitt"><div class="z-text"><h2>Immer wieder</h2><p class="z-leise">Anlagen mit den meisten Ausfällen seit Beginn der Aufzeichnung.</p></div>
      <div class="z-bild"><div class="lt-rahmen"><table class="av-tabelle"><thead><tr><th scope="col">Bahnhof und Anlage</th><th scope="col">Ausfälle</th><th scope="col">Ausfallzeit</th><th scope="col" class="av-mehr">Jetzt</th></tr></thead><tbody>${oft}</tbody></table></div></div></section>` : ""}
    ${orte ? `<section class="z-abschnitt"><div class="z-text"><h2>Bahnhöfe mit den meisten Ausfällen</h2><p class="z-leise">Große Bahnhöfe haben mehr Anlagen und damit absolut mehr Ausfälle. Der Schalter wechselt zwischen der Zahl der Ausfälle und dem Wert bezogen auf Anlagen und Zeit, getrennt nach Aufzug und Rolltreppe.</p></div>
      <div class="z-bild">${bahnhoefe(a, "seite")}</div></section>` : ""}
    <p class="quelle fuss">Grundlage sind die Störungsmeldungen der DB InfraGO (FaSta). Eine Anlage ohne Meldung gilt als in Betrieb; die Zeiten ergeben sich aus den Wechseln der Meldungen und sind so genau wie deren Abruf.</p>`;
  }

  async function lade() {
    const meine = ++nr;
    $("s-aufzuege").classList.add("laed");
    try {
      const d = await App.hole("/muster/anlagen/uebersicht", undefined, { grund: "Die Ausfälle der Aufzüge und Rolltreppen werden ausgewertet …" });
      if (meine !== nr) return;
      daten = d; offen = false;
      App.zeigeFehler("");
      $("aufzuegeInhalt").innerHTML = seite(d);
      const f = filter();
      $("avSuche").value = f.suche || ""; $("avGrund").value = f.grund && [...$("avGrund").options].some(o => o.value === f.grund) ? f.grund : "";
      richteVerlaufEin($("aufzuegeInhalt"), d);
      zeichneAus();
    } catch (e) {
      if (meine === nr) { App.zeigeFehler(`Die Seite der Aufzüge und Rolltreppen ließ sich nicht laden: ${e.message}`); $("aufzuegeInhalt").innerHTML = ""; }
    } finally { if (meine === nr) $("s-aufzuege").classList.remove("laed"); }
  }

  function start() {
    const w = $("aufzuegeInhalt");
    w.addEventListener("click", e => {
      if (schalteBahnhoefe(e)) return;
      const b = e.target.closest("button");
      if (!b) return;
      if (b.id === "avZurueck") App.wechsleSicht("zahlen");
      else if (b.dataset.bahnhof) { App.setzeOrt("bahnhof", b.dataset.bahnhof); App.wechsleSicht("ueberblick"); }
      else if (b.dataset.sp) {
        sortSp.ab = sortSp.spalte === b.dataset.sp ? !sortSp.ab : b.dataset.sp === "ausfaelle"; // Ausfälle zuerst absteigend, Namen aufsteigend
        sortSp.spalte = b.dataset.sp;
        zeichneAus();
      } else if (b.closest("#avTyp")) { App.merke({ anlagen: { ...filter(), typ: b.dataset.typ || "" } }); offen = false; zeichneAus(); }
      else if (b.id === "avAusMehr") { offen = true; zeichneAus(); }
    });
    w.addEventListener("input", e => {
      if (e.target.id === "avSuche") App.merke({ anlagen: { ...filter(), suche: e.target.value.trim() } });
      else if (e.target.id === "avGrund") App.merke({ anlagen: { ...filter(), grund: e.target.value } });
      else return;
      offen = false; zeichneAus();
    });
  }
  App.modul("aufzuege", { start, lade });
  return { verlauf, richteVerlaufEin, stunden, gruende, fakten, tagUhr, bahnhoefe, schalteBahnhoefe };
})();
