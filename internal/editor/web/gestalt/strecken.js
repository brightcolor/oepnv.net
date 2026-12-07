// Meine Strecken (V4): gemerkte Verbindungen mit eigener Abfahrtszeit, nur im Browser (localStorage, ohne Konto).
// Je Strecke ein Feld je aufgezeichnetem Tag (pünktlich oder +X min) und ein Wochenrückblick; die Daten kommen aus
// /reise/zeiten für die Stunde der Abfahrt (die Auskunft merkt sich die Strecke und ergänzt sie nachts).
"use strict";
(() => {
  const { $, esc, zahl } = FS;
  const SPEICHER = "fahrtenschreiber-strecken";
  const KREUZ = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3L3 9"/></svg>';
  let nr = 0;

  const lies = () => { try { const l = JSON.parse(localStorage.getItem(SPEICHER) || "[]"); return Array.isArray(l) ? l : []; } catch { return []; } };
  const schreib = l => { try { localStorage.setItem(SPEICHER, JSON.stringify(l)); return true; } catch { return false; } };
  const tol = () => App.vz.toleranz_vorgabe_min;
  const tagKurz = s => { const d = new Date(s + "T12:00:00Z"); return { wt: d.toLocaleDateString("de-DE", { weekday: "short", timeZone: "UTC" }).replace(".", ""), tag: `${d.getUTCDate()}.${d.getUTCMonth() + 1}.` }; };
  const dauer = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`;

  function merke(f, ab) {
    const l = lies();
    const neu = { von: f.von, nach: f.nach, ab, tage: f.tage };
    if (l.some(x => x.von === neu.von && x.nach === neu.nach && x.ab === neu.ab)) return "Diese Strecke ist schon gemerkt.";
    if (l.length >= App.ansicht.strecken_max) return `Höchstens ${App.ansicht.strecken_max} Strecken lassen sich merken. Erst eine entfernen.`;
    l.push(neu);
    return schreib(l) ? "" : "Der Browser erlaubt hier kein Speichern, etwa im privaten Fenster. Die Strecke bleibt bis zum Neuladen sichtbar.";
  }

  async function zeige() {
    const l = lies(), ziel = $("meineStrecken");
    ziel.hidden = !l.length;
    if (!l.length) return;
    const meine = ++nr;
    ziel.innerHTML = `<h2 class="ms-titel">Meine Strecken</h2><ol class="ms-liste">${l.map((s, i) => `<li class="ms-karte" data-i="${i}">
      <div class="ms-kopf"><b>${esc(s.von)} → ${esc(s.nach)}</b><span>ab ${esc(s.ab)} Uhr</span>
        <button type="button" class="knopf-icon ms-weg" data-weg="${i}" aria-label="Strecke ${esc(s.von)} → ${esc(s.nach)} entfernen" title="Entfernen">${KREUZ}</button></div>
      <p class="ms-satz">Die Tage werden zusammengestellt …</p><ol class="ms-tage"></ol></li>`).join("")}</ol>`;
    await Promise.all(l.map(async (s, i) => {
      const karte = ziel.querySelector(`.ms-karte[data-i="${i}"]`);
      const h = +s.ab.slice(0, 2);
      try {
        // im üblichen Zeitfenster teilt die Strecke die gespeicherten Ergebnisse der Sicht Reise; sonst die eine Stunde
        const fenster = h >= App.konfig.reise_von_stunde && h < App.konfig.reise_bis_stunde ? {} : { von_h: h, bis_h: Math.min(24, h + 1) };
        const z = await App.reiseZeiten({ von: s.von, nach: s.nach, ...fenster, tage: s.tage || "alle" });
        if (meine !== nr) return;
        const raster = z.raster_min, minuten = +s.ab.slice(0, 2) * 60 + +s.ab.slice(3, 5);
        const slot = z.abfahrten.reduce((a, b) => { const m = +b.ab.slice(0, 2) * 60 + +b.ab.slice(3, 5); return m <= minuten && (!a || m > +a.ab.slice(0, 2) * 60 + +a.ab.slice(3, 5)) ? b : a; }, null) || z.abfahrten[0];
        const f = slot.fahrten.filter(x => x.soll_min != null);
        const mehr = f.map(x => x.ist_min == null ? null : x.ist_min - x.soll_min);
        const gut = mehr.filter(m => m != null && m <= tol()).length, nie = mehr.filter(m => m == null).length;
        const spaet = mehr.filter(m => m != null).sort((a, b) => a - b);
        const mitte = spaet.length ? spaet[Math.floor((spaet.length - 1) / 2)] : null;
        karte.querySelector(".ms-satz").innerHTML = f.length
          ? `Abfahrt ${esc(slot.ab)}${raster > 1 && slot.ab !== s.ab ? ` (Raster ${raster} min)` : ""}: an <em>${gut} von ${f.length}</em> Tagen höchstens ${tol()} Minuten später als geplant${mitte != null ? `, typisch ${mitte > 0 ? `${mitte} min später` : mitte < 0 ? `${-mitte} min früher` : "pünktlich"}` : ""}${nie ? `, ${nie}-mal nicht angekommen` : ""}. Laut Plan ${dauer(f[0].soll_min)}.`
          : "Zu dieser Zeit gab es an den aufgezeichneten Tagen keine Verbindung.";
        karte.querySelector(".ms-tage").innerHTML = slot.fahrten.map(x => {
          const k = tagKurz(x.tag), m = x.ist_min == null || x.soll_min == null ? null : x.ist_min - x.soll_min;
          const s2 = x.soll_min == null ? "" : m == null ? "zaeh" : m <= tol() ? "gut" : m <= 3 * tol() ? "mittel" : "zaeh";
          const text = x.soll_min == null ? "–" : m == null ? "nie" : m <= 0 ? "pünktl." : `+${m}`;
          return `<li><button type="button" data-tag="${esc(x.tag)}" data-ab="${esc(slot.ab)}" data-von="${esc(s.von)}" data-nach="${esc(s.nach)}" data-s="${s2}" title="${esc(k.wt)} ${esc(k.tag)}: ${x.soll_min == null ? "keine Verbindung" : m == null ? "nicht angekommen" : `${dauer(x.ist_min)}, ${m <= 0 ? "pünktlich" : `${m} min später`}`}${x.gerissen && x.grund ? ` · ${esc(x.grund)}` : ""}">` +
            `<span class="ms-wt">${esc(k.wt)}</span><b>${text}</b><span class="ms-dt">${esc(k.tag)}</span></button></li>`;
        }).join("");
      } catch (e) {
        if (meine === nr) karte.querySelector(".ms-satz").textContent = e.message;
      }
    }));
  }

  function start() {
    $("reiseMerken").addEventListener("click", () => {
      const f = { von: $("reiseVon").value.trim(), nach: $("reiseNach").value.trim(), tage: $("reiseTage").querySelector("[aria-pressed='true']").dataset.tage };
      const ab = $("reiseMerkenUhr").value;
      if (!f.von || !f.nach || !ab) { App.zeigeFehler("Start, Ziel und die eigene Abfahrtszeit eintragen, dann merken."); return; }
      const fehler = merke(f, ab);
      App.zeigeFehler(fehler);
      zeige();
    });
    $("meineStrecken").addEventListener("click", e => {
      const weg = e.target.closest("[data-weg]");
      if (weg) { const l = lies(); l.splice(+weg.dataset.weg, 1); schreib(l); zeige(); return; }
      const t = e.target.closest("button[data-tag]");
      if (t && App.reiseNachfahren) App.reiseNachfahren(t.dataset.von, t.dataset.nach, `${t.dataset.tag} ${t.dataset.ab}`);
    });
    App.beiSicht(s => { if (s === "reise") zeige(); });
  }
  App.modul("strecken", { start, lade() {} }); // keine eigene Sicht
})();
