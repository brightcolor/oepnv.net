// Bahntafel im Überblick: Abfahrten oder Ankünfte des gewählten Bahnhofs wie am Gleis (/karte/tafel). Heute zeigt
// sie „jetzt“ und frischt sich auf (editor.ansicht_tafel_auffrischen_s); an anderen Tagen eine wählbare Uhrzeit,
// wahlweise was geschah oder wie die Tafel es damals zeigte. Ein Knopf öffnet sie groß.
"use strict";
(() => {
  const { $, esc } = FS;
  const VERKEHR = [["", "Alle"], ["zug", "Züge"], ["sbahn", "S-Bahn"], ["stadtbahn", "U-Bahn, Tram"], ["bus", "Bus"]];
  const st = { art: "ab", verkehr: "", zeit: "", wissen: "ist" };
  let nr = 0, takt = 0, uhrTakt = 0, letzte = null;

  const bahnhof = () => {
    const f = App.a.filter.find(x => x.dimension === "bahnhof" && x.operator === "ist" && x.werte.length === 1);
    return f ? f.werte[0] : "";
  };
  const heute = () => App.a.von === App.heute() && App.a.von === App.a.bis;
  const live = () => heute() && !st.zeit;
  const zone = () => App.konfig.zeitzone;
  // „2026-10-09 18:00“ in der Zeitzone der Auskunft
  const zeitText = d => d.toLocaleString("sv-SE", { timeZone: zone() }).slice(0, 16);
  const uhr = iso => iso.slice(11, 16);
  const tol = () => App.vz.toleranz_vorgabe_min;
  const stufe = v => v == null ? "" : v <= tol() ? "gut" : v <= 3 * tol() ? "mittel" : "zaeh";
  const HINWEIS = { ausgefallen: "fällt aus", halt_entfaellt: "Halt entfällt", ohne_echtzeit: "ohne Echtzeit" };

  function zeile(z) {
    const weg = z.status === "ausgefallen" || z.status === "halt_entfaellt";
    const v = z.verspaetung_min;
    const ist = z.ist && !weg ? `<i data-s="${stufe(v)}">${v ? uhr(z.ist) : "pünktlich"}</i>` : "";
    const gleis = z.gleis_ist ? `<s>${esc(z.gleis)}</s><b class="t-wechsel">${esc(z.gleis_ist)}</b>` : z.gleis ? `<b>${esc(z.gleis)}</b>` : "";
    const hinweis = HINWEIS[z.status] || (z.gleis_ist ? `Gleiswechsel auf ${esc(z.gleis_ist)}` : v != null && v > tol() ? `etwa ${Math.round(v)} min später` : "");
    return `<li class="t-zeile${weg ? " weg" : ""}" data-status="${z.status}">` +
      `<span class="t-zeit"><b>${uhr(z.soll)}</b>${ist}</span>` +
      `<span class="t-zug"><b>${esc(z.linie)}</b>${z.nummer && !z.linie.includes(z.nummer) ? `<small>${esc(z.nummer)}</small>` : ""}</span>` +
      `<span class="t-ziel"><b>${esc(z.richtung)}</b>${z.ueber.length ? `<small>${st.art === "an" ? "von" : "über"} ${z.ueber.map(esc).join(" · ")}</small>` : ""}</span>` +
      `<span class="t-gleis" aria-label="Gleis">${gleis}</span>` +
      (hinweis ? `<span class="t-hinweis" data-s="${weg ? "zaeh" : z.gleis_ist ? "mittel" : stufe(v)}">${hinweis}</span>` : "") + "</li>";
  }

  function zeichne() {
    const t = letzte;
    if (!t) return;
    const art = st.art === "an" ? "Ankünfte" : "Abfahrten";
    $("tafelTitel").textContent = art;
    const tag = App.tagLang(App.a.von);
    $("tafelStand").textContent = t.wissen === "jetzt" ? `Stand ${uhr(t.zeit)} Uhr, frischt sich jede ${App.ansicht.tafel_auffrischen_s === 60 ? "Minute" : `${App.ansicht.tafel_auffrischen_s} Sekunden`} auf.`
      : t.wissen === "stand" ? `So zeigte die Tafel es am ${tag} um ${uhr(t.zeit)} Uhr.` : `Was am ${tag} ab ${uhr(t.zeit)} Uhr geschah.`;
    const leer = `<li class="t-leer">${esc(t.hinweise[0] || "Keine Züge in diesem Zeitraum.")}</li>`;
    $("tafelListe").innerHTML = t.zeilen.length ? t.zeilen.map(zeile).join("") : leer;
    $("tafelQuelle").textContent = t.gleise ? "Zeiten: DELFI und IRIS (DB). Gleise: IRIS." : "Zeiten: DELFI und IRIS (DB). Für diesen Bahnhof kennt IRIS keine Gleise.";
    if ($("tafelDialog").open) {
      $("tafelDialogTitel").innerHTML = `${esc(t.bahnhof)} <span>${art}</span>`;
      $("tafelListeGross").innerHTML = t.zeilen.length ? t.zeilen.map(zeile).join("") : leer;
    }
  }

  async function lade() {
    clearTimeout(takt);
    const b = bahnhof();
    $("tafel").hidden = !b || App.a.sicht !== "ueberblick";
    if ($("tafel").hidden) { letzte = null; return; }
    const meine = ++nr;
    $("tafelZeitwahl").hidden = live();
    const zeit = live() ? "" : st.zeit || `${App.a.von} ${String(App.ansicht.lage_stunde).padStart(2, "0")}:00`;
    if (!live()) $("tafelUhr").value = zeit.slice(11, 16);
    const q = new URLSearchParams({ bahnhof: b, art: st.art });
    if (zeit) { q.set("zeit", zeit); q.set("wissen", st.wissen); }
    if (st.verkehr) q.set("verkehr", st.verkehr);
    $("tafel").classList.add("laed");
    try {
      const t = await App.hole("/karte/tafel?" + q, undefined, { grund: "Die Tafel wird zusammengestellt …" });
      if (meine !== nr) return;
      letzte = t;
      zeichne();
    } catch (e) {
      if (meine === nr) $("tafelListe").innerHTML = `<li class="t-leer">${esc(e.message)}</li>`;
    } finally {
      if (meine === nr) {
        $("tafel").classList.remove("laed");
        if (live()) takt = setTimeout(lade, App.ansicht.tafel_auffrischen_s * 1000);
      }
    }
  }

  function blaettere(richtung) {
    if (!letzte) return;
    let d;
    if (richtung > 0 && letzte.zeilen.length) d = new Date(Date.parse(letzte.zeilen[letzte.zeilen.length - 1].soll) + 60000);
    else d = new Date(Date.parse(letzte.zeit) + richtung * 3600000);
    st.zeit = zeitText(d);
    if (st.zeit.slice(0, 10) !== App.a.von) { App.setze({ von: st.zeit.slice(0, 10), bis: st.zeit.slice(0, 10) }); return; }
    lade();
  }

  function waehle(gruppe, attr, wert) {
    for (const b of $(gruppe).querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset[attr] === wert));
  }

  function start() {
    $("tafelVerkehr").innerHTML = VERKEHR.map(([k, n]) => `<button type="button" data-verkehr="${k}" aria-pressed="${k === st.verkehr}">${n}</button>`).join("");
    $("tafelArt").addEventListener("click", e => { const b = e.target.closest("[data-art]"); if (b) { st.art = b.dataset.art; waehle("tafelArt", "art", st.art); lade(); } });
    $("tafelVerkehr").addEventListener("click", e => { const b = e.target.closest("[data-verkehr]"); if (b) { st.verkehr = b.dataset.verkehr; waehle("tafelVerkehr", "verkehr", st.verkehr); lade(); } });
    $("tafelWissen").addEventListener("click", e => { const b = e.target.closest("[data-wissen]"); if (b) { st.wissen = b.dataset.wissen; waehle("tafelWissen", "wissen", st.wissen); lade(); } });
    $("tafelUhr").addEventListener("change", () => { if ($("tafelUhr").value) { st.zeit = `${App.a.von} ${$("tafelUhr").value}`; lade(); } });
    $("tafelFrueher").addEventListener("click", () => blaettere(-1));
    $("tafelSpaeter").addEventListener("click", () => blaettere(1));
    $("tafelJetzt").addEventListener("click", () => { st.zeit = ""; if (heute()) lade(); else App.setze({ von: App.heute(), bis: App.heute() }); });
    $("tafelGross").addEventListener("click", () => {
      $("tafelDialog").showModal();
      zeichne();
      const tick = () => { $("tafelUhrGross").textContent = new Date().toLocaleTimeString("de-DE", { timeZone: zone(), hour: "2-digit", minute: "2-digit" }); };
      tick(); clearInterval(uhrTakt); uhrTakt = setInterval(tick, 1000);
    });
    $("tafelZu").addEventListener("click", () => $("tafelDialog").close());
    $("tafelDialog").addEventListener("close", () => clearInterval(uhrTakt));
    App.beiAuswahl(() => { st.zeit = ""; lade(); });
    App.beiSicht(s => { if (s === "ueberblick") lade(); else clearTimeout(takt); });
  }
  App.modul("tafel", { start, lade() {} }); // keine eigene Sicht: start meldet die Hörer an, bevor die Anwendung die Auswahl setzt
})();
