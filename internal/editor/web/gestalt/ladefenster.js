// Ladefenster: Dauert eine Ladung länger als editor.ansicht_lade_fenster_ab_ms, erscheint ein Fenster mit dem Hinweis,
// dass es gerade etwas dauert, und mit jeder Abfrage der Ladung (Name, Pfad, Laufzeit, fertig oder nicht). Es schließt
// sich editor.ansicht_lade_fenster_nachlauf_ms nach der letzten Antwort; „Im Hintergrund weiterladen“ oder Esc
// schließen es sofort, bis zur nächsten Ladung. Pfade aus editor.ansicht_lade_fenster_ohne (etwa die Suche beim
// Tippen) lösen es nie aus.
"use strict";
(() => {
  const { $, esc, zahl } = FS;
  const ladung = new Map(); // id → Meldung der Anfrage (App.beiLaden)
  let uhr = 0, zeigen = 0, zu = 0, weggeklickt = false;

  const ohne = url => (App.ansicht.lade_fenster_ohne || []).some(p => url.split("?")[0] === p);
  const laufend = () => [...ladung.values()].filter(x => x.zustand === "laeuft");
  const sekunden = ms => `${zahl(ms / 1000, 1)} s`;
  const dialog = () => $("ladeFenster");

  function zeichne() {
    const alle = [...ladung.values()], offen = alle.filter(x => x.zustand === "laeuft"), fertig = alle.length - offen.length;
    const jetzt = performance.now();
    const laengste = offen.reduce((m, x) => Math.max(m, jetzt - x.start), 0);
    const nochmal = alle.some(x => x.versuch > 0 && x.zustand === "laeuft");
    $("lfSatz").textContent = offen.length
      ? `${offen.length === 1 ? "Eine Abfrage läuft" : `${zahl(offen.length)} Abfragen laufen`} seit ${sekunden(laengste)}.` +
        (nochmal ? " Der Server ist gerade ausgelastet, ein neuer Versuch läuft." : "")
      : "Alles geladen.";
    $("lfZahl").textContent = `${zahl(fertig)} von ${zahl(alle.length)}`;
    const spur = $("lfSpur");
    spur.setAttribute("aria-valuemax", String(alle.length));
    spur.setAttribute("aria-valuenow", String(fertig));
    spur.firstElementChild.style.width = `${alle.length ? fertig / alle.length * 100 : 0}%`;
    // laufende zuerst, die längste oben; fertige darunter
    const reihe = [...offen.sort((a, b) => a.start - b.start), ...alle.filter(x => x.zustand !== "laeuft")];
    $("lfListe").innerHTML = reihe.map(x => `<li data-z="${x.zustand}"><i aria-hidden="true"></i>` +
      `<span class="lp-name">${esc(App.ladeName(x.url, x.grund))}</span>` +
      `<code>${x.methode} ${esc(x.url.split("?")[0])}</code>` +
      `<span class="lp-zeit">${x.zustand === "laeuft" ? sekunden(jetzt - x.start) + (x.versuch ? ` · Versuch ${x.versuch + 1}` : "") : sekunden(x.ms)}</span>` +
      `<span class="lp-groesse">${x.zustand === "fertig" ? "fertig" : x.zustand === "fehler" ? "Fehler" : x.zustand === "abgebrochen" ? "abgebrochen" : ""}</span></li>`).join("");
  }

  function oeffne() {
    zeigen = 0;
    if (weggeklickt || !laufend().length || dialog().open) return;
    zeichne();
    dialog().showModal();
    for (const n of new Set(laufend().map(x => App.ladeName(x.url, x.grund)))) App.melde("langsam", n); // was so lange dauerte, dass das Fenster erschien
    clearInterval(uhr);
    uhr = setInterval(zeichne, 100);
  }

  function schliesse() {
    clearInterval(uhr);
    if (dialog().open) dialog().close();
  }

  function start() {
    $("lfWeiter").addEventListener("click", () => { weggeklickt = true; schliesse(); });
    dialog().addEventListener("cancel", () => { weggeklickt = true; clearInterval(uhr); }); // Esc
    App.beiLaden(e => {
      if (!App.ansicht || ohne(e.url)) return; // beim Start fehlen die Einstellungen der Ansicht noch
      ladung.set(e.id, e);
      clearTimeout(zu);
      if (laufend().length) {
        if (!zeigen && !dialog().open && !weggeklickt) zeigen = setTimeout(oeffne, App.ansicht.lade_fenster_ab_ms);
        if (dialog().open) zeichne();
        return;
      }
      // Ladung zu Ende: Fenster kurz mit „Alles geladen“ stehen lassen, dann für die nächste Ladung zurücksetzen
      clearTimeout(zeigen); zeigen = 0;
      if (dialog().open) zeichne();
      zu = setTimeout(() => { schliesse(); ladung.clear(); weggeklickt = false; }, dialog().open ? App.ansicht.lade_fenster_nachlauf_ms : 0);
    });
  }
  App.modul("ladefenster", { start, lade() {} }); // keine eigene Sicht
})();
