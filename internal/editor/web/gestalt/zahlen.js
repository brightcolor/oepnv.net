// Sicht „Zahlen“: was die Aufzeichnung sieht, als lesbare Chronik. Oben zählen die Datenpunkte mit der gemessenen
// Rate weiter (/start/zahlen), darunter der gewählte Tag (/muster/zahlen): Fahrten je Gattung, Stufen der
// Verspätung, Verlauf über die Tage, Aufzüge und Rolltreppen und woher die Daten kommen. Die Zahlen gelten für ganz
// Deutschland; die Filter der Auswahl wirken hier nicht, der Tag schon.
"use strict";
const Zahlen = (() => {
  const { $, esc, zahl, gross } = FS;
  let nr = 0, zaehler = null, schleife = 0;

  const anteil = (teil, ganz) => ganz ? teil / ganz * 100 : 0;
  const bytesText = b => b >= 1e12 ? `${zahl(b / 1e12, 2)} TB` : b >= 1e9 ? `${zahl(b / 1e9, 2)} GB` : `${zahl(b / 1e6)} MB`;
  const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
  const datum = s => { const d = new Date(s); return `${d.getDate()}. ${MONATE[d.getMonth()]} ${d.getFullYear()}`; };
  const kurz = s => { const d = new Date(s + "T12:00:00Z"); return { wt: d.toLocaleDateString("de-DE", { weekday: "short", timeZone: "UTC" }).replace(".", ""), tag: `${d.getUTCDate()}.${d.getUTCMonth() + 1}.` }; };
  // Dauer in Worten: unter einer Stunde in Minuten, bis zwei Tage in Stunden, darüber in Tagen („nach 3 Tagen“, „3 Tage“)
  const dauer = (h, nach = true) => h == null ? "–" : h < 1 ? `${zahl(Math.max(1, Math.round(h * 60)))} Minuten` : h < 48 ? `${zahl(h, h < 10 ? 1 : 0)} Stunden` : `${zahl(h / 24, 1)} ${nach ? "Tagen" : "Tage"}`;
  const spanne = h => h % 24 === 0 && h >= 24 ? `${h / 24} ${h === 24 ? "Tag" : "Tage"}` : `${h} ${h === 1 ? "Stunde" : "Stunden"}`;
  // Name einer Stufe der Dauer: „bis 1 Stunde“, „1 bis 6 Stunden“, „länger als 3 Tage“
  function stufenName(liste, i) {
    const bis = liste[i].bis_h, vor = i > 0 ? liste[i - 1].bis_h : 0;
    if (!bis) return `länger als ${spanne(vor)}`;
    if (!vor) return `bis ${spanne(bis)}`;
    return vor % 24 === 0 && bis % 24 === 0 ? `${vor / 24} bis ${spanne(bis)}` : vor >= 24 || bis >= 24 && bis % 24 === 0 ? `${spanne(vor)} bis ${spanne(bis)}` : `${vor} bis ${spanne(bis)}`;
  }
  const stufe = v => v == null ? "" : v >= App.ansicht.gut_ab ? "gut" : v >= App.ansicht.mittel_ab ? "mittel" : "zaeh";
  const farbe = i => `var(--verbindung-${i % 10 + 1})`;

  // ---------- Datenpunkte, live weiter gezählt ----------
  // Der Zähler der Datenpunkte läuft mit der gemessenen Rate weiter und springt nie zurück. Die Quellen liefern in Paketen:
  // Liegt die Anzeige vor der Messung, läuft sie mit der neuen Rate weiter, bis die Messung sie einholt; liegt sie dahinter,
  // springt sie vor. Die Größe in der Datenbank folgt der Messung (sie kann nach dem Zusammenführen von Teilen sinken).
  let angezeigt = { zeilen: 0, bytes: 0 };
  function tick() {
    if (!zaehler || !$("zZeilen")) return;
    const s = (performance.now() - zaehler.t0) / 1000 + zaehler.alter;
    angezeigt.zeilen = Math.max(angezeigt.zeilen, Math.floor(zaehler.zeilen + zaehler.rate * s));
    angezeigt.bytes = zaehler.bytes + zaehler.bRate * s;
    $("zZeilen").textContent = zahl(angezeigt.zeilen);
    $("zBytes").textContent = bytesText(angezeigt.bytes);
  }
  function starteZaehler() {
    stoppeZaehler();
    const ruhig = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const lauf = () => { tick(); schleife = ruhig ? setTimeout(lauf, 1000) : requestAnimationFrame(lauf); };
    lauf();
  }
  function stoppeZaehler() { cancelAnimationFrame(schleife); clearTimeout(schleife); schleife = 0; }

  // ---------- Bausteine ----------
  // waagerechtes Band aus Anteilen; jedes Stück trägt seinen Wert als Titel, das Band als Ganzes eine Beschreibung
  const band = (teile, beschreibung) => `<div class="z-band" role="img" aria-label="${esc(beschreibung)}">` +
    teile.filter(t => t.wert > 0).map(t => `<span style="flex-grow:${t.wert};background:${t.farbe}" title="${esc(t.titel)}"></span>`).join("") + "</div>";
  // Zeile mit Balken: Bezeichnung, Balken relativ zum größten Wert, Zahl
  const balkenZeile = (name, wert, max, text, klasse = "") => `<li class="${klasse}"><span class="z-name">${name}</span>` +
    `<span class="z-spur"><b style="width:${max ? Math.max(wert ? 1.5 : 0, wert / max * 100) : 0}%"></b></span><span class="z-wert">${text}</span></li>`;

  function kopf(s) {
    if (!s) return `<header class="z-kopf"><p class="z-zaehler">Die Zählung der Datenpunkte ist gerade nicht verfügbar. Die Seite später neu laden.</p></header>`;
    const tage = Math.max(1, Math.round((Date.now() - Date.parse(s.aufzeichnung_ab)) / 864e5));
    zaehler = { zeilen: s.zeilen_gesamt, bytes: s.bytes_gesamt, rate: s.zeilen_je_s || 0, bRate: s.bytes_je_s || 0, alter: s.alter_s || 0, t0: performance.now() };
    angezeigt = { zeilen: 0, bytes: 0 };
    const fp = s.fahrplan || {};
    return `<header class="z-kopf">
      <p class="z-zaehler">Seit dem ${esc(datum(s.aufzeichnung_ab))} hat ${esc(App.name())} <span class="z-gross" id="zZeilen">${zahl(s.zeilen_gesamt)}</span> Datenpunkte aufgezeichnet.</p>
      <p class="z-unter"><span id="zRateTeil"${s.zeilen_je_s > 0 ? "" : " hidden"}><i class="live-punkt" aria-hidden="true" title="Live: die Zahlen werden laufend aktualisiert"></i>im Mittel <b id="zRate">${zahl(s.zeilen_je_s, 0)}</b> neue je Sekunde</span><span><b id="zBytes">${bytesText(s.bytes_gesamt)}</b> in der Datenbank</span>
        <span><b>${zahl(tage)}</b> ${tage === 1 ? "Tag" : "Tage"} Aufzeichnung</span>${fp.fahrten ? `<span>Fahrplan mit <b>${gross(fp.fahrten)}</b> Fahrten an <b>${gross(fp.halte)}</b> Halten</span>` : ""}</p>
    </header>`;
  }

  function fahrten(z, titel) {
    const g = z.gattungen, summe = g.reduce((s, x) => s + x.fahrten, 0), halte = g.reduce((s, x) => s + x.halte, 0);
    if (!summe) return `<section class="z-abschnitt"><div class="z-text"><h2>Was ${esc(titel)} fuhr</h2><p class="z-satz">Für diesen Tag liegen noch keine Fahrten vor. Links einen anderen Tag wählen.</p></div></section>`;
    // Farben nach Größe: die neun häufigsten Gattungen je eine, alle übrigen grau; das Band läuft von groß nach klein
    const reihe = [...g].sort((x, y) => y.fahrten - x.fahrten), rang = new Map(reihe.map((x, i) => [x.gattung, i]));
    const farbeG = x => rang.get(x.gattung) < App.ansicht.zahlen_farben ? farbe(rang.get(x.gattung)) : "var(--tinte-3)";
    const bereiche = z.bereich_ordnung.filter(b => g.some(x => x.bereich === b));
    let zeilen = "";
    for (const b of bereiche) {
      const teil = g.filter(x => x.bereich === b), n = teil.reduce((s, x) => s + x.fahrten, 0);
      zeilen += `<tr class="z-gruppe"><th colspan="5" scope="rowgroup">${esc(b)} <span>${zahl(n)} Fahrten · ${zahl(anteil(n, summe), 1)} %</span></th></tr>`;
      zeilen += teil.map(x => `<tr><th scope="row"><i class="z-punkt" style="background:${farbeG(x)}"></i>${esc(x.gattung)}</th>` +
        `<td>${zahl(x.fahrten)}</td>` +
        `<td class="z-zahlbalken" data-s="${stufe(x.puenktlichkeit)}">${x.puenktlichkeit == null ? "–" : `<span class="z-spur"><b data-s="${stufe(x.puenktlichkeit)}" style="width:${x.puenktlichkeit}%"></b></span>${zahl(x.puenktlichkeit, 1)} %`}</td>` +
        `<td class="z-mittel">${x.mittel == null ? "–" : `${zahl(x.mittel, 1)} min`}</td><td>${zahl(x.ausgefallen)}</td></tr>`).join("");
    }
    return `<section class="z-abschnitt">
      <div class="z-text">
        <h2>Was ${esc(titel)} fuhr</h2>
        <p class="z-satz"><em>${zahl(summe)}</em> Fahrten mit <em>${gross(halte)}</em> Halten an <em>${zahl(z.bahnhoefe)}</em> Bahnhöfen und Haltestellen, auf <em>${zahl(z.linien)}</em> Linien.</p>
        <p class="z-leise">Gezählt ist jede Fahrt einmal, gleich wie viele Halte sie hat. Pünktlich heißt höchstens ${z.toleranz_min} Minuten hinter dem Plan.</p>
      </div>
      <div class="z-bild">
        ${band(reihe.map(x => ({ wert: x.fahrten, farbe: farbeG(x), titel: `${x.gattung}: ${zahl(x.fahrten)} Fahrten` })), `Anteil der Fahrten je Gattung, ${reihe.map(x => `${x.gattung} ${zahl(anteil(x.fahrten, summe), 1)} %`).join(", ")}`)}
        <table class="z-tabelle">
          <thead><tr><th scope="col">Gattung</th><th scope="col">Fahrten</th><th scope="col">pünktlich</th><th scope="col" class="z-mittel">im Mittel</th><th scope="col">fielen aus</th></tr></thead>
          <tbody>${zeilen}</tbody>
        </table>
      </div>
    </section>`;
  }

  function spaet(z) {
    const k = z.klassen, mit = k.reduce((s, x) => s + x.halte, 0);
    if (!mit) return "";
    const farben = ["var(--stufe-1)", "var(--stufe-2)", "var(--stufe-3)", "var(--stufe-4)", "var(--stufe-5)", "var(--stufe-6)"];
    const name = x => x.bis_min < 0 ? `über ${x.von_min} min` : x.von_min === 0 ? `bis ${x.bis_min} min` : `${x.von_min} bis ${x.bis_min} min`;
    const teile = k.map((x, i) => ({ wert: x.halte, farbe: farben[Math.min(i, farben.length - 1)], titel: `${name(x)}: ${zahl(x.halte)} Halte` }));
    const punkt = anteil(k[0].halte, mit), spaeter = mit - k[0].halte;
    const g = z.groesste;
    return `<section class="z-abschnitt">
      <div class="z-text">
        <h2>Wie spät</h2>
        <p class="z-satz"><em>${zahl(punkt, 1)} %</em> der ${gross(mit)} Halte mit Echtzeit lagen höchstens ${z.toleranz_min} Minuten hinter dem Plan. <em>${zahl(spaeter)}</em> kamen später${z.ausgelassen ? `, <em>${zahl(z.ausgelassen)}</em> fielen aus oder wurden ausgelassen` : ""}.</p>
        ${g ? `<p class="z-satz z-klein">Die größte Verspätung: <em>${g.minuten >= 60 ? `${Math.floor(g.minuten / 60)} h ${zahl(Math.round(g.minuten % 60))} min` : `${zahl(Math.round(g.minuten))} min`}</em>, ${esc(g.gattung)} in ${esc(g.halt)}, geplant um ${esc(g.zeit)} Uhr.</p>` : ""}
      </div>
      <div class="z-bild">
        ${band(teile, `Halte mit Echtzeit nach Verspätung: ${teile.map(t => t.titel).join(", ")}`)}
        <ul class="z-stufen">${k.map((x, i) => `<li><i style="background:${teile[i].farbe}"></i><span>${name(x)}</span><b>${zahl(x.halte)}</b><small>${zahl(anteil(x.halte, mit), x.halte && anteil(x.halte, mit) < 1 ? 2 : 1)} %</small></li>`).join("")}</ul>
      </div>
    </section>`;
  }

  function tage(z) {
    const t = z.tage.filter(x => x.puenktlichkeit != null);
    if (t.length < 2) return "";
    const werte = t.map(x => x.puenktlichkeit), unten = Math.max(0, Math.floor(Math.min(...werte) - Math.max(2, Math.max(...werte) - Math.min(...werte)))), max = Math.max(...t.map(x => x.fahrten));
    const bester = t.reduce((a, b) => b.puenktlichkeit > a.puenktlichkeit ? b : a), schwerster = t.reduce((a, b) => b.puenktlichkeit < a.puenktlichkeit ? b : a);
    const spalten = t.map(x => {
      const h = (x.puenktlichkeit - unten) / (100 - unten) * 100, k = kurz(x.tag);
      return `<li><button type="button" data-tag="${x.tag}" aria-pressed="${x.tag === z.tag}" aria-label="${esc(App.tagLang(x.tag))}: ${zahl(x.puenktlichkeit, 1)} % pünktlich, ${zahl(x.fahrten)} Fahrten">` +
        `<span class="z-wert">${zahl(x.puenktlichkeit, 1)}</span><span class="z-saeule"><b style="height:${h}%" data-s="${stufe(x.puenktlichkeit)}"></b></span>` +
        `<span class="z-fahrten"><b style="width:${x.fahrten / max * 100}%"></b></span><span class="z-wt">${esc(k.wt)}</span><span class="z-dt">${esc(k.tag)}</span></button></li>`;
    }).join("");
    return `<section class="z-abschnitt">
      <div class="z-text">
        <h2>Tag für Tag</h2>
        <p class="z-satz">Am besten lief es am <em>${esc(App.tagLang(bester.tag))}</em> mit ${zahl(bester.puenktlichkeit, 1)} % pünktlich, am zähesten am <em>${esc(App.tagLang(schwerster.tag))}</em> mit ${zahl(schwerster.puenktlichkeit, 1)} %.</p>
        <p class="z-leise">Säule: Anteil pünktlicher Halte, die Achse beginnt bei ${unten} %. Darunter die Zahl der Fahrten. Ein Klick wählt den Tag.</p>
      </div>
      <div class="z-bild"><ol class="z-tage${t.length > App.ansicht.zahlen_tage_beschriftet ? " viele" : ""}" style="--spalten:${t.length}">${spalten}</ol></div>
    </section>`;
  }

  // ---------- Wetter, Ferien und Pünktlichkeit (A3) ----------
  const SCHWERE = { "keine Warnung": "keine Warnung", Minor: "leichte Warnung", Moderate: "markantes Wetter", Severe: "Unwetter", Extreme: "extremes Unwetter" };
  const schoen = w => w === "keine Warnung" ? w : w.toLowerCase().replace(/(^|[ -])(\S)/g, (_, v, c) => v + c.toUpperCase());
  function vergleich(zeilen, name, basis) {
    const unten = Math.max(0, Math.floor(Math.min(...zeilen.map(x => x.puenktlich ?? 100), basis ?? 100) - 5));
    const breite = v => v == null ? 0 : Math.max(1, (v - unten) / (100 - unten) * 100);
    return `<ul class="z-balken z-vergleich" style="--basis:${basis == null ? -1 : breite(basis)}%">${zeilen.map(x => `<li><span class="z-name">${esc(name(x.wert))}<small>${zahl(x.halte)} Halte${x.mittel != null ? ` · im Mittel ${zahl(x.mittel, 1)} min` : ""}${x.ausfall ? ` · ${zahl(x.ausfall, 1)} % fielen aus` : ""}</small></span>` +
      `<span class="z-spur"><b data-s="${stufe(x.puenktlich)}" style="width:${breite(x.puenktlich)}%"></b></span><span class="z-wert">${x.puenktlich == null ? "–" : `${zahl(x.puenktlich, 1)} %`}</span></li>`).join("")}</ul>`;
  }
  // ---------- Muster über die Woche (A4): Wärmekarte Wochentag × Stunde ----------
  const WT = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
  function woche(zh) {
    if (!zh.woche.length) return "";
    const zelle = new Map(zh.woche.map(x => [`${x.wochentag}|${x.stunde}`, x]));
    const mit = zh.woche.filter(x => x.puenktlich != null);
    const best = mit.reduce((a, b) => b.puenktlich > a.puenktlich ? b : a), schlecht = mit.reduce((a, b) => b.puenktlich < a.puenktlich ? b : a);
    const ohne = WT.filter((_, i) => !zh.tage_je[i + 1]);
    const zeilen = WT.map((n, i) => {
      const wt = i + 1, tage = zh.tage_je[wt] || 0;
      return `<div class="w-zeile"><span class="w-tag" title="${tage} ${tage === 1 ? "Tag" : "Tage"}">${n.slice(0, 2)}</span>` + Array.from({ length: 24 }, (_, h) => {
        const x = zelle.get(`${wt}|${h}`);
        return x ? `<i data-s="${stufe(x.puenktlich)}" title="${n}, ${String(h).padStart(2, "0")}–${String(h + 1).padStart(2, "0")} Uhr: ${zahl(x.puenktlich, 1)} % pünktlich, ${zahl(x.halte)} Halte"></i>` : `<i class="leer" title="${n}, ${h} Uhr: zu wenige Halte"></i>`;
      }).join("") + `<span class="w-n">${tage ? `${tage} ${tage === 1 ? "Tag" : "Tage"}` : "noch keiner"}</span></div>`;
    }).join("");
    return `<section class="z-abschnitt">
      <div class="z-text">
        <h2>Muster über die Woche</h2>
        <p class="z-satz">Am besten lief es ${WT[best.wochentag - 1].toLowerCase()}s um <em>${best.stunde} Uhr</em> (${zahl(best.puenktlich, 1)} %), am zähesten ${WT[schlecht.wochentag - 1].toLowerCase()}s um <em>${schlecht.stunde} Uhr</em> (${zahl(schlecht.puenktlich, 1)} %).</p>
        <p class="z-leise">Jedes Feld ist eine Stunde eines Wochentags über alle aufgezeichneten Tage, Farbe nach Anteil pünktlicher Halte.${ohne.length ? ` Noch ohne Daten: ${ohne.join(", ")}. Belastbar wird das Muster, wenn jeder Wochentag mehrmals vorkommt.` : ""}</p>
      </div>
      <div class="z-bild"><div class="w-karte" role="img" aria-label="Pünktlichkeit je Wochentag und Stunde">${zeilen}
        <div class="w-zeile w-uhr" aria-hidden="true"><span class="w-tag"></span>${Array.from({ length: 24 }, (_, h) => `<span>${h % 6 === 0 ? h : ""}</span>`).join("")}<span class="w-n"></span></div></div></div>
    </section>`;
  }

  function zusammenhang(zh) {
    if (!zh.ereignisse.length) return "";
    const basis = zh.ereignisse.find(x => x.wert === "keine Warnung"), mit = zh.ereignisse.filter(x => x !== basis && x.puenktlich != null);
    const schlimm = mit.reduce((a, b) => (b.puenktlich < (a ? a.puenktlich : 101) ? b : a), null);
    const ferien = zh.tagesart.find(x => /Ferien/i.test(x.wert)), schule = zh.tagesart.find(x => /Schulzeit/i.test(x.wert));
    let satz = basis && basis.puenktlich != null ? `Ohne Wetterwarnung waren <em>${zahl(basis.puenktlich, 1)} %</em> der Halte pünktlich.` : "";
    if (schlimm && basis) satz += ` Bei der Warnung „${esc(schoen(schlimm.wert))}“ waren es <em>${zahl(schlimm.puenktlich, 1)} %</em>, ${zahl(basis.puenktlich - schlimm.puenktlich, 1)} Punkte weniger.`;
    const laender = zh.laender.filter(x => x.ohne != null && x.mit != null).sort((a, b) => (a.mit - a.ohne) - (b.mit - b.ohne));
    return `<section class="z-abschnitt">
      <div class="z-text">
        <h2>Wetter, Ferien und Pünktlichkeit</h2>
        <p class="z-satz">${satz}</p>
        <p class="z-leise">Vom ${esc(App.tagLang(App.vz.datenstand.von && App.vz.datenstand.von > zh.von ? App.vz.datenstand.von : zh.von))} bis ${esc(App.tagLang(zh.bis))}. Warnungen des DWD am Ort des Halts zur Zeit der Ankunft; pünktlich heißt höchstens ${zh.toleranz_min} Minuten hinter dem Plan. Der Strich zeigt den Wert ohne Warnung.</p>
      </div>
      <div class="z-bild">${vergleich(zh.ereignisse, schoen, basis ? basis.puenktlich : null)}</div>
      ${zh.schwere.length > 1 ? `<div class="z-text"><h3>Nach Schwere der Warnung</h3></div><div class="z-bild">${vergleich(zh.schwere, w => SCHWERE[w] || w, basis ? basis.puenktlich : null)}</div>` : ""}
      ${ferien && schule ? `<div class="z-text"><h3>Ferien und Schulzeit</h3><p class="z-satz z-klein">In den Ferien waren <em>${zahl(ferien.puenktlich, 1)} %</em> pünktlich, in der Schulzeit <em>${zahl(schule.puenktlich, 1)} %</em>.</p></div><div class="z-bild">${vergleich(zh.tagesart, w => w, null)}</div>` : ""}
      ${laender.length ? `<div class="z-text"><h3>Je Bundesland</h3><p class="z-leise">Pünktlichkeit ohne und mit Wetterwarnung; die größten Unterschiede zuerst.</p></div>
      <div class="z-bild"><table class="z-tabelle"><thead><tr><th scope="col">Bundesland</th><th scope="col">ohne Warnung</th><th scope="col">mit Warnung</th><th scope="col">Unterschied</th></tr></thead><tbody>` +
        laender.map(x => `<tr><th scope="row">${esc(x.land)}</th><td data-s="${stufe(x.ohne)}">${zahl(x.ohne, 1)} %</td><td data-s="${stufe(x.mit)}">${zahl(x.mit, 1)} %</td><td>${x.mit - x.ohne >= 0 ? "+" : "−"}${zahl(Math.abs(x.mit - x.ohne), 1)} Punkte</td></tr>`).join("") + "</tbody></table></div>" : ""}
    </section>`;
  }

  function anlagen(a) {
    if (!a || !a.typen.length) return "";
    const bekannt = a.seit_stufen.reduce((s, x) => s + x.anzahl, 0), gesamt = a.typen.reduce((s, t) => s + t.gesamt, 0);
    const satz = a.typen.map(t => `<em>${zahl(t.aus)}</em> der ${zahl(t.gesamt)} ${esc(t.mehrzahl)} (${zahl(anteil(t.aus, t.gesamt), 1)} %)`).join(" und ");
    const seitMax = Math.max(a.seit_beginn, ...a.seit_stufen.map(s => s.anzahl));
    const seit = a.seit_stufen.map((s, i) => balkenZeile(stufenName(a.seit_stufen, i), s.anzahl, seitMax, zahl(s.anzahl))).join("") +
      (a.seit_beginn ? balkenZeile(`schon vor dem ${esc(datum(a.aufzeichnung_ab || ""))}`, a.seit_beginn, seitMax, zahl(a.seit_beginn), "z-offen") : "");
    const dauerMax = Math.max(...a.dauer_stufen.map(s => s.anzahl));
    const dauern = a.dauer_stufen.map((s, i) => balkenZeile(stufenName(a.dauer_stufen, i), s.anzahl, dauerMax, zahl(s.anzahl))).join("");
    const orte = (a.bahnhof_listen || []).length;
    const gr = Aufzuege.gruende(a), tz = Aufzuege.stunden(a);
    return `<section class="z-abschnitt">
      <div class="z-text">
        <h2>Aufzüge und Rolltreppen</h2>
        <p class="z-satz">Gerade sind ${satz} außer Betrieb.</p>
        <p class="z-leise">Seit Beginn der Aufzeichnung fielen ${zahl(a.anlagen_mit_ausfall)} der ${zahl(gesamt)} Anlagen mindestens einmal aus, zusammen ${zahl(a.ausfaelle)}-mal. Grundlage sind die Störungsmeldungen der DB (FaSta).</p>
        ${Aufzuege.fakten(a)}
        <p class="av-weiter"><button type="button" class="knopf haupt" data-sicht="aufzuege">Alle Ausfälle im Detail</button></p>
      </div>
      <div class="z-bild">${Aufzuege.verlauf(a)}</div>
      ${gr ? `<div class="z-text">
        <h3>Warum sie stehen</h3>
        <p class="z-satz z-klein">So begründet die DB die Ausfälle. Die breite Spur zeigt alle Ausfälle seit Beginn der Aufzeichnung, die dunkle die gerade laufenden.</p>
      </div>
      <div class="z-bild">${gr}</div>` : ""}
      ${tz ? `<div class="z-text">
        <h3>Wann es kaputtgeht und wann es repariert wird</h3>
        <p class="z-satz z-klein">Die Stunde, in der ein Ausfall begann, und die, in der die Anlage wieder lief.</p>
      </div>
      <div class="z-bild">${tz}</div>` : ""}
      <div class="z-text">
        <h3>Seit wann sie stehen</h3>
        <p class="z-satz z-klein">${a.seit_mitte_h != null ? `Von den ${zahl(bekannt)} Anlagen, deren Ausfall in der Aufzeichnung begann, steht die Hälfte seit höchstens <em>${dauer(a.seit_mitte_h)}</em>.` : ""}${a.seit_beginn ? ` ${zahl(a.seit_beginn)} standen schon, als die Aufzeichnung begann.` : ""}</p>
      </div>
      <div class="z-bild"><ul class="z-balken">${seit}</ul></div>
      <div class="z-text">
        <h3>Wie lange ein Ausfall dauert</h3>
        <p class="z-satz z-klein">${a.dauer_mitte_h != null ? `Von ${zahl(a.beendet)} beendeten Ausfällen war die Hälfte nach <em>${dauer(a.dauer_mitte_h)}</em> behoben, drei Viertel nach <em>${dauer(a.dauer_dreiviertel_h)}</em>.` : "Noch ist kein Ausfall beendet."}</p>
      </div>
      <div class="z-bild"><ul class="z-balken">${dauern}</ul></div>
      ${orte ? `<div class="z-text">
        <h3>Wo es öfter hakt</h3>
        <p class="z-leise">Bahnhöfe mit den meisten Ausfällen seit Beginn der Aufzeichnung. Große Bahnhöfe haben mehr Anlagen und damit absolut mehr Ausfälle. Der Schalter wechselt zur Sicht bezogen auf Anlagen und Zeit, getrennt nach Aufzug und Rolltreppe.</p>
      </div>
      <div class="z-bild">${Aufzuege.bahnhoefe(a, "zahlen")}</div>` : ""}
    </section>`;
  }

  // ---------- Nutzung der Seite: Besucher, Suchen, gefragte Verbindungen (Tabelle nutzung, Paket nutzung) ----------
  const summe = w => (w || []).reduce((s, x) => s + x, 0);
  function rangliste(titel, zeilen, einheit = "Besucher") {
    if (!zeilen || !zeilen.length) return "";
    const max = Math.max(...zeilen.map(x => x.besucher));
    return `<div class="nz-liste"><h4>${esc(titel)}</h4><ul class="z-balken">${zeilen.map(x => balkenZeile(esc(x.name), x.besucher, max, zahl(x.besucher))).join("")}</ul></div>`;
  }
  // Säulen für eine Reihe (Stunden, Wochentage): Höhe nach Besuchern, Beschriftung nach label(i)
  const saeulenReihe = (werte, label, titel) => {
    const max = Math.max(1, ...werte);
    return `<ol class="nz-tage nz-reihe" style="--spalten:${werte.length}">${werte.map((w, i) => `<li title="${esc(titel(i))}: ${zahl(w)} Besucher"><span class="nz-w">${werte.length <= 8 ? zahl(w) : ""}</span>` +
      `<span class="nz-s"><b style="height:${w / max * 100}%"></b></span><span class="nz-d">${esc(label(i))}</span></li>`).join("")}</ol>`;
  };
  const WOCHENTAG = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
  function wann(n) {
    const v = n.verteilungen || {}, st = Array(24).fill(0), wt = Array(7).fill(0);
    for (const x of v.stunde || []) st[+x.name] = x.besucher;
    for (const x of v.wochentag || []) wt[+x.name - 1] = x.besucher;
    if (!summe(st)) return "";
    const spitze = st.indexOf(Math.max(...st)), tag = wt.indexOf(Math.max(...wt));
    return `<div class="z-text"><h3>Wann die Seite genutzt wird</h3><p class="z-satz z-klein">Die meisten Besuche beginnen zwischen <em>${spitze} und ${spitze + 1} Uhr</em>${summe(wt) ? `, am häufigsten am <em>${WOCHENTAG[tag]}</em>` : ""}. Uhrzeiten in Ortszeit.</p></div>
      <div class="z-bild">${saeulenReihe(st, i => i % 6 === 0 ? String(i) : "", i => `${i}–${i + 1} Uhr`)}<p class="z-leise nz-unter">Besucher je Stunde des Tages</p>
      ${summe(wt) ? `${saeulenReihe(wt, i => WOCHENTAG[i].slice(0, 2), i => WOCHENTAG[i])}<p class="z-leise nz-unter">Besucher je Wochentag</p>` : ""}</div>`;
  }
  function auswahlUndSprache(n) {
    const teile = (n.listen.auswahl || []).map(x => { const [art, ...r] = x.name.split(": "); return { art, ...x, name: r.join(": ") }; });
    const zeit = rangliste("Zeitraum", teile.filter(x => x.art === "Zeit")), verkehr = rangliste("Verkehrsmittel", teile.filter(x => x.art === "Verkehrsmittel"));
    const namen = new Intl.DisplayNames(["de"], { type: "language", fallback: "code" });
    const sprachen = rangliste("Sprache des Browsers", (n.verteilungen.sprache || []).filter(x => x.besucher >= n.min_besucher).sort((p, q) => q.besucher - p.besucher).slice(0, 6)
      .map(x => ({ ...x, name: x.name === "andere" ? "andere" : namen.of(x.name) })));
    if (!zeit && !verkehr && !sprachen) return "";
    return `<div class="z-text"><h3>Was ausgewählt wird</h3><p class="z-satz z-klein">Wie oft Besucher den Tag oder die Verkehrsmittel wechseln und in welcher Sprache der Browser arbeitet.</p></div>
      <div class="z-bild nz-gitter">${zeit}${verkehr}${sprachen}</div>`;
  }
  // Antwortzeiten: ein Band je Abfrage mit den Anteilen der Klassen (bis 1 s … Fehler)
  const klassenFolge = k => k === "Fehler" ? 1e9 : k.startsWith("bis") ? 0 : k.startsWith("über") ? 1e8 : parseFloat(k);
  function antworten(n) {
    const je = new Map();
    for (const x of (n.verteilungen.antwort || [])) {
      const [pfad, klasse] = x.name.split("|");
      if (!je.has(pfad)) je.set(pfad, []);
      je.get(pfad).push({ klasse, anzahl: x.anzahl });
    }
    if (!je.size) return "";
    const klassen = [...new Set([...je.values()].flat().map(x => x.klasse))].sort((p, q) => klassenFolge(p) - klassenFolge(q));
    const ohneFehler = klassen.filter(x => x !== "Fehler").length;
    const farben = klassen.map((k, i) => k === "Fehler" ? "var(--stufe-6)" : `var(--stufe-${ohneFehler < 2 ? 1 : Math.round(i / (ohneFehler - 1) * 4) + 1})`);
    const zeilen = [...je.entries()].map(([pfad, l]) => ({ pfad, l, gesamt: summe(l.map(x => x.anzahl)) })).sort((p, q) => q.gesamt - p.gesamt).slice(0, 14);
    const erste = klassen[0];
    const zeile = z => {
      const teile = klassen.map((k, i) => { const x = z.l.find(y => y.klasse === k); return { wert: x ? x.anzahl : 0, farbe: farben[i], titel: `${k}: ${zahl(x ? x.anzahl : 0)} Anfragen` }; });
      const schnell = anteil((z.l.find(y => y.klasse === erste) || { anzahl: 0 }).anzahl, z.gesamt), fehler = anteil((z.l.find(y => y.klasse === "Fehler") || { anzahl: 0 }).anzahl, z.gesamt);
      return `<li><span class="z-name">${esc(App.ladeName(z.pfad, z.pfad))}<small>${zahl(z.gesamt)} Anfragen</small></span>${band(teile, `Antwortzeiten: ${teile.map(t => t.titel).join(", ")}`)}` +
        `<span class="z-wert">${zahl(schnell, 0)} %<small>${fehler ? `${zahl(fehler, 1)} % Fehler` : "ohne Fehler"}</small></span></li>`;
    };
    const langsam = summe(n.anzahl.langsam), liste = rangliste("Dabei erschien das Wartefenster", n.listen.langsam);
    return `<div class="z-text"><h3>Wie schnell die Seite antwortet</h3><p class="z-satz z-klein">Anteil der Anfragen je Antwortzeit: ${klassen.map((k, i) => `<span class="nz-punkt" style="background:${farben[i]}"></span>${esc(k)}`).join(", ")}. Rechts steht der Anteil, der in höchstens ${esc(erste.replace("bis ", ""))} fertig war.${langsam ? ` Das Wartefenster („Das Laden dauert gerade etwas“) erschien ${zahl(langsam)} Mal.` : ""}</p></div>
      <div class="z-bild"><ul class="z-balken nz-antworten">${zeilen.map(zeile).join("")}</ul>${liste}</div>`;
  }
  function nutzung(n) {
    if (!n) return "";
    const kopf = `<div class="z-text"><h2>Wer die Seite nutzt</h2>`;
    if (!n.aktiv) return `<section class="z-abschnitt">${kopf}<p class="z-satz z-klein">Die Nutzung wird gerade nicht gezählt (statistik.aktiv).</p></div></section>`;
    const bes = n.besucher.besucher || [], auf = n.anzahl.aufruf || [], tageN = n.tage.length, heute = bes.length ? bes[bes.length - 1] : 0;
    const gesamtBes = summe(bes), gesamtAuf = summe(auf);
    if (!gesamtBes && !gesamtAuf) return `<section class="z-abschnitt">${kopf}<p class="z-satz z-klein">Es liegen noch keine Zahlen vor. Die Seite zählt Besucher, Suchen und gefragte Verbindungen ohne Cookies und ohne gespeicherte Adressen; die ersten Zahlen erscheinen nach den nächsten Besuchen.</p></div></section>`;
    const max = Math.max(1, ...bes);
    const saeulen = n.tage.map((t, i) => {
      const k = kurz(t);
      return `<li title="${esc(App.tagLang(t))}: ${zahl(bes[i] || 0)} Besucher, ${zahl(auf[i] || 0)} Aufrufe"><span class="nz-w">${tageN <= 14 ? zahl(bes[i] || 0) : ""}</span>` +
        `<span class="nz-s"><b style="height:${(bes[i] || 0) / max * 100}%"></b></span><span class="nz-d">${tageN <= 14 || i % 7 === 0 ? esc(k.tag) : ""}</span></li>`;
    }).join("");
    const art = (a, l) => (n.listen[a] || []).find(x => x.name === l);
    const modusSumme = (n.listen.modus || []).reduce((s, x) => s + x.besucher, 0), exp = art("modus", "experte"), gSumme = (n.listen.geraet || []).reduce((s, x) => s + x.besucher, 0), mob = art("geraet", "Mobil");
    const f = [];
    f.push(`<li><b>${zahl(heute)}</b><span>Besucher heute bisher, ${zahl(auf.length ? auf[auf.length - 1] : 0)} Seitenaufrufe</span></li>`);
    if (gSumme && mob) f.push(`<li><b>${zahl(anteil(mob.besucher, gSumme), 0)} %</b><span>der Besuche kommen von Mobilgeräten</span></li>`);
    if (modusSumme && exp) f.push(`<li><b>${zahl(anteil(exp.besucher, modusSumme), 0)} %</b><span>nutzen den Expertenmodus</span></li>`);
    const teilen = summe(n.anzahl.teilen), geoeffnet = summe(n.anzahl.teilen_oeffnen), vorschau = summe(n.anzahl.teilen_vorschau);
    if (teilen || geoeffnet || vorschau) f.push(`<li><b>${zahl(teilen)}</b><span>geteilte Links, ${zahl(geoeffnet)}-mal von Menschen geöffnet, ${zahl(vorschau)} Abrufe der Vorschau durch Messenger</span></li>`);
    const einzeln = summe(n.anzahl.reise_einzeln);
    if (einzeln) f.push(`<li><b>${zahl(einzeln)}</b><span>Mal fuhren Besucher eine bestimmte Abfahrt nach</span></li>`);
    const sichtN = summe(n.anzahl.sicht), besN = summe(bes);
    if (sichtN && besN) f.push(`<li><b>${zahl(sichtN / besN, 1)}</b><span>Sichten öffnet ein Besucher im Schnitt</span></li>`);
    const drei = summe(n.anzahl.drei);
    if (drei) f.push(`<li><b>${zahl(drei)}</b><span>Mal wurde die 3D-Ansicht eingeschaltet</span></li>`);
    // Suchen: eine Liste je Dimension in der Reihenfolge der Suche
    const dims = App.ortDimensionen.filter(d => n.suchen[d] && n.suchen[d].length);
    const suchen = dims.map(d => rangliste(App.ortNamen[d] || d, n.suchen[d])).join("");
    const reise = rangliste("Verbindungen", n.listen.reise), start = rangliste("Start", n.listen.reise_start), ziel = rangliste("Ziel", n.listen.reise_ziel);
    const adresse = summe(n.anzahl.reise_adresse), reisen = summe(n.anzahl.reise);
    const tafel = rangliste("Bahnhöfe", n.listen.tafel);
    const sichten = rangliste("Gewählte Sichten", n.listen.sicht), herkunft = rangliste("Woher die Besucher kommen", n.listen.herkunft);
    const ohne = `Es erscheinen nur Namen, die mindestens ${n.min_besucher} verschiedene Besucher nutzten.`;
    return `<section class="z-abschnitt">
      ${kopf}
        <p class="z-satz">In den letzten ${tageN === 1 ? "24 Stunden" : `${tageN} Tagen`} gab es <em>${zahl(gesamtBes)}</em> Besuche und <em>${zahl(gesamtAuf)}</em> Seitenaufrufe, im Schnitt <em>${zahl(gesamtBes / Math.max(1, tageN), 1)}</em> Besucher am Tag.</p>
        <p class="z-leise">Ein Besuch ist ein Besucher an einem Tag, gleich wie oft er die Seite öffnet. Gezählt wird ohne Cookies und ohne gespeicherte Adressen: Ein Besucher ist ein Kurzzeichen, das am Tagesende verfällt; gespeichert werden nur Summen. Roboter und Link-Vorschauen zählen als Besucher nicht, und wer „Do Not Track“ oder Global Privacy Control sendet, wird nicht gezählt.</p>
        <ul class="av-fakten">${f.join("")}</ul>
      </div>
      <div class="z-bild"><ol class="nz-tage${tageN > 14 ? " viele" : ""}" style="--spalten:${tageN}" role="img" aria-label="Besucher je Tag: ${zahl(gesamtBes)} in ${tageN} Tagen">${saeulen}</ol><p class="z-leise nz-unter">Besucher je Tag</p></div>
      ${suchen ? `<div class="z-text"><h3>Was gesucht wird</h3><p class="z-satz z-klein">Die Suchtreffer, die Besucher ausgewählt haben, je Art. ${esc(ohne)}</p></div>
      <div class="z-bild nz-gitter">${suchen}</div>` : ""}
      ${reise ? `<div class="z-text"><h3>Gefragte Verbindungen</h3><p class="z-satz z-klein">Wie oft Besucher die beste Abfahrtszeit zwischen zwei Haltestellen erfragten: ${zahl(reisen)} Mal mit Haltestellen${adresse ? `, dazu ${zahl(adresse)} Mal mit einer Adresse oder Koordinate, die ohne Namen zählt` : ""}. ${esc(ohne)}</p></div>
      <div class="z-bild nz-gitter">${reise}${start}${ziel}</div>` : ""}
      ${tafel ? `<div class="z-text"><h3>Abfahrtstafeln</h3><p class="z-satz z-klein">Für diese Bahnhöfe öffneten Besucher die Tafel. ${esc(ohne)}</p></div>
      <div class="z-bild nz-gitter">${tafel}</div>` : ""}
      ${sichten || herkunft ? `<div class="z-text"><h3>Wie die Seite genutzt wird</h3><p class="z-satz z-klein">Welche Sichten Besucher öffnen und von welchen Seiten sie kommen.</p></div>
      <div class="z-bild nz-gitter">${sichten}${herkunft}</div>` : ""}
      ${wann(n)}
      ${auswahlUndSprache(n)}
      ${antworten(n)}
    </section>`;
  }

  // ---------- Güte der Prognosen (A2) ----------
  const VERKEHRNAME = { zug: "Züge", sbahn: "S-Bahn", stadtbahn: "U-Bahn und Tram", bus: "Bus", faehre: "Fähre", sonst: "Sonstige" };
  const abwStufe = m => m <= 1 ? "gut" : m <= 3 ? "mittel" : "zaeh";
  function prognosen(pr) {
    const g = pr.gesamt;
    if (!g.length || !g[0].halte) return "";
    const erst = g[0], letzt = g[g.length - 1];
    const neig = Math.min(...g.map(x => x.neigung)), neigMin = Math.max(...g.map(x => x.neigung));
    let satz = `${erst.vor_min} Minuten vor der Ankunft lag die Echtzeit im Mittel <em>${zahl(erst.abw_min, 1)} min</em> daneben, ${letzt.vor_min} Minuten vorher <em>${zahl(letzt.abw_min, 1)} min</em>.`;
    if (neig < -0.3) satz += ` Sie war meist zu optimistisch: Die Züge kamen im Mittel ${zahl(-neigMin, 1)} bis ${zahl(-neig, 1)} min später als angekündigt.`;
    else if (neigMin > 0.3) satz += ` Sie war meist zu vorsichtig: Die Züge kamen im Mittel früher als angekündigt.`;
    const band = g.map(x => `<li><span class="z-name">${x.vor_min} min vorher<small>${x.ohne_vorhersage ? `${zahl(x.ohne_vorhersage, 1)} % noch ohne Angabe` : "zu jedem Halt eine Angabe"}</small></span>` +
      `<span class="p-band" role="img" aria-label="${zahl(x.genau1, 0)} % auf 1 Minute genau, ${zahl(x.genau3, 0)} % auf 3 Minuten"><b style="width:${x.genau1}%"></b><i style="width:${Math.max(0, x.genau3 - x.genau1)}%"></i></span>` +
      `<span class="z-wert">${zahl(x.genau1, 0)} %<small>${zahl(x.genau3, 0)} %</small></span></li>`).join("");
    const zeilen = gruppen => gruppen.map(gr => `<tr><th scope="row">${VERKEHRNAME[gr.name] ? esc(VERKEHRNAME[gr.name]) : `<code>${esc(gr.name)}</code>`}</th>` +
      gr.stufen.map(s => `<td data-s="${abwStufe(s.abw_min)}">${zahl(s.abw_min, 1)} min</td>`).join("") + `<td>${zahl(gr.stufen[0].halte)}</td></tr>`).join("");
    const kopf = `<tr><th scope="col"></th>${g.map(x => `<th scope="col">${x.vor_min} min vorher</th>`).join("")}<th scope="col">Halte</th></tr>`;
    return `<section class="z-abschnitt">
      <div class="z-text">
        <h2>Wie gut die Prognosen waren</h2>
        <p class="z-satz">${satz}</p>
        <p class="z-leise">Stichprobe von ${zahl(pr.fahrten)} Fahrten mit Echtzeit. Je Halt: was die Echtzeit so viele Minuten vor der tatsächlichen Ankunft ankündigte; fehlte da noch jede Angabe, zählt der Plan. Dunkel: auf 1 Minute genau, hell: auf 3 Minuten.</p>
      </div>
      <div class="z-bild"><ul class="z-balken p-liste">${band}</ul></div>
      <div class="z-text"><h3>Mittlere Abweichung je Quelle und Verkehrsmittel</h3></div>
      <div class="z-bild"><table class="z-tabelle"><thead>${kopf}</thead><tbody>${zeilen(pr.quellen)}<tr class="z-gruppe"><th colspan="${g.length + 2}" scope="rowgroup">Verkehrsmittel</th></tr>${zeilen(pr.verkehr)}</tbody></table></div>
    </section>`;
  }

  // ---------- Abdeckung je Quelle (B1) ----------
  function abdeckung(z) {
    const q = z.quellen || [];
    if (!q.length) return "";
    const halte = z.gattungen.reduce((s, x) => s + x.halte, 0), mit = z.gattungen.reduce((s, x) => s + x.mit_echtzeit, 0);
    const gesamt = q.reduce((s, x) => s + x.halte, 0) || 1;
    const max = Math.max(1, ...q.flatMap(x => x.stunden));
    const luecken = q.filter(x => x.luecken > 0 && x.stunden.some(n => n > 0));
    let satz = `<em>${zahl(anteil(mit, halte), 1)} %</em> der ${gross(halte)} Halte hatten Echtzeit.`;
    satz += luecken.length ? ` Lücken im Abruf: ${luecken.map(x => `<code>${esc(x.quelle)}</code> ${x.luecken === 1 ? "eine Stunde" : `${x.luecken} Stunden`} ohne Änderung`).join(", ")}.` : " Jede Quelle lieferte in jeder Stunde.";
    const gattungen = z.gattungen.filter(x => x.halte).map(x => balkenZeile(esc(x.gattung), anteil(x.mit_echtzeit, x.halte), 100, `${zahl(anteil(x.mit_echtzeit, x.halte), 0)} %`)).join("");
    const zeilen = q.map(x => {
      const zellen = x.stunden.map((n, h) => `<i class="${n ? "" : "luecke"}" style="${n ? `opacity:${(0.25 + 0.75 * n / max).toFixed(2)}` : ""}" title="${String(h).padStart(2, "0")} Uhr: ${n ? `${zahl(n)} Änderungen` : "keine Änderung"}"></i>`).join("");
      return `<tr><th scope="row"><code>${esc(x.quelle)}</code></th><td>${x.halte ? `${zahl(anteil(x.halte, gesamt), 1)} %` : "–"}</td>` +
        `<td class="q-stunden"><span class="q-band" role="img" aria-label="Änderungen je Stunde, ${x.luecken} Stunden ohne Änderung">${zellen}</span></td>` +
        `<td data-s="${x.frueh + x.spaet ? "mittel" : ""}">${x.frueh + x.spaet ? zahl(x.frueh + x.spaet) : "keine"}</td></tr>`;
    }).join("");
    return `<section class="z-abschnitt">
      <div class="z-text">
        <h2>Abdeckung je Quelle</h2>
        <p class="z-satz z-klein">${satz}</p>
        <p class="z-leise">Anteil: Halte, deren Echtzeit aus dieser Quelle kam. Band: Änderungen je Stunde des Abrufs, eine Stunde ohne Änderung ist rot umrandet. Ausreißer: mehr als ${App.ansicht.zahlen_frueh_min} Minuten zu früh oder unplausibel spät.</p>
      </div>
      <div class="z-bild">
        <table class="z-tabelle q-tabelle"><thead><tr><th scope="col">Quelle</th><th scope="col">Anteil</th><th scope="col">Änderungen je Stunde</th><th scope="col">Ausreißer</th></tr></thead><tbody>${zeilen}</tbody></table>
      </div>
      <div class="z-text"><h3>Echtzeit je Gattung</h3></div>
      <div class="z-bild"><ul class="z-balken">${gattungen}</ul></div>
    </section>`;
  }

  function quellen(s) {
    if (!s) return "";
    const e = s.echtzeit || [], eMax = Math.max(1, ...e.map(x => x.aenderungen));
    const tab = (s.tabellen || []).slice(0, App.ansicht.zahlen_tabellen), tMax = Math.max(1, ...tab.map(x => x.bytes));
    return `<section class="z-abschnitt">
      <div class="z-text">
        <h2>Woher die Daten kommen</h2>
        <p class="z-satz z-klein">Heute meldeten ${e.length === 1 ? "eine Echtzeitquelle" : `${zahl(e.length)} Echtzeitquellen`} zusammen <em id="zQuellenSumme">${gross(e.reduce((n, x) => n + x.aenderungen, 0))}</em> Änderungen.${s.autobahn ? ` Dazu kommen ${zahl(Object.values(s.autobahn).reduce((n, x) => n + x, 0))} Ereignisse auf Autobahnen` : ""}${s.warnungen ? ` und ${zahl(s.warnungen)} aktuelle Warnungen` : ""}${s.autobahn ? "." : ""}</p>
      </div>
      <div class="z-bild">
        <table class="z-tabelle">
          <thead><tr><th scope="col">Echtzeitquelle</th><th scope="col">Änderungen heute</th><th scope="col">Fahrten</th><th scope="col">je Sekunde</th></tr></thead>
          <tbody>${e.map(x => `<tr data-q="${esc(x.quelle)}"><th scope="row"><code>${esc(x.quelle)}</code></th><td class="z-zahlbalken"><span class="z-spur"><b style="width:${x.aenderungen / eMax * 100}%"></b></span><span class="z-n">${gross(x.aenderungen)}</span></td><td>${zahl(x.fahrten)}</td><td class="z-r">${x.aenderungen_je_s > 0 ? zahl(x.aenderungen_je_s, 0) : "–"}</td></tr>`).join("")}</tbody>
        </table>
        <table class="z-tabelle">
          <thead><tr><th scope="col">Tabelle</th><th scope="col">auf der Platte</th><th scope="col">Zeilen</th></tr></thead>
          <tbody>${tab.map(x => `<tr data-t="${esc(x.name)}"><th scope="row"><code>${esc(x.name)}</code></th><td class="z-zahlbalken"><span class="z-spur"><b style="width:${x.bytes / tMax * 100}%"></b></span><span class="z-n">${bytesText(x.bytes)}</span></td><td class="z-z">${gross(x.zeilen)}</td></tr>`).join("")}</tbody>
        </table>
      </div>
    </section>`;
  }

  // ---------- Livezahlen: Datenpunkte, Quellen und Tabellen laufend aktualisieren (GET /start/live) ----------
  let liveUhr = 0, aufUhr = 0, livePrognosen = "";
  function wendeLiveAn(d) {
    zaehler = { zeilen: Math.max(d.zeilen_gesamt, angezeigt.zeilen), bytes: d.bytes_gesamt, rate: d.zeilen_je_s || 0, bRate: d.bytes_je_s || 0, alter: 0, t0: performance.now() };
    if ($("zRate")) {
      $("zRate").textContent = zahl(d.zeilen_je_s, 0); $("zRateTeil").hidden = !(d.zeilen_je_s > 0);
      $("zRateTeil").title = `Mittel der letzten ${d.fenster_s >= 90 ? `${zahl(d.fenster_s / 60, 1)} Minuten` : `${zahl(d.fenster_s, 0)} Sekunden`}; die Quellen liefern in Paketen. Live: die Zahlen werden laufend aktualisiert.`;
    }
    if (!schleife) starteZaehler();
    const zeilen = [...document.querySelectorAll("#zahlenInhalt tr[data-t]")], tMax = Math.max(1, ...zeilen.map(r => (d.tabellen.find(x => x.name === r.dataset.t) || { bytes: 0 }).bytes));
    for (const r of zeilen) {
      const t = d.tabellen.find(x => x.name === r.dataset.t);
      if (!t) continue;
      r.querySelector(".z-n").textContent = bytesText(t.bytes);
      r.querySelector(".z-z").textContent = gross(t.zeilen);
      r.querySelector(".z-spur b").style.width = `${t.bytes / tMax * 100}%`;
    }
    const qs = [...document.querySelectorAll("#zahlenInhalt tr[data-q]")], qMax = Math.max(1, ...qs.map(r => (d.echtzeit.find(x => x.quelle === r.dataset.q) || { aenderungen: 0 }).aenderungen));
    for (const r of qs) {
      const q = d.echtzeit.find(x => x.quelle === r.dataset.q);
      if (!q) continue;
      r.querySelector(".z-n").textContent = gross(q.aenderungen);
      r.querySelector(".z-r").textContent = q.je_s > 0 ? zahl(q.je_s, 0) : "–";
      r.querySelector(".z-spur b").style.width = `${q.aenderungen / qMax * 100}%`;
    }
    if ($("zQuellenSumme")) $("zQuellenSumme").textContent = gross(d.echtzeit.reduce((n, x) => n + x.aenderungen, 0));
  }
  async function live() {
    if (App.a.sicht !== "zahlen" || document.hidden || !$("zZeilen")) return;
    try { wendeLiveAn(await App.hole("/start/live", undefined, { still: true })); } catch { /* der nächste Takt versucht es erneut */ }
  }
  // alle Abschnitte im Hintergrund neu laden, wenn niemand etwas bedient (Fokus im Inhalt) und die Seite sichtbar ist
  function auffrischen() {
    if (App.a.sicht !== "zahlen" || document.hidden || nr === 0) return;
    const f = document.activeElement;
    if (f && f !== document.body && $("zahlenInhalt").contains(f)) return;
    lade(true);
  }
  function starteLive() {
    stoppeLive();
    const an = App.ansicht;
    if (an.zahlen_live_ms) { liveUhr = setInterval(live, an.zahlen_live_ms); live(); }
    if (an.zahlen_auffrischen_s) aufUhr = setInterval(auffrischen, an.zahlen_auffrischen_s * 1000);
  }
  function stoppeLive() { clearInterval(liveUhr); clearInterval(aufUhr); liveUhr = aufUhr = 0; }

  async function lade(still = false) {
    const meine = ++nr, tag = App.a.von, grund = "Die Zahlen werden zusammengestellt …";
    if (!still) $("s-zahlen").classList.add("laed");
    const opt = { grund, still };
    const [z, s, zh, nz] = await Promise.allSettled([App.hole("/muster/zahlen?tag=" + encodeURIComponent(tag), undefined, opt), App.hole("/start/zahlen", undefined, opt),
      App.hole("/muster/zusammenhang?tag=" + encodeURIComponent(tag), undefined, opt), App.hole("/muster/nutzung", undefined, opt)]);
    // Güte der Prognosen rechnet länger: kommt nach, wenn sie fertig ist; beim Auffrischen bleibt die geladene stehen
    if (!still) {
      livePrognosen = "";
      App.hole("/karte/prognosen?tag=" + encodeURIComponent(tag), undefined, { grund: "Die Prognosen werden geprüft …" })
        .then(pr => { if (meine === nr && $("zahlenPrognosen")) { livePrognosen = prognosen(pr); $("zahlenPrognosen").outerHTML = livePrognosen; } })
        .catch(e => { if (meine === nr && $("zahlenPrognosen")) $("zahlenPrognosen").innerHTML = `<div class="z-text"><h2>Wie gut die Prognosen waren</h2><p class="z-leise">${esc(e.message)}</p></div>`; });
    }
    if (meine !== nr) return;
    if (!still) $("s-zahlen").classList.remove("laed");
    if (z.status !== "fulfilled") { if (!still) App.zeigeFehler(z.reason.message); return; }
    if (!still) App.zeigeFehler("");
    const stand = s.status === "fulfilled" ? s.value : null;
    const titel = tag === App.heute() ? "heute" : tag === App.gestern() ? "gestern" : `am ${App.tagLang(tag)}`;
    const platz = `<section class="z-abschnitt" id="zahlenPrognosen"><div class="z-text"><h2>Wie gut die Prognosen waren</h2><p class="z-leise">Die Prognosen werden geprüft: je Halt, was die Echtzeit vorher ankündigte und wann der Zug kam …</p></div></section>`;
    const inhalt = $("zahlenInhalt");
    if (still) inhalt.classList.add("ohne-bewegung"); // der neue Inhalt ersetzt den alten, ohne dass Säulen und Balken neu wachsen
    inhalt.innerHTML = kopf(stand) + fahrten(z.value, titel) + spaet(z.value) + tage(z.value) + (zh.status === "fulfilled" ? woche(zh.value) + zusammenhang(zh.value) : "") + anlagen({ ...z.value.anlagen, aufzeichnung_ab: stand ? stand.aufzeichnung_ab : "" }) + (still && livePrognosen ? livePrognosen : platz) + (nz.status === "fulfilled" ? nutzung(nz.value) : "") + abdeckung(z.value) + quellen(stand) +
      `<p class="quelle fuss">Gilt für ganz Deutschland; die Filter der Auswahl wirken hier nicht, der Tag schon. Fahrplan und Echtzeit: DELFI (CC BY 4.0), IRIS und FaSta der DB.</p>`;
    if (still) requestAnimationFrame(() => requestAnimationFrame(() => inhalt.classList.remove("ohne-bewegung")));
    if (z.value.anlagen && z.value.anlagen.typen.length) Aufzuege.richteVerlaufEin(inhalt, z.value.anlagen);
    if (stand) starteZaehler();
    live(); // die Livezahlen gleich einsetzen: der neue Kopf zeigt sonst die Rate der letzten Minute
  }

  function start() {
    $("zahlenInhalt").addEventListener("click", e => {
      if (Aufzuege.schalteBahnhoefe(e)) return;
      const w = e.target.closest("button[data-sicht]");
      if (w) { App.wechsleSicht(w.dataset.sicht); return; }
      const b = e.target.closest("button[data-tag]");
      if (b) App.setze({ von: b.dataset.tag, bis: b.dataset.tag });
    });
    App.beiSicht(s => { if (s === "zahlen") { if (zaehler) starteZaehler(); starteLive(); } else { stoppeZaehler(); stoppeLive(); } });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) live(); });
    if (App.a.sicht === "zahlen") starteLive();
  }
  App.modul("zahlen", { start, lade: () => lade() });
  return { dauer, spanne, stufenName, balkenZeile };
})();
