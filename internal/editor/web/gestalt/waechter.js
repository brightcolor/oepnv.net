// Aufzug-Wächter (V5): Bahnhöfe beobachten, nur im Browser (localStorage, ohne Konto). Beim Öffnen des Überblicks
// zeigt ein Hinweis, welche Aufzüge und Rolltreppen der beobachteten Bahnhöfe seit dem letzten Besuch ausfielen oder
// wieder liefen (/muster/anlagen/meldungen). Je Bahnhof gibt es den Atom-Feed zum Abonnieren.
"use strict";
(() => {
  const { $, esc } = FS;
  const SPEICHER = "fahrtenschreiber-waechter";
  let gezeigt = false;

  const lies = () => { try { const o = JSON.parse(localStorage.getItem(SPEICHER) || "{}"); return o && typeof o === "object" && !Array.isArray(o) ? o : {}; } catch { return {}; } };
  const schreib = o => { try { localStorage.setItem(SPEICHER, JSON.stringify(o)); return true; } catch { return false; } };
  const bahnhof = () => {
    const f = App.a.filter.find(x => x.dimension === "bahnhof" && x.operator === "ist" && x.werte.length === 1);
    return f ? f.werte[0] : "";
  };
  const zeit = iso => new Date(iso).toLocaleString("de-DE", { timeZone: App.konfig.zeitzone, weekday: "short", hour: "2-digit", minute: "2-digit" });
  const dauer = h => h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${String(Math.round(h * 10) / 10).replace(".", ",")} h` : `${String(Math.round(h / 2.4) / 10).replace(".", ",")} Tagen`;

  function knoepfe() {
    const b = bahnhof(), w = lies();
    $("aufzugWache").hidden = $("aufzugFeed").hidden = !b;
    if (!b) return;
    const an = !!w[b];
    $("aufzugWache").setAttribute("aria-pressed", String(an));
    $("aufzugWache").lastElementChild.textContent = an ? "Wird beobachtet" : "Beobachten";
    $("aufzugFeed").href = "/muster/anlagen/meldungen?" + new URLSearchParams({ bahnhof: b, format: "atom" });
  }

  // Hinweis oben im Überblick: Wechsel seit dem letzten Besuch, einmal je Seitenaufruf
  async function hinweis() {
    if (gezeigt) return;
    gezeigt = true;
    const w = lies(), namen = Object.keys(w);
    if (!namen.length) return;
    const zeilen = [];
    const jetzt = new Date().toISOString();
    await Promise.all(namen.map(async n => {
      try {
        const m = await App.hole("/muster/anlagen/meldungen?" + new URLSearchParams({ bahnhof: n }), undefined, { grund: "Beobachtete Bahnhöfe werden geprüft …" });
        const neu = m.meldungen.filter(x => !w[n].gesehen || x.zeit > w[n].gesehen);
        for (const x of neu) zeilen.push({ n, x });
        w[n].gesehen = jetzt;
      } catch { /* ein Bahnhof ohne Antwort: beim nächsten Besuch erneut */ }
    }));
    schreib(w);
    if (!zeilen.length) return;
    zeilen.sort((a, b) => b.x.zeit.localeCompare(a.x.zeit));
    $("waechter").hidden = false;
    $("waechter").innerHTML = `<div class="wa-kopf"><b>Seit deinem letzten Besuch</b><button type="button" class="knopf-icon" id="waechterZu" aria-label="Hinweis schließen"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3L3 9"/></svg></button></div>` +
      `<ul>${zeilen.slice(0, App.ansicht.waechter_zeilen).map(({ n, x }) => `<li data-s="${x.status === "aus" ? "zaeh" : "gut"}"><i aria-hidden="true"></i><span><b>${esc(n)}</b>: ${esc(x.typ)} ${esc(x.beschreibung)} ${x.status === "aus" ? "außer Betrieb" : `wieder in Betrieb${x.dauer_h != null ? ` nach ${dauer(x.dauer_h)}` : ""}`}</span><time>${esc(zeit(x.zeit))}</time></li>`).join("")}</ul>`;
    $("waechterZu").addEventListener("click", () => { $("waechter").hidden = true; });
  }

  function start() {
    $("aufzugWache").addEventListener("click", () => {
      const b = bahnhof();
      if (!b) return;
      const w = lies();
      if (w[b]) delete w[b]; else w[b] = { gesehen: new Date().toISOString() };
      if (!schreib(w)) App.zeigeFehler("Der Browser erlaubt hier kein Speichern, etwa im privaten Fenster. Den Feed abonnieren, um den Bahnhof zu beobachten.");
      knoepfe();
    });
    App.beiAuswahl(knoepfe);
    App.beiSicht(s => { if (s === "ueberblick") { knoepfe(); hinweis(); } });
  }
  App.modul("waechter", { start, lade() {} }); // keine eigene Sicht
})();
