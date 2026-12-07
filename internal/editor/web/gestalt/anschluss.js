// Anschlusssicherheit im Überblick: wie oft geplante Umstiege am gewählten Bahnhof hielten (/karte/anschluesse),
// je Linienpaar, die häufigsten und die unsichersten.
"use strict";
(() => {
  const { $, esc, zahl } = FS;
  let nr = 0;
  const bahnhof = () => {
    const f = App.a.filter.find(x => x.dimension === "bahnhof" && x.operator === "ist" && x.werte.length === 1);
    return f ? f.werte[0] : "";
  };
  const stufe = v => v >= App.ansicht.gut_ab ? "gut" : v >= App.ansicht.mittel_ab ? "mittel" : "zaeh";
  const VERKEHR = { zug: "Zügen", sbahn: "S-Bahnen", stadtbahn: "U-Bahnen und Trams", bus: "Bussen", faehre: "Fähren", sonst: "sonstigen" };

  function zeile(x) {
    const n = x.geplant + x.ausfall, anteil = n ? x.gehalten / n * 100 : 0;
    const zusatz = [`Puffer laut Plan ${zahl(x.puffer_min)} min`];
    if (x.verlust_min) zusatz.push(`wenn er riss, fehlten meist ${zahl(x.verlust_min)} min`);
    if (x.ausfall) zusatz.push(`${x.ausfall}-mal fiel ein Zug aus`);
    return `<li><span class="a-paar"><b>${esc(x.von)}</b> aus ${esc(x.herkunft)} → <b>${esc(x.nach)}</b> nach ${esc(x.ziel)}<small>${zusatz.join(" · ")}</small></span>` +
      `<span class="a-wert" data-s="${stufe(anteil)}"><b>${x.gehalten} von ${n}</b><span class="z-spur"><b data-s="${stufe(anteil)}" style="width:${anteil}%"></b></span></span></li>`;
  }

  async function lade() {
    const b = bahnhof();
    $("anschluss").hidden = !b || App.a.sicht !== "ueberblick";
    if ($("anschluss").hidden) return;
    const meine = ++nr;
    $("anschlussSatz").textContent = "Die Umstiege werden ausgewertet …";
    $("anschlussHaeufig").innerHTML = ""; $("anschlussWacklig").innerHTML = "";
    try {
      const d = await App.hole("/karte/anschluesse?" + new URLSearchParams({ bahnhof: b, von: App.a.von, bis: App.a.bis }), undefined, { grund: "Die Umstiege werden ausgewertet …" });
      if (meine !== nr) return;
      const mit = d.geplant - d.ohne_daten, anteil = mit ? d.gehalten / mit * 100 : 0;
      const art = (App.konfig.anschluss_verkehr || []).map(v => VERKEHR[v] || v).join(" und ");
      $("anschlussSatz").innerHTML = mit
        ? `Von <em>${zahl(mit)}</em> geplanten Umstiegen zwischen ${esc(art)} mit mindestens ${d.umstieg_min} Minuten hielten <em>${zahl(anteil, 0)} %</em>.${d.ausfall ? ` ${zahl(d.ausfall)}-mal fiel dabei ein Zug aus.` : ""}`
        : esc(d.hinweise[0] || "Für diesen Bahnhof liegen keine Umstiege mit Echtzeit vor.");
      $("anschlussHaeufig").innerHTML = d.haeufig.map(zeile).join("");
      $("anschlussWacklig").innerHTML = d.wacklig.map(zeile).join("") || `<li class="t-leer">Alle häufigen Umstiege hielten.</li>`;
      $("anschlussWackligKopf").hidden = !d.haeufig.length;
      $("anschlussQuelle").textContent = `Als Umstieg zählt jedes Paar aus ankommendem und abfahrendem Zug mit ${d.umstieg_min} bis ${d.fenster_min} Minuten laut Plan; er hielt, wenn nach den echten Zeiten noch ${d.umstieg_min} Minuten blieben.${d.ohne_daten ? ` ${zahl(d.ohne_daten)} Umstiege ohne Echtzeit eines Zuges zählen nicht mit.` : ""}`;
    } catch (e) {
      if (meine === nr) $("anschlussSatz").textContent = e.message;
    }
  }
  function start() {
    App.beiAuswahl(lade);
    App.beiSicht(s => { if (s === "ueberblick") lade(); });
  }
  App.modul("anschluss", { start, lade() {} }); // keine eigene Sicht
})();
