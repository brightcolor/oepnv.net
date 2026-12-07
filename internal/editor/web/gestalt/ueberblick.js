// Sicht „Überblick“: was in der Auswahl los war, in wenigen Sätzen. Auf der Karte stehen die Abschnitte,
// auf denen Minuten entstanden; die drei größten tragen ihre Nummer aus der Liste. Ist ein Bahnhof, Ort, eine Linie
// oder ein Zug gewählt, markiert die Karte dessen Halte und Strecken (/erkunden/netz), und alle Angaben gelten nur
// für diese Auswahl; bundesweite Abschnitte (Begründungen, Gleiswechsel, Aufzüge) entfallen dann.
"use strict";
(() => {
  const { $, esc, zahl } = FS;
  const ORTE = ["bahnhof", "gemeinde", "linie", "zugnummer"];
  const ikon = {
    warum: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.4V14"/><circle cx="12" cy="17" r=".6"/></svg>',
    wo: '<svg viewBox="0 0 24 24"><path d="M12 21s-6-5.6-6-10a6 6 0 0 1 12 0c0 4.4-6 10-6 10z"/><circle cx="12" cy="11" r="2.2"/></svg>',
    wann: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    gut: '<svg viewBox="0 0 24 24"><path d="M4 12h12M12 6l6 6-6 6"/></svg>',
    gleis: '<svg viewBox="0 0 24 24"><path d="M7 3v18M17 3v18M7 8.5c4.5 0 10 1.5 10 7"/><path d="M14.5 13.5 17 16l2.5-2.5"/></svg>',
    aufzug: '<svg viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="1.5"/><path d="M9.5 9.5 12 7l2.5 2.5M9.5 14.5 12 17l2.5-2.5"/></svg>',
  };
  const ZAHLWORT = ["null", "eine", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht", "neun", "zehn", "elf", "zwölf"];
  const minutenWort = m => m === 1 ? "eine Minute" : `${ZAHLWORT[m] || esc(m)} Minuten`; // landet auch in innerHTML
  const minuten = m => m < 1 ? "weniger als eine Minute" : m < 1.5 ? "eine Minute" : `${zahl(Math.ceil(m))} Minuten`;
  const anteilText = a => a >= 45 ? "fast jeder zweite Fall" : a >= 30 ? "fast jeder dritte Fall" : a >= 18 ? "etwa jeder fünfte Fall" : a >= 9 ? "etwa jeder zehnte Fall" : "seltener";
  let daten = {}, nr = 0, gewaehlt = -1, markenListe = [];
  let netz = null, haltGewaehlt = -1, kanteGewaehlt = -1, linieGewaehlt = -1;
  const gattungAus = new Set(); // abgewählte Gattungen der Verbindungen: weder in der Liste noch auf der Karte

  // die konkrete Auswahl: genau ein Bahnhof, Ort, eine Linie oder ein Zug; mehrere zusammen (Expertenmodus) zählen
  // als „mehrere“
  // das gewählte Gebiet (editor.ansicht_linien_bei): Verbund, Unternehmen, Kreis …; genau ein Wert
  const gebiet = () => App.a.filter.find(f => f.operator === "ist" && f.werte.length === 1 && App.ansicht.linien_bei.includes(f.dimension));
  function auswahl() {
    const o = App.a.filter.filter(f => f.operator === "ist" && ORTE.includes(f.dimension));
    if (!o.length) return null;
    return o.length === 1 && o[0].werte.length === 1 ? { dimension: o[0].dimension, wert: o[0].werte[0] } : { dimension: "mehrere", wert: "" };
  }

  // Pünktlichkeit je Stunde des Tages über alle Tage der Auswahl, gewichtet nach Halten. Ohne Auswahl braucht eine
  // Stunde ansicht_min_halte_stunde Halte je Tag (und editor.mindestfahrten), mit Auswahl ansicht_min_halte_auswahl:
  // ein Bahnhof oder eine Linie erreicht die Grenze für ganz Deutschland nie
  function stunden(lage) {
    const an = App.ansicht, summe = Array.from({ length: 24 }, () => ({ w: 0, n: 0 }));
    if (lage.verlauf_stufe !== "stunde") return null;
    const auswahl = App.a.filter.length > 0, tage = 1 + (Date.parse(App.a.bis) - Date.parse(App.a.von)) / 864e5;
    const mindest = (auswahl ? an.min_halte_auswahl : an.min_halte_stunde) * tage;
    for (const v of lage.verlauf) {
      if (v.kennzahl == null || (!auswahl && v.wenig_daten)) continue;
      const h = +v.wert.slice(11, 13);
      summe[h].w += v.kennzahl * v.halte; summe[h].n += v.halte;
    }
    return summe.map(s => s.n && s.n >= mindest ? s.w / s.n : null);
  }
  // Beste und zäheste zwei Stunden im Fenster ansicht_stunden_von bis ansicht_stunden_bis
  function zeitfenster(p) {
    let best = null, schlecht = null;
    if (!p) return { best, schlecht };
    for (let h = App.ansicht.stunden_von; h < App.ansicht.stunden_bis - 1; h++) {
      if (p[h] == null || p[h + 1] == null) continue;
      const m = (p[h] + p[h + 1]) / 2;
      if (!best || m > best.m) best = { h, m };
      if (!schlecht || m < schlecht.m) schlecht = { h, m };
    }
    return { best, schlecht };
  }

  function zeige() {
    const { lage, ursachen, entstehung, puffer } = daten;
    const an = App.ansicht, a = App.a;
    const p = FS.kachel(lage, "puenktlichkeit");
    const g = gebiet(), sel = auswahl() || (g ? { dimension: g.dimension, wert: g.werte[0] } : null), d = sel ? sel.dimension : "";
    // „bundesweit“ nur bei Filtern ohne Ort oder Gebiet (Expertenmodus); mit Bahnhof gelten die Begründungen für ihn
    const bundesweit = a.filter.length && !g && !(ursachen && ursachen.bahnhof) ? "Bundesweit gilt: " : "";
    if (p == null) {
      $("aussage").textContent = "Für diese Auswahl liegen noch keine Fahrten mit Echtzeit vor. Einen anderen Tag oder Ort wählen.";
    } else {
      // mit Auswahl der Verkehrsmittel (links) heißt es „Halten der gewählten Verkehrsmittel“
      const gattung = a.filter.some(x => x.dimension === "gattung"), wen = gattung ? "Halten der gewählten Verkehrsmittel" : "Bussen und Bahnen";
      const wer = d === "linie" ? "Halten dieser Linie" : d === "zugnummer" ? "Halten dieser Fahrt" : d === "mehrere" ? "Halten der Auswahl"
        : d ? `${wen} ${App.vorwort(d)} ${esc(sel.wert)}` : wen;
      $("aussage").innerHTML = `<em>${Math.round(p / 10)}&nbsp;von&nbsp;10</em> ${wer} waren pünktlich. <small class="leise">Pünktlich heißt höchstens ${minutenWort(a.toleranz)} nach Fahrplan.</small>`;
    }
    const s = stunden(lage), f = zeitfenster(s);
    const b = [];
    const top = ursachen && ursachen.gruppen[0];
    if (top) b.push(["warum", `${bundesweit}Wenn es hakte, <a href="#warum">${esc(top.satz)}</a>.`]);
    const e = entstehung && entstehung[0];
    const [woSatz, woEinleitung] = woTexte(sel, bundesweit);
    if (e) b.push(["wo", `${woSatz} <a href="#wo">zwischen ${esc(e.von)} und ${esc(e.nach)}</a> dazu.`]);
    $("woEinleitung").textContent = woEinleitung + " Ein Klick zeigt die Stelle auf der Karte.";
    if (f.best && f.schlecht && f.best.h !== f.schlecht.h) b.push(["wann", `Am ruhigsten lief es <a href="#wann">zwischen ${f.best.h} und ${f.best.h + 2} Uhr</a>, am zähesten zwischen ${f.schlecht.h} und ${f.schlecht.h + 2} Uhr.`]);
    if (puffer) b.push(["gut", `Wer in ${esc(puffer.bahnhof)} umsteigt, <a href="#gut">plant besser <strong>${minuten(puffer.puffer)}</strong> Puffer ein</a>.`]);
    const gs = gleisSatz(daten.gleis);
    if (gs) b.push(["gleis", gs]);
    const anl = daten.anlagen;
    if (anl && anl.bahnhof && anl.gefunden) {
      const aus = anl.anlagen.filter(x => x.ausfall_stunden > 0 || x.zuletzt === "aus");
      b.push(["aufzug", aus.length === 1 ? `In ${esc(anl.bahnhof)} fiel <a href="#aufzug">eine Anlage zeitweise aus</a>: ${esc(aus[0].typ)} ${esc(aus[0].beschreibung)}.`
        : aus.length ? `In ${esc(anl.bahnhof)} fielen <a href="#aufzug">${aus.length} Aufzüge oder Rolltreppen zeitweise aus</a>.`
          : `In ${esc(anl.bahnhof)} liefen <a href="#aufzug">alle Aufzüge und Rolltreppen durchgehend</a>.`]);
    }
    $("befunde").innerHTML = b.map(([i, t]) => `<li>${ikon[i]}<span>${t}</span></li>`).join("");

    const gr = (ursachen ? ursachen.gruppen : []).slice(0, an.ursachen_anzahl), max = gr.length ? gr[0].anteil : 1;
    $("ursachen").innerHTML = gr.map(g => `<li><span class="name">${esc(g.name)}</span><span class="teil">${anteilText(g.anteil)}</span>` +
      `<div class="balken"><span style="transform:scaleX(${(g.anteil / max).toFixed(3)})"></span></div><span class="erkl">${esc(g.erklaerung)}</span></li>`).join("") ||
      "<li>Für diesen Zeitraum liegen noch keine Begründungen vor.</li>";
    $("ursachenHinweis").textContent = ursachen ? ursachen.hinweis : "";
    $("warum").hidden = !ursachen;

    $("strecken").innerHTML = (entstehung || []).slice(0, an.strecken_anzahl).map((x, i) =>
      `<li data-i="${i}" class="${i === gewaehlt ? "an" : ""}"><span class="wo">${esc(x.von)}<span>→</span>${esc(x.nach)}</span><span class="wieviel">${zahl(x.minuten)} min, ${x.faelle === 1 ? "1 Fahrt" : `${zahl(x.faelle)} Fahrten`}</span></li>`).join("") ||
      "<li>Für diesen Zeitraum liegen noch keine Abschnitte mit genug Fahrten vor.</li>";

    $("tagband").innerHTML = s ? s.map((v, i) => `<div data-s="${v == null ? "" : v >= an.gut_ab ? "gut" : v >= an.mittel_ab ? "mittel" : "zaeh"}" title="${String(i).padStart(2, "0")}–${String(i + 1).padStart(2, "0")} Uhr: ${v == null ? "zu wenige Fahrten" : zahl(v, 1) + " % pünktlich"}"></div>`).join("") : "";
    $("tagband").closest(".abschnitt").hidden = !s;
    $("wannSatz").textContent = f.best ? `Am entspanntesten reist du zwischen ${f.best.h} und ${f.best.h + 2} Uhr. Zwischen ${f.schlecht.h} und ${f.schlecht.h + 2} Uhr lohnt sich mehr Puffer.`
      : "Für eine Aussage über die Tageszeiten liegen noch zu wenige Stunden vor.";

    if (puffer) {
      $("empfehlung").innerHTML = `Plane in ${esc(puffer.bahnhof)} <strong>${minuten(puffer.puffer)}</strong> zum Umsteigen ein.`;
      $("empfehlungKlein").textContent = `Damit klappt es in ${Math.round(puffer.prozent / 10)} von 10 Fällen. Die Hälfte der Züge war höchstens ${minuten(puffer.mitte)} spät, in seltenen Fällen waren es ${minuten(puffer.selten)}. Grundlage: ${zahl(puffer.faelle)} Zugankünfte.`;
    } else {
      $("empfehlung").textContent = daten.pufferFehler || "Wähle links einen Bahnhof, dann steht hier, wie viel Zeit zum Umsteigen reicht.";
      $("empfehlungKlein").textContent = "";
    }
    zeichneKarte();
    legende();
  }
  // Satzanfang des Befunds „wo“ und Einleitung der Liste, passend zur Auswahl
  function woTexte(sel, bundesweit) {
    const w = sel ? esc(sel.wert) : "";
    switch (sel && sel.dimension) {
      case "linie": return ["Auf dieser Linie kamen die meisten Minuten", "Zwischen diesen Halten der Linie kamen die meisten Minuten Verspätung dazu."];
      case "zugnummer": return ["Auf dieser Fahrt kamen die meisten Minuten", "Zwischen diesen Halten der Fahrt kamen die meisten Minuten Verspätung dazu."];
      case "bahnhof": return [`Auf dem Weg nach ${w} kamen die meisten Minuten`, `Auf diesen Abschnitten bis ${sel.wert} kamen die meisten Minuten Verspätung dazu.`];
      case "gemeinde": return [`Auf dem Weg zu Halten in ${w} kamen die meisten Minuten`, `Auf diesen Abschnitten bis zu Halten in ${sel.wert} kamen die meisten Minuten Verspätung dazu.`];
      case "mehrere": return ["In der Auswahl kamen die meisten Minuten", "Zwischen diesen Halten der Auswahl kamen die meisten Minuten Verspätung dazu."];
    }
    if (sel) { // ein Gebiet: Verbund, Unternehmen, Kreis …
      const vor = App.vorwort(sel.dimension);
      return [`${vor[0].toUpperCase() + vor.slice(1)} ${w} kamen die meisten Minuten`, `Zwischen diesen Halten ${vor} ${sel.wert} kamen die meisten Minuten Verspätung dazu.`];
    }
    return [bundesweit ? "Bundesweit kamen die meisten Minuten" : "Die meisten Minuten kamen",
      App.a.filter.length ? "Zwischen diesen Halten kamen die meisten Minuten Verspätung dazu." : "Zwischen diesen Halten kamen bei Zügen die meisten Minuten dazu, oft an dichten Knoten mit vielen Zügen auf denselben Gleisen."];
  }

  // ---------- Ladeprotokoll: was gerade geladen wird, mit Pfad, Laufzeit und Größe ----------
  // Es erscheint erst nach editor.ansicht_lade_protokoll_ab_ms und bleibt nach der letzten Antwort noch
  // editor.ansicht_lade_protokoll_nachlauf_ms stehen; die Namen der Pfade liefert App.ladeName.
  const protokoll = new Map();
  let protokollZeigen = 0, protokollZu = 0, protokollUhr = 0;
  const groesse = b => b >= 1e6 ? `${zahl(b / 1e6, 1)} MB` : b >= 1e3 ? `${zahl(b / 1e3)} kB` : `${zahl(b)} B`;
  const sekunden = ms => `${zahl(ms / 1000, 1)} s`;
  function zeichneProtokoll() {
    const el = $("ladeProtokoll"), liste = [...protokoll.values()];
    const offen = liste.filter(x => x.zustand === "laeuft").length, fertig = liste.length - offen;
    if (!liste.length) { el.hidden = true; return; }
    const jetzt = performance.now();
    el.innerHTML = `<div class="lp-kopf"><span>${offen ? `Lädt ${liste.length === 1 ? "eine Abfrage" : `${liste.length} Abfragen`}` : "Alles geladen"}</span><span>${fertig} von ${liste.length}</span></div>` +
      `<span class="r-spur" role="progressbar" aria-valuemin="0" aria-valuemax="${liste.length}" aria-valuenow="${fertig}"><b style="width:${fertig / liste.length * 100}%"></b></span>` +
      `<ol>${liste.map(x => `<li data-z="${x.zustand}"><i aria-hidden="true"></i><span class="lp-name">${esc(App.ladeName(x.url, x.grund))}</span>` +
        `<code>${x.methode} ${esc(x.url.split("?")[0])}</code><span class="lp-zeit">${x.zustand === "laeuft" ? sekunden(jetzt - x.start) + (x.versuch ? ` · Versuch ${x.versuch + 1}` : "") : sekunden(x.ms)}</span>` +
        `<span class="lp-groesse">${x.zustand === "fertig" ? groesse(x.bytes) : x.zustand === "fehler" ? "Fehler" : x.zustand === "abgebrochen" ? "abgebrochen" : ""}</span></li>`).join("")}</ol>`;
    clearInterval(protokollUhr);
    if (offen) protokollUhr = setInterval(zeichneProtokoll, 100);
  }
  App.beiLaden(e => {
    if (!App.ansicht || App.a.sicht !== "ueberblick") return; // beim Start fehlen die Einstellungen der Ansicht noch
    protokoll.set(e.id, e);
    const offen = [...protokoll.values()].some(x => x.zustand === "laeuft");
    clearTimeout(protokollZu);
    if (offen && $("ladeProtokoll").hidden && !protokollZeigen) {
      protokollZeigen = setTimeout(() => { protokollZeigen = 0; if ([...protokoll.values()].some(x => x.zustand === "laeuft")) { $("ladeProtokoll").hidden = false; zeichneProtokoll(); } }, App.ansicht.lade_protokoll_ab_ms);
    }
    if (!$("ladeProtokoll").hidden) zeichneProtokoll();
    if (!offen) {
      clearTimeout(protokollZeigen); protokollZeigen = 0;
      protokollZu = setTimeout(() => { $("ladeProtokoll").hidden = true; protokoll.clear(); clearInterval(protokollUhr); }, $("ladeProtokoll").hidden ? 0 : App.ansicht.lade_protokoll_nachlauf_ms);
    }
  });

  async function lade() {
    const a = App.a, meine = ++nr;
    $("s-ueberblick").classList.add("laed");
    const grund = "Die Auswahl wird ausgewertet …";
    const linie = a.filter.find(f => f.dimension === "linie" && f.operator === "ist" && f.werte.length === 1);
    // bahnhof: Angaben für genau diesen Bahnhof; fremd: Ort, Linie oder Zug gewählt, bundesweite Angaben entfallen
    // gebiet: ein Verbund, Unternehmen, Kreis … (editor.ansicht_linien_bei); auch dann entfallen bundesweite Angaben
    const g = gebiet();
    const sel = auswahl(), bahnhof = sel && sel.dimension === "bahnhof" ? sel.wert : "", fremd = (!!sel && !bahnhof) || !!g;
    ladeLinie(meine, linie ? linie.werte[0] : "");
    ladeListen(meine, g);
    // ein Gebiet zeichnet seine Linien und Halte wie ein Ort (die Fahrten der Ankünfte dort, /erkunden/netz)
    ladeNetz(meine, sel || (g ? { dimension: g.dimension, wert: g.werte[0] } : null));
    try {
      const frage = { von: a.von, bis: a.bis };
      const [lage, ursachen, entstehung] = await Promise.all([
        App.hole("/erkunden/abfrage", { kennzahl: "puenktlichkeit", toleranz_min: a.toleranz, von: a.von, bis: a.bis, filter: a.filter, verlauf: true, kacheln: ["puenktlichkeit"], listen: [] }, { grund }),
        fremd ? null : App.hole("/muster/ursachen", { ...frage, bahnhof }, { grund }),
        App.hole("/muster/entstehung", { ...frage, filter: a.filter }, { grund })]);
      if (meine !== nr) return;
      // Umstiegspuffer: der gewählte Bahnhof, sonst der erste Engpass der Auswahl, der nach Umsteigebahnhof klingt
      const muster = new RegExp(App.ansicht.umsteige_muster);
      const ziel = bahnhof || (entstehung.map(x => x.nach).find(n => muster.test(n)) || "");
      let puffer = null, pufferFehler = "";
      if (ziel) { try { puffer = await App.hole("/muster/puffer", { ...frage, bahnhof: ziel }, { grund }); } catch (e) { pufferFehler = e.message; } }
      if (meine !== nr) return;
      daten = { lage, ursachen, entstehung, puffer, pufferFehler, anlagen: null, gleis: null };
      gewaehlt = -1;
      App.zeigeFehler("");
      zeige();
      ladeAnlagen(meine, bahnhof, fremd);
      ladeSteige(meine, bahnhof);
      ladeGleis(meine, bahnhof, fremd);
      ladeLeih(meine, bahnhof);
    } catch (e) {
      if (meine === nr) { App.zeigeFehler(e.message); $("aussage").textContent = ""; }
    } finally { if (meine === nr) $("s-ueberblick").classList.remove("laed"); }
  }

  // ---------- Listen im Überblick (editor.ansicht_listen): alle Verkehrsunternehmen, alle Linien … ----------
  // Je Eintrag eine Tabelle aus /erkunden/linien, wenn die gewählte Dimension unter „bei“ steht (deutschland: kein Ort
  // gewählt). Zuerst ansicht_linien_seite Zeilen nach Halten; Kopf klickbar zum Sortieren, ein Feld filtert nach dem
  // Namen, ein Klick wählt den Wert.
  const listen = [];
  function baueListen() {
    for (const [n, l] of (App.ansicht.listen || []).entries()) {
      const id = "liste-" + n;
      $("alleListen").insertAdjacentHTML("beforeend", `<section class="abschnitt alle-liste" id="${id}" hidden>
        <h2></h2>
        <p class="einleitung"></p>
        <div class="suche klein-suche">
          <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5"/><path d="M12.5 12.5L17 17"/></svg>
          <input type="search" placeholder="${esc(l.kopf)} in der Liste suchen" autocomplete="off" aria-label="${esc(l.kopf)} in der Liste suchen">
        </div>
        <div class="lt-rahmen">
          <table class="linien-tabelle">
            <thead><tr>
              <th scope="col"><button type="button" data-sp="wert">${esc(l.kopf)}</button></th>
              <th scope="col" class="z"><button type="button" data-sp="puenktlichkeit">pünktlich</button></th>
              <th scope="col" class="z"><button type="button" data-sp="mittel">Ø min</button></th>
              <th scope="col" class="z"><button type="button" data-sp="ausfall">Ausfall</button></th>
              <th scope="col" class="z"><button type="button" data-sp="halte" aria-sort="descending">Halte</button></th>
            </tr></thead>
            <tbody></tbody>
          </table>
        </div>
        <button type="button" class="knopf lt-mehr" hidden></button>
        <p class="quelle"></p>
      </section>`);
      const el = $(id), L = { ...l, el, liste: [], spalte: "halte", ab: true, offen: false, filter: "", ohneBetreiber: false };
      listen.push(L);
      el.querySelector("thead").addEventListener("click", ev => {
        const b = ev.target.closest("button[data-sp]");
        if (!b) return;
        L.ab = L.spalte === b.dataset.sp ? !L.ab : b.dataset.sp !== "wert"; // Zahlen zuerst absteigend, Namen aufsteigend
        L.spalte = b.dataset.sp;
        zeigeListe(L);
      });
      el.querySelector("input").addEventListener("input", ev => { L.filter = ev.target.value.trim(); zeigeListe(L); });
      el.querySelector(".lt-mehr").addEventListener("click", () => { L.offen = true; zeigeListe(L); });
      const waehle = tr => { if (tr && tr.dataset.l) App.setzeOrt(L.dimension, tr.dataset.l); };
      el.querySelector("tbody").addEventListener("click", ev => waehle(ev.target.closest("tr")));
      el.querySelector("tbody").addEventListener("keydown", ev => { if (ev.key === "Enter") waehle(ev.target.closest("tr")); });
    }
  }
  const nennen = (L, n) => `${zahl(n)} ${n === 1 ? L.kopf : L.mehrzahl}`;
  function ladeListen(meine, gebiet) {
    const ohneOrt = !auswahl();
    for (const L of listen) {
      const zeigen = gebiet ? L.bei.includes(gebiet.dimension) && gebiet.dimension !== L.dimension : ohneOrt && L.bei.includes("deutschland");
      L.el.hidden = !zeigen;
      if (zeigen) ladeListe(meine, L, gebiet);
    }
  }
  async function ladeListe(meine, L, gebiet) {
    const el = L.el, satz = el.querySelector(".einleitung");
    el.querySelector("h2").textContent = gebiet ? `Alle ${L.mehrzahl} ${App.vorwort(gebiet.dimension)} ${gebiet.werte[0]}` : `Alle ${L.mehrzahl} in Deutschland`;
    satz.textContent = `Die ${L.mehrzahl} werden ausgewertet …`;
    el.querySelector("tbody").innerHTML = "";
    el.querySelector(".lt-mehr").hidden = true;
    el.querySelector(".quelle").textContent = "";
    try {
      const d = await App.hole("/erkunden/linien", { von: App.a.von, bis: App.a.bis, toleranz_min: App.a.toleranz, filter: App.a.filter, dimension: L.dimension },
        { grund: `Die ${L.mehrzahl} werden ausgewertet …` });
      if (meine !== nr) return;
      // ist ein Unternehmen gewählt, steht sein Name schon im Titel: unter den Linien nur der Linienname
      Object.assign(L, { liste: d.zeilen, offen: false, filter: "", ohneBetreiber: !!gebiet && gebiet.dimension === "betreiber" });
      el.querySelector("input").value = "";
      const halte = d.zeilen.reduce((s, x) => s + x.halte, 0), mit = d.zeilen.reduce((s, x) => s + x.mit_echtzeit, 0);
      const ohne = d.zeilen.filter(x => x.puenktlichkeit == null).length;
      satz.textContent = !d.zeilen.length ? `Für diese Auswahl gibt es im Zeitraum keine ${L.mehrzahl} in der Aufzeichnung.`
        : `${nennen(L, d.zeilen.length)} mit ${zahl(halte)} Halten, für ${zahl(halte ? 100 * mit / halte : 0)} % davon gab es Echtzeit. ` +
          `Pünktlich heißt höchstens ${minutenWort(App.a.toleranz)} nach Fahrplan${ohne ? `; ${nennen(L, ohne)} ohne Echtzeit ${ohne === 1 ? "steht" : "stehen"} mit „–“` : ""}.`;
      el.querySelector(".quelle").textContent = d.gekappt ? `Gezeigt sind die ${nennen(L, d.grenze)} mit den meisten Halten (editor.linien_max).` : "";
      zeigeListe(L);
    } catch (e) {
      if (meine === nr) satz.textContent = `Die ${L.mehrzahl} ließen sich nicht laden: ${e.message}`;
    }
  }
  function zeigeListe(L) {
    const { spalte, ab, el } = L, f = L.filter.toLowerCase();
    const reihe = L.liste.filter(x => !f || x.wert.toLowerCase().includes(f)).sort((p, q) => {
      const a = p[spalte], b = q[spalte];
      if (a == null || b == null) return a == null ? (b == null ? 0 : 1) : -1; // ohne Wert ans Ende
      const v = typeof a === "string" ? a.localeCompare(b, "de", { numeric: true }) : a - b;
      return ab ? -v : v;
    });
    const zeigen = L.offen || f ? reihe : reihe.slice(0, App.ansicht.linien_seite);
    el.querySelector("tbody").innerHTML = zeigen.map(x => {
      // Linien heißen „Name · Betreiber“: der Betreiber steht klein darunter
      const [name, zusatz] = L.dimension === "linie" ? x.wert.split(" · ") : [x.wert, ""];
      return `<tr data-l="${esc(x.wert)}" tabindex="0"><th scope="row"><b>${esc(name)}</b>${zusatz && !L.ohneBetreiber ? `<small>${esc(zusatz)}</small>` : ""}</th>` +
        `<td class="z" data-s="${stufe(x.puenktlichkeit)}">${x.puenktlichkeit == null ? "–" : `<i aria-hidden="true"></i>${zahl(x.puenktlichkeit, 1)} %`}</td>` +
        `<td class="z">${x.mittel == null ? "–" : zahl(x.mittel, 1)}</td><td class="z">${x.ausfall == null ? "–" : `${zahl(x.ausfall, 1)} %`}</td><td class="z">${zahl(x.halte)}</td></tr>`;
    }).join("") || `<tr><td colspan="5" class="leer">Zu „${esc(L.filter)}“ passt hier nichts. Anders schreiben oder weniger Buchstaben eingeben.</td></tr>`;
    const mehr = el.querySelector(".lt-mehr");
    mehr.hidden = reihe.length <= zeigen.length;
    mehr.textContent = `Alle ${nennen(L, reihe.length)} zeigen`;
    for (const b of el.querySelectorAll("th button")) {
      if (b.dataset.sp === spalte) b.setAttribute("aria-sort", ab ? "descending" : "ascending"); else b.removeAttribute("aria-sort");
    }
  }

  // ---------- Linien-Steckbrief: wann und wo eine Linie hakt, über ansicht_linie_tage Tage ----------
  const stufe = v => v == null ? "" : v >= App.ansicht.gut_ab ? "gut" : v >= App.ansicht.mittel_ab ? "mittel" : "zaeh";
  async function ladeLinie(meine, linie) {
    $("linie").hidden = !linie;
    if (!linie) return;
    const an = App.ansicht, st = App.vz.datenstand;
    let von = App.tagPlus(App.a.bis, -(an.linie_tage - 1));
    if (st.von && von < st.von) von = st.von;
    const teile = linie.split(" · ");
    $("linieTitel").innerHTML = `${esc(teile[0])}${teile[1] ? ` <span class="leise" style="font-weight:500">${esc(teile.slice(1).join(" · "))}</span>` : ""}`;
    $("linieZeitraum").textContent = `${App.zeitraumText(von, App.a.bis)}, alle Halte der Linie mit Echtzeit.`;
    $("linieSatz").textContent = "Die Linie wird ausgewertet …";
    $("linie").classList.add("laed");
    try {
      const d = await App.hole("/erkunden/abfrage", { kennzahl: "puenktlichkeit", toleranz_min: App.a.toleranz, von, bis: App.a.bis, verlauf: false,
        filter: [{ dimension: "linie", operator: "ist", werte: [linie] }], kacheln: ["puenktlichkeit", "ausfall", "halte"],
        listen: [{ dimension: "stunde", anzahl: 24, reihenfolge: "meiste" }, { dimension: "wochentag", anzahl: 7, reihenfolge: "meiste" },
          { dimension: "bahnhof", anzahl: an.linie_bahnhoefe * 4, reihenfolge: "schlechteste" }] }, { grund: "Die Linie wird ausgewertet …" });
      if (meine !== nr) return;
      zeigeLinie(d);
      ladeVerlauf(meine, linie, von);
    } catch (e) {
      if (meine === nr) $("linieSatz").textContent = e.message;
    } finally { if (meine === nr) $("linie").classList.remove("laed"); }
  }
  // ---------- Verspätung entlang der Strecke (A1) ----------
  let verlauf = null, richtung = 0;
  async function ladeVerlauf(meine, linie, von) {
    $("linieVerlaufTeil").hidden = true;
    try {
      const v = await App.hole("/muster/linienverlauf", { von, bis: App.a.bis, linie }, { grund: "Die Strecke der Linie wird ausgewertet …" });
      if (meine !== nr || !v.richtungen.length) return;
      verlauf = v; richtung = 0;
      zeigeVerlauf();
    } catch { /* der Steckbrief steht auch ohne Verlauf */ }
  }
  function zeigeVerlauf() {
    const v = verlauf, r = v.richtungen[richtung];
    $("linieVerlaufTeil").hidden = false;
    $("linieRichtung").innerHTML = v.richtungen.map((x, i) => `<button type="button" data-r="${i}" aria-pressed="${i === richtung}">nach ${esc(x.ziel)}</button>`).join("");
    $("linieRichtung").hidden = v.richtungen.length < 2;
    const h = r.halte.filter(x => x.mittel != null);
    const max = Math.max(1, ...h.map(x => Math.abs(x.mittel)));
    let groesster = null, aufgeholt = null;
    for (let i = 1; i < h.length; i++) {
      const d = h[i].mittel - h[i - 1].mittel;
      if (!groesster || d > groesster.d) groesster = { d, von: h[i - 1].bahnhof, nach: h[i].bahnhof };
      if (!aufgeholt || d < aufgeholt.d) aufgeholt = { d, von: h[i - 1].bahnhof, nach: h[i].bahnhof };
    }
    let satz = `Nach ${esc(r.ziel)}, ${zahl(r.fahrten)} Fahrten: `;
    satz += groesster && groesster.d > 0.2 ? `Am meisten Verspätung kommt zwischen <strong>${esc(groesster.von)}</strong> und <strong>${esc(groesster.nach)}</strong> dazu (${plusMin(groesster.d)}).` : "Unterwegs kommt kaum Verspätung dazu.";
    if (aufgeholt && aufgeholt.d < -0.2) satz += ` Zwischen ${esc(aufgeholt.von)} und ${esc(aufgeholt.nach)} holen die Züge ${zahl(-aufgeholt.d, 1)} min auf.`;
    $("linieVerlaufSatz").innerHTML = satz;
    let vorher = null;
    $("linieVerlauf").innerHTML = r.halte.map(x => {
      const d = vorher != null && x.mittel != null ? x.mittel - vorher : null;
      if (x.mittel != null) vorher = x.mittel;
      return `<li data-s="${stufe(x.puenktlich)}" title="${esc(x.bahnhof)}: ${x.puenktlich == null ? "ohne Echtzeit" : `${zahl(x.puenktlich, 0)} % pünktlich`}${x.ausfaelle ? `, ${x.ausfaelle} Ausfälle` : ""}">` +
        `<i class="l-punkt" aria-hidden="true"></i><span class="l-name">${esc(x.bahnhof)}</span>` +
        `<span class="l-spur" aria-hidden="true"><b style="width:${x.mittel == null ? 0 : Math.max(0, x.mittel) / max * 100}%"></b></span>` +
        `<span class="l-wert">${x.mittel == null ? "–" : plusMin(x.mittel)}</span>` +
        `<span class="l-delta" data-d="${d == null ? "" : d > 0.2 ? "plus" : d < -0.2 ? "minus" : ""}">${d == null || Math.abs(d) < 0.05 ? "" : (d > 0 ? "+" : "−") + zahl(Math.abs(d), 1)}</span></li>`;
    }).join("");
  }
  const plusMin = m => `${m < 0 ? "−" : "+"}${zahl(Math.abs(m), 1)} min`;

  function zeigeLinie(d) {
    const an = App.ansicht, p = FS.kachel(d, "puenktlichkeit"), aus = FS.kachel(d, "ausfall");
    // eine einzelne Linie hat je Stunde wenige Halte: es zählt ansicht_linie_min_halte statt der Mindestzahl des Editors
    const genug = x => x.kennzahl != null && x.halte >= an.linie_min_halte;
    $("linieSatz").textContent = p == null ? "Für diese Linie liegen im Zeitraum keine Halte mit Echtzeit vor."
      : `${Math.round(p / 10)} von 10 Halten waren pünktlich (höchstens ${minutenWort(App.a.toleranz)} nach Fahrplan)${aus ? `, ${zahl(aus, 1)} % fielen aus` : ""}.`;
    // Stunden: 24 Werte, nur Stunden mit genug Halten
    const h = Array(24).fill(null);
    for (const x of FS.liste(d, "stunde")) if (genug(x)) h[parseInt(x.wert, 10)] = x.kennzahl;
    $("linieStunden").innerHTML = h.map((v, i) => `<div data-s="${stufe(v)}" title="${String(i).padStart(2, "0")}–${String(i + 1).padStart(2, "0")} Uhr: ${v == null ? "zu wenige Halte" : zahl(v, 1) + " % pünktlich"}"></div>`).join("");
    const f = zeitfenster(h);
    $("linieWann").textContent = f.best && f.schlecht && f.best.h !== f.schlecht.h
      ? `Am meisten hakt es zwischen ${f.schlecht.h} und ${f.schlecht.h + 2} Uhr, am ruhigsten läuft sie zwischen ${f.best.h} und ${f.best.h + 2} Uhr.`
      : "Für einen Vergleich der Tageszeiten liegen noch zu wenige Halte vor.";
    // Wochentage in fester Reihenfolge
    const tage = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
    const w = new Map(FS.liste(d, "wochentag").filter(genug).map(x => [x.wert, x.kennzahl]));
    $("linieWoche").innerHTML = tage.map(t => { const v = w.get(t); return `<div data-s="${stufe(v)}" title="${t}: ${v == null ? "keine Daten" : zahl(v, 1) + " % pünktlich"}"><i></i><span>${t.slice(0, 2)}</span><b>${v == null ? "–" : zahl(v, 0) + " %"}</b></div>`; }).join("");
    if (w.size < an.linie_wochentage) $("linieWocheSatz").textContent = `Für einen Vergleich der Wochentage reichen die Daten noch nicht: bisher ${w.size === 1 ? "ein Wochentag" : `${w.size} Wochentage`} mit genug Halten.`;
    else {
      const sortiert = [...w].sort((x, y) => x[1] - y[1]);
      $("linieWocheSatz").textContent = `Am schwersten hat sie es am ${sortiert[0][0]}, am leichtesten am ${sortiert[sortiert.length - 1][0]}.`;
    }
    const bf = FS.liste(d, "bahnhof").filter(genug).slice(0, an.linie_bahnhoefe);
    $("linieBahnhoefeKopf").hidden = !bf.length;
    $("linieBahnhoefe").innerHTML = bf.map(x => `<li><span>${esc(x.wert)}</span><b>${zahl(x.kennzahl, 0)} % pünktlich</b></li>`).join("");
    $("linieHinweis").textContent = `Grundlage: ${FS.gross(FS.kachel(d, "halte"))} Halte. Zur Auslastung liefern die Echtzeitquellen bisher keine Angaben.`;
  }

  // ---------- Leihräder und Roller am gewählten Bahnhof ----------
  async function ladeLeih(meine, bahnhof) {
    $("leihBlock").hidden = !bahnhof;
    if (!bahnhof) return;
    $("leihSatz").textContent = "Die Leihfahrzeuge am Bahnhof werden gezählt …";
    $("leihHinweis").textContent = "";
    try {
      const l = await App.hole("/muster/leihfahrzeuge/bahnhof", { von: App.a.von, bis: App.a.bis, bahnhof }, { grund: "Leihräder und Roller werden gezählt …" });
      if (meine !== nr) return;
      const tag = l.tag === App.heute() ? "heute" : l.tag === App.gestern() ? "gestern" : `am ${App.tagLang(l.tag)}`;
      const teile = l.stunden.map(s => `um ${s.stunde} Uhr ${FS.leihText(s.arten) || "keine"}`);
      $("leihSatz").textContent = !teile.length ? `Für ${tag} liegen am Bahnhof noch keine Zählstunden vor.`
        : l.stunden.every(s => !s.gesamt) ? `Am Bahnhof standen ${tag} zu den gezählten Stunden keine Leihräder oder Roller frei.`
          : `Am Bahnhof standen ${tag} ${teile.join(", ")} frei.`;
      $("leihHinweis").textContent = `Freie Leihfahrzeuge der Anbieter (GBFS) im Umkreis von ${zahl(l.umkreis_m)} m. Mit Rad oder Roller lässt sich ein verpasster Anschluss oft überbrücken.`;
    } catch (e) {
      if (meine === nr) { $("leihSatz").textContent = e.message; $("leihHinweis").textContent = ""; }
    }
  }

  // ---------- Gleiswechsel ----------
  function gleisSatz(g) {
    if (!g || !g.gefunden) return "";
    const wer = g.bahnhof ? `In ${esc(g.bahnhof)}` : "Bundesweit";
    if (g.prozent >= 50) return `${wer} hielt mehr als die Hälfte der Züge an einem anderen Gleis als geplant.`;
    const n = g.prozent > 0 ? Math.round(100 / g.prozent) : Infinity;
    if (n > App.ansicht.gleis_selten) return `${wer} hielten fast alle Züge am geplanten Gleis.`;
    return `${wer} hielt jeder ${zahl(n)}. Zug an einem anderen Gleis als geplant.`;
  }
  async function ladeGleis(meine, bahnhof, fremd) {
    if (fremd) return;
    try {
      const g = await App.hole("/muster/gleiswechsel", { von: App.a.von, bis: App.a.bis, bahnhof }, { grund: "Gleiswechsel werden ausgewertet …" });
      if (meine !== nr) return;
      daten.gleis = g;
      zeige();
    } catch { /* der Befund entfällt; die übrigen Sätze bleiben */ }
  }

  // ---------- Aufzüge und Rolltreppen ----------
  const stundenText = h => h < 1 ? "weniger als eine Stunde" : h < 1.5 ? "eine Stunde" : h >= 23.5 * tageImZeitraum() ? "den ganzen Zeitraum" : `${zahl(Math.round(h))} Stunden`;
  const tageImZeitraum = () => 1 + Math.round((Date.parse(App.a.bis) - Date.parse(App.a.von)) / 864e5);
  async function ladeAnlagen(meine, bahnhof, fremd) {
    $("aufzug").hidden = fremd;
    if (fremd) return;
    $("aufzugSatz").textContent = "Die Anlagen werden ausgewertet …";
    $("anlagen").innerHTML = "";
    try {
      const d = await App.hole("/muster/anlagen", { von: App.a.von, bis: App.a.bis, bahnhof }, { grund: "Aufzüge und Rolltreppen werden ausgewertet …" });
      if (meine !== nr) return;
      daten.anlagen = d;
      zeige();
      zeigeAnlagen(d);
    } catch (e) {
      if (meine === nr) { $("aufzugSatz").textContent = e.message; $("aufzugHinweis").textContent = ""; }
    }
  }
  function zeigeAnlagen(d) {
    const laeuft = App.a.bis === App.heute();
    const teile = d.typen.filter(t => t.gesamt);
    const zahlen = feld => teile.filter(t => t[feld]).map(t => `${zahl(t[feld])} der ${zahl(t.gesamt)} ${t.mehrzahl}`).join(" und ");
    const verb = (feld, eins, viele) => teile.reduce((n, t) => n + t[feld], 0) === 1 ? eins : viele;
    $("aufzugOrt").textContent = d.bahnhof ? "Anderen Bahnhof wählen" : "Bahnhof wählen";
    if (d.bahnhof && !d.gefunden) {
      $("aufzugSatz").textContent = d.hinweis; $("anlagen").innerHTML = ""; $("aufzugHinweis").textContent = "";
      return;
    }
    const mit = zahlen("mit_ausfall");
    if (d.bahnhof) {
      $("aufzugSatz").textContent = mit ? `In ${d.bahnhof} ${verb("mit_ausfall", "war", "waren")} ${mit} zeitweise außer Betrieb.` : `In ${d.bahnhof} liefen alle ${teile.map(t => `${zahl(t.gesamt)} ${t.mehrzahl}`).join(" und ")} durchgehend.`;
      // Ausfälle und Unbekanntes einzeln, die Anlagen in Betrieb in einer aufklappbaren Zeile
      const zeile = a => {
        const [klasse, text] = a.zuletzt === "aus" ? ["aus", laeuft ? "außer Betrieb" : "zuletzt außer Betrieb"]
          : a.ausfall_stunden > 0 ? ["zeitweise", "zeitweise außer Betrieb"] : a.zuletzt === "an" ? ["an", "in Betrieb"] : ["unbekannt", "Status unbekannt"];
        const dauer = a.ausfall_stunden > 0 ? `${stundenText(a.ausfall_stunden)} außer Betrieb` : "";
        return `<li data-s="${klasse}"><span><b>${esc(a.typ)}</b> ${esc(a.beschreibung)}</span><span class="status">${text}</span>${dauer ? `<span class="dauer">${dauer}</span>` : ""}</li>`;
      };
      const gut = d.anlagen.filter(a => a.zuletzt === "an" && !(a.ausfall_stunden > 0));
      const rest = d.anlagen.filter(a => !gut.includes(a));
      $("anlagen").innerHTML = rest.map(zeile).join("") + (gut.length ? `<li class="sammel" data-s="an"><details${rest.length ? "" : " open"}><summary><span>${gut.length === 1 ? "Eine weitere Anlage" : `${zahl(gut.length)} ${rest.length ? "weitere " : ""}Anlagen`}</span><span class="status">in Betrieb</span></summary>` +
        `<ul class="anlagen">${gut.map(zeile).join("")}</ul></details></li>` : "");
    } else {
      const jetzt = zahlen("zuletzt_aus");
      $("aufzugSatz").textContent = (mit ? `Zeitweise außer Betrieb ${verb("mit_ausfall", "war", "waren")} ${mit}.` : "Alle Aufzüge und Rolltreppen liefen durchgehend.") +
        (jetzt ? ` ${laeuft ? verb("zuletzt_aus", "Gerade ist", "Gerade sind") : verb("zuletzt_aus", "Am Ende des Zeitraums war", "Am Ende des Zeitraums waren")} ${jetzt} außer Betrieb.` : "");
      $("anlagen").innerHTML = "";
    }
    $("aufzugHinweis").textContent = d.bahnhof ? `${d.hinweis} Gezählt sind die Anlagen im Umkreis von ${zahl(d.umkreis_m)} m.` : `${d.hinweis} Mit einem Bahnhof steht hier jede Anlage einzeln.`;
  }

  // ---------- Bahnsteige: Höhe, Maße und Ausstattung aus NeTEx (DB InfraGO) ----------
  const STEIG_ART = { railIslandPlatform: "Mittelbahnsteig", railPlatform: "Seitenbahnsteig" };
  const STEIG_LAGE = { covered: "überdacht", indoors: "in der Halle", mixed: "teils überdacht", outdoors: "im Freien" };
  const STEIG_MARKEN = [55, 76, 96]; // Regelhöhen nach EBO in cm, als Marken im Querschnitt
  const meter = v => `${zahl(v, v % 1 ? 1 : 0)} m`;
  async function ladeSteige(meine, bahnhof) {
    $("bahnsteige").hidden = !bahnhof;
    if (!bahnhof) return;
    $("steigSatz").textContent = "Die Bahnsteige werden gelesen …";
    $("steige").innerHTML = ""; $("steigHinweis").textContent = "";
    try {
      const d = await App.hole("/muster/bahnsteige", { von: App.a.von, bis: App.a.bis, bahnhof }, { grund: "Bahnsteige werden gelesen …" });
      if (meine !== nr) return;
      zeigeSteige(d);
    } catch (e) {
      if (meine === nr) { $("steigSatz").textContent = e.message; }
    }
  }
  // Querschnitt: Schiene unten, Bahnsteig als Block in seiner Höhe (0 bis 100 cm), Marken der üblichen Höhen
  function steigProfil(h) {
    const y = cm => 31 - Math.min(cm, 110) / 110 * 29;
    const marken = STEIG_MARKEN.map(m => `<line class="marke" x1="20" x2="52" y1="${y(m)}" y2="${y(m)}"/>`).join("");
    const block = h == null ? `<rect class="block leer" x="24" y="${y(76)}" width="28" height="${31 - y(76)}"/>`
      : `<rect class="block" x="24" y="${y(h)}" width="28" height="${31 - y(h)}"/><line class="kante" x1="23" x2="52" y1="${y(h)}" y2="${y(h)}"/>`;
    return `<svg class="steig-profil" viewBox="0 0 52 34" aria-hidden="true">${block}${marken}` +
      `<line class="boden" x1="0" x2="52" y1="31.5" y2="31.5"/><path class="schiene" d="M3 31V28.5h3V31M14 31V28.5h3V31"/></svg>`;
  }
  function zeigeSteige(d) {
    if (!d.gefunden) { $("steigSatz").textContent = d.hinweis; $("steige").innerHTML = ""; $("steigHinweis").textContent = ""; return; }
    const st = d.steige;
    const hoehen = {};
    for (const s of st) if (s.hoehe_cm != null) hoehen[s.hoehe_cm] = (hoehen[s.hoehe_cm] || 0) + 1;
    const teile = Object.entries(hoehen).sort((a, b) => b[1] - a[1]).map(([h, n]) => n === st.length ? `alle ${h} cm hoch` : `${zahl(n)} mit ${h} cm`);
    const frei = st.filter(s => s.stufenfrei === "true").length, nicht = st.filter(s => s.stufenfrei === "false").length;
    let satz = `${d.bahnhof} hat ${st.length === 1 ? "einen Bahnsteig" : `${zahl(st.length)} Bahnsteige`}${teile.length ? `, ${teile.join(", ")}` : ""}.`;
    if (frei === st.length) satz += st.length === 1 ? " Er ist stufenfrei erreichbar." : " Alle sind stufenfrei erreichbar.";
    else if (nicht) satz += ` ${nicht === 1 ? "Einer ist" : `${zahl(nicht)} sind`} nur über Stufen erreichbar.`;
    $("steigSatz").textContent = satz;
    $("steige").innerHTML = st.map(s => {
      const name = s.gleise.length ? `Gleis ${s.gleise.join("/")}` : s.name.replace(/^Bahnsteig\s+/, "");
      const masse = [STEIG_ART[s.art], s.laenge_m != null ? `${meter(s.laenge_m)} lang` : "", s.breite_m != null ? `${meter(s.breite_m)} breit` : "",
        s.abschnitte.length ? `Abschnitte ${s.abschnitte.length > 2 ? `${s.abschnitte[0]}–${s.abschnitte[s.abschnitte.length - 1]}` : s.abschnitte.join(", ")}` : ""].filter(Boolean).join(" · ");
      const merkmale = [];
      if (s.stufenfrei === "true") merkmale.push(["gut", "stufenfrei erreichbar"]);
      else if (s.stufenfrei === "partial") merkmale.push(["mittel", "teilweise stufenfrei"]);
      else if (s.stufenfrei === "false") merkmale.push(["schlecht", "nur über Stufen"]);
      if (STEIG_LAGE[s.lage]) merkmale.push(["", STEIG_LAGE[s.lage]]);
      if (s.wetterschutz) merkmale.push(["", "Wetterschutz"]);
      if (s.leitsystem === "true") merkmale.push(["gut", "Blindenleitsystem"]);
      if (s.anzeigen === "true") merkmale.push(["", "Anzeigen"]);
      if (s.ansagen === "true") merkmale.push(["", "Ansagen"]);
      if (s.ebener_einstieg === "true") merkmale.push(["gut", "ebener Einstieg"]);
      return `<li>${steigProfil(s.hoehe_cm)}<span><b>${esc(name)}</b>${masse ? `<span class="masse">${esc(masse)}</span>` : ""}</span>` +
        `<span class="hoehe">${s.hoehe_cm != null ? `${s.hoehe_cm} cm<small>hoch</small>` : `–<small>Höhe fehlt</small>`}</span>` +
        (merkmale.length ? `<ul class="steig-merkmale">${merkmale.map(([k, t]) => `<li${k ? ` data-s="${k}"` : ""}>${t}</li>`).join("")}</ul>` : "") + `</li>`;
    }).join("");
    $("steigHinweis").textContent = `${d.hinweis} Den Spalt zum Zug und die Einstiegshöhe der Fahrzeuge nennt die Quelle nicht.`;
  }

  // ---------- Verbindungen: Linien an einem Bahnhof oder Halt ----------
  const linienAm = async name => FS.liste(await App.hole("/erkunden/abfrage", { kennzahl: "puenktlichkeit", toleranz_min: App.a.toleranz, von: App.a.von, bis: App.a.bis,
    verlauf: false, filter: [{ dimension: "bahnhof", operator: "ist", werte: [name] }], kacheln: [],
    listen: [{ dimension: "linie", anzahl: App.ansicht.verbindungen_anzahl, reihenfolge: "meiste" }] }, { grund: "Die Linien am Halt werden gezählt …" }), "linie");
  const prozent = v => v == null ? "ohne Echtzeit" : `${zahl(v, 0)} % pünktlich`;
  const linienListe = l => l.map(x => {
    const [name, ...betreiber] = x.wert.split(" · ");
    return `<li><button type="button" data-linie="${esc(x.wert)}"><span class="name"><b>${esc(name)}</b> <span class="leise">${esc(betreiber.join(" · "))}</span></span>` +
      `<span class="wert" data-s="${stufe(x.kennzahl)}">${prozent(x.kennzahl)}</span></button></li>`;
  }).join("");
  const anzahlLinien = n => n === 1 ? "Eine Linie hielt" : `${zahl(n)} Linien hielten`;
  // Klick auf eine Linie: sie wird die Auswahl, die Karte zeigt ihre Strecke
  function waehleLinie(e) {
    const k = e.target.closest("[data-linie]");
    if (!k) return;
    App.schliesseDetail();
    App.setzeOrt("linie", k.dataset.linie);
  }
  // Farbe je Linie aus den Token --verbindung-1 … --verbindung-N (app.css), reihum
  const FARBEN = () => { const f = []; for (let i = 1; ton("--verbindung-" + i); i++) f.push(ton("--verbindung-" + i)); return f.length ? f : [ton("--tinte")]; };
  const linienFarbe = i => { const f = FARBEN(); return f[i % f.length]; };
  const tage = () => 1 + Math.round((Date.parse(App.a.bis) - Date.parse(App.a.von)) / 864e5);
  // Linien am gewählten Bahnhof: Liste mit Farbe, Richtungen, Fahrten, Zeiten, Zielen und Werten; ein Klick hebt die
  // Linie auf der Karte hervor, „Linie auswählen“ macht sie zur Auswahl
  function zeigeVerbindungen(bahnhof) {
    const v = netz, n = v.linien.length;
    $("verbindungenGattungen").innerHTML = "";
    if (!n) { $("verbindungenSatz").textContent = "Laut Fahrplan hält hier keine Linie. Den Namen des Bahnhofs prüfen oder einen anderen wählen."; $("verbindungenListe").innerHTML = ""; return; }
    const ziele = Math.max(0, v.halte.length - 1), ohne = v.linien.filter(x => !x.fahrten).length;
    $("verbindungenSatz").textContent = `Laut Fahrplan ${n === 1 ? "fährt eine Linie" : `fahren ${zahl(n)} Linien`} von ${bahnhof} ohne Umsteigen zu ${ziele === 1 ? "einem Halt" : `${zahl(ziele)} Halten`}` +
      `${v.gekappt ? `; gezeigt sind ${zahl(n)}, Fernverkehr zuerst` : ""}. Die Werte gelten für ${App.zeitraumText(App.a.von, App.a.bis).toLowerCase()}` +
      `${ohne ? `; ${ohne === 1 ? "eine Linie fuhr" : `${zahl(ohne)} Linien fuhren`} dann nicht` : ""}. Ein Klick hebt die Linie auf der Karte hervor.`;
    // Gattungen zum An- und Abwählen, in der Reihenfolge der Liste
    const gattungen = [...new Map(v.linien.map(x => [x.gattung || "Sonstige", x.fernverkehr])).entries()];
    for (const g of [...gattungAus]) if (!gattungen.some(([name]) => name === g)) gattungAus.delete(g);
    $("verbindungenGattungen").innerHTML = gattungen.length < 2 ? "" : gattungen.map(([g, fern]) =>
      `<button type="button" data-gattung="${esc(g)}" aria-pressed="${!gattungAus.has(g)}"${fern ? ' class="fern-wahl"' : ""}>${esc(g)}</button>`).join("");
    const t = tage();
    let gattung = null;
    $("verbindungenListe").innerHTML = v.linien.map((x, i) => {
      // je Gattung eine Überschrift; Fernverkehr gekennzeichnet
      const g = x.gattung || "Sonstige", aus = gattungAus.has(g) ? " hidden" : "";
      const kopf = x.gattung !== gattung ? `<li class="gruppe-kopf" data-gattung="${esc(g)}"${aus}>${esc(g)}${x.fernverkehr ? '<span class="fern">Fernverkehr</span>' : ""}</li>` : "";
      gattung = x.gattung;
      const [name, ...betreiber] = x.linie.split(" · ");
      const fahrten = !x.fahrten ? `${t === 1 ? "an diesem Tag" : "im Zeitraum"} keine Fahrt; laut Fahrplan ${x.fahrten_plan === 1 ? "eine Fahrt" : `${zahl(x.fahrten_plan)} Fahrten`} bis zum Fahrplanwechsel`
        : t === 1 ? `${x.fahrten === 1 ? "eine Fahrt" : `${zahl(x.fahrten)} Fahrten`}` : `im Schnitt ${zahl(x.fahrten / t, 0)} Fahrten am Tag`;
      const zeiten = x.erste && x.letzte && x.erste !== x.letzte ? `, ${x.erste} bis ${x.letzte} Uhr` : "";
      const werte = [x.ziele ? `${x.ziele === 1 ? "ein Halt" : `${zahl(x.ziele)} Halte`} ohne Umsteigen` : "",
        x.mittel != null ? `im Mittel ${zahl(x.mittel, 1)} min spät` : "", x.ausfall ? `${zahl(x.ausfall, 1)} % fielen aus` : ""].filter(Boolean).join(" · ");
      return kopf + `<li data-l="${i}" data-gattung="${esc(g)}" class="${i === linieGewaehlt ? "an" : ""}${x.fahrten ? "" : " ruht"}"${aus}><button type="button" class="kopf" aria-pressed="${i === linieGewaehlt}">` +
        `<span class="farbe" style="background:${linienFarbe(i)}"></span><span class="name"><b>${esc(name)}</b> <span class="leise">${esc(betreiber.join(" · "))}</span></span>` +
        `<span class="wert" data-s="${stufe(x.puenktlichkeit)}">${x.fahrten ? prozent(x.puenktlichkeit) : "keine Fahrt"}</span></button>` +
        `<p class="info">${esc([x.verkehrsmittel, x.richtungen.length ? "Richtung " + x.richtungen.join(" / ") : ""].filter(Boolean).join(" · "))}</p>` +
        `<p class="info">${esc(fahrten + zeiten)}${werte ? " · " + esc(werte) : ""}</p>` +
        `<button type="button" class="knopf" data-linie="${esc(x.linie)}">${esc(name)} auswählen</button></li>`;
    }).join("");
  }
  // eine Gattung an- oder abwählen: Liste und Karte zeigen nur die gewählten
  function schalteGattung(g) {
    if (gattungAus.has(g)) gattungAus.delete(g); else gattungAus.add(g);
    for (const b of $("verbindungenGattungen").querySelectorAll("[data-gattung]")) b.setAttribute("aria-pressed", String(!gattungAus.has(b.dataset.gattung)));
    for (const li of $("verbindungenListe").querySelectorAll("[data-gattung]")) li.hidden = gattungAus.has(li.dataset.gattung);
    if (linieGewaehlt >= 0 && gattungAus.has(netz.linien[linieGewaehlt].gattung || "Sonstige")) waehleVerbindung(linieGewaehlt);
    zeichneNetz();
  }
  function waehleVerbindung(i) {
    linieGewaehlt = linieGewaehlt === i ? -1 : i;
    for (const li of $("verbindungenListe").querySelectorAll("li[data-l]")) {
      const an = +li.dataset.l === linieGewaehlt;
      li.classList.toggle("an", an);
      li.querySelector(".kopf").setAttribute("aria-pressed", String(an));
    }
    markiereNetz();
    if (linieGewaehlt < 0 || !netz) return;
    // Ausschnitt um die Halte der Linie
    const p = [];
    for (const k of netz.kanten) if (k.l === linieGewaehlt) p.push(netz.halte[k.a], netz.halte[k.b]);
    if (p.length) Karte.passe([[Math.min(...p.map(h => h.lon)), Math.min(...p.map(h => h.lat))], [Math.max(...p.map(h => h.lon)), Math.max(...p.map(h => h.lat))]]);
  }

  // ---------- Halte und Strecken der Auswahl ----------
  async function ladeNetz(meine, sel) {
    if (haltGewaehlt >= 0 || kanteGewaehlt >= 0) App.schliesseDetail();
    netz = null; linieGewaehlt = -1;
    zeichneNetz();
    const bahnhof = sel && sel.dimension === "bahnhof";
    $("halte").hidden = !sel || bahnhof;
    $("verbindungen").hidden = !bahnhof;
    if (!sel) return;
    if (bahnhof) {
      // ein Bahnhof: seine Linien mit ihren ganzen Laufwegen
      $("verbindungenSatz").textContent = "Die Linien am Bahnhof werden gezählt …";
      $("verbindungenListe").innerHTML = "";
      try {
        const v = await App.hole("/erkunden/verbindungen", { von: App.a.von, bis: App.a.bis, toleranz_min: App.a.toleranz, filter: App.a.filter }, { grund: "Die Linien am Bahnhof werden gezählt …" });
        if (meine !== nr) return;
        netz = v;
        zeichneNetz();
        zeigeVerbindungen(sel.wert);
      } catch (e) {
        if (meine === nr) $("verbindungenSatz").textContent = e.message;
      }
      return;
    }
    $("halteTitel").textContent = { linie: "Halte der Linie", zugnummer: "Halte der Fahrt" }[sel.dimension] || `Halte ${App.vorwort(sel.dimension)} ${sel.wert}`;
    $("halteSatz").textContent = "Die Halte werden gesucht …";
    $("halteListe").innerHTML = "";
    try {
      const n = await App.hole("/erkunden/netz", { von: App.a.von, bis: App.a.bis, toleranz_min: App.a.toleranz, filter: App.a.filter }, { grund: "Die Auswahl wird auf der Karte markiert …" });
      if (meine !== nr) return;
      netz = n;
      zeichneNetz();
      zeigeHalte(sel);
    } catch (e) {
      if (meine === nr) $("halteSatz").textContent = e.message;
    }
  }
  // Halte entlang der Strecke, wenn die Kanten einen einfachen Weg bilden (ein Zug, eine Linie ohne Äste);
  // sonst die meistbefahrenen zuerst
  function reihenfolge(n) {
    const nach = n.halte.map(() => []);
    for (const k of n.kanten) { nach[k.a].push(k.b); nach[k.b].push(k.a); }
    const enden = nach.map((x, i) => x.length === 1 ? i : -1).filter(i => i >= 0);
    const alle = n.halte.map((_, i) => i);
    if (n.halte.length < 2 || n.kanten.length !== n.halte.length - 1 || enden.length !== 2 || nach.some(x => x.length > 2)) return { folge: alle, entlang: false };
    const weg = [enden[0]];
    for (let vor = -1, i = enden[0]; weg.length < n.halte.length;) {
      const w = nach[i].find(x => x !== vor);
      if (w == null) break;
      vor = i; i = w; weg.push(i);
    }
    return weg.length === n.halte.length ? { folge: weg, entlang: true } : { folge: alle, entlang: false };
  }
  function zeigeHalte(sel) {
    const n = netz, an = App.ansicht;
    if (!n || sel.dimension === "bahnhof") return;
    if (!n.halte.length) { $("halteSatz").textContent = "Im Zeitraum gibt es für diese Auswahl keine Halte mit bekannter Lage. Einen anderen Tag wählen."; return; }
    const { folge, entlang } = reihenfolge(n), zeigen = folge.slice(0, an.halte_anzahl);
    const erster = n.halte[folge[0]].name, letzter = n.halte[folge[folge.length - 1]].name;
    $("halteSatz").textContent = (entlang ? `${zahl(n.halte.length)} Halte entlang der Strecke zwischen ${erster} und ${letzter}.`
      : `${zahl(n.halte.length)} Halte${n.gekappt ? ", gezeigt die meistbefahrenen" : ""}, die meistbefahrenen zuerst.`) + " Ein Klick zeigt den Halt auf der Karte.";
    $("halteListe").innerHTML = zeigen.map(i => {
      const h = n.halte[i];
      return `<li data-h="${i}" class="${i === haltGewaehlt ? "an" : ""}"><button type="button"><span class="punkt" data-s="${stufe(h.puenktlichkeit)}"></span><span class="name">${esc(h.name)}</span>` +
        `<span class="wert" data-s="${stufe(h.puenktlichkeit)}">${h.halte ? prozent(h.puenktlichkeit) : "laut Fahrplan"}</span></button></li>`;
    }).join("") + (folge.length > zeigen.length ? `<li class="mehr">und ${zahl(folge.length - zeigen.length)} weitere auf der Karte</li>` : "");
  }
  function markiereHalteListe() {
    for (const li of $("halteListe").querySelectorAll("li[data-h]")) li.classList.toggle("an", +li.dataset.h === haltGewaehlt);
  }
  const zeitraum = () => App.zeitraumText(App.a.von, App.a.bis);
  const derAuswahl = () => ({ linie: " der Linie", zugnummer: " dieser Fahrt" })[(auswahl() || {}).dimension] || "";
  // Detail eines Halts: Werte der Auswahl dort, Linien am Halt, Knopf zum Wählen des Bahnhofs
  async function zeigeHalt(i) {
    const h = netz && netz.halte[i];
    if (!h) return;
    haltGewaehlt = i; kanteGewaehlt = -1;
    markiereNetz(); markiereHalteListe();
    const sel = auswahl(), d = App.zeigeDetail(() => { haltGewaehlt = -1; markiereNetz(); markiereHalteListe(); });
    const istAuswahl = sel && sel.dimension === "bahnhof" && sel.wert === h.name;
    d.innerHTML = `<h2>${esc(h.name)}</h2>
      <p class="klein leise">${esc(zeitraum())}: ${!h.halte ? "noch keine Ankunft mit Echtzeit; der Halt liegt laut Fahrplan auf dem Weg" : h.halte === 1 ? "eine Ankunft" : `${zahl(h.halte)} Ankünfte`}${h.halte ? esc(derAuswahl()) : ""}</p>
      ${h.halte && h.puenktlichkeit != null ? `<dl class="werte"><div><dt>pünktlich bis ${esc(App.a.toleranz)} min</dt><dd>${zahl(h.puenktlichkeit, 0)}<small>%</small></dd></div>
        <div><dt>Verspätung im Mittel</dt><dd>${zahl(h.mittel, 1)}<small>min</small></dd></div></dl>` : h.halte ? '<p class="satz">Für diese Ankünfte liegt keine Echtzeit vor; Pünktlichkeit und Verspätung bleiben offen.</p>' : ""}
      <h3 class="unterkopf">Linien an diesem Halt</h3>
      <p class="satz" id="haltLinienSatz">Die Linien werden gezählt …</p>
      <ol class="linien-liste" id="haltLinien"></ol>
      ${istAuswahl ? "" : `<div class="zeile"><button type="button" class="knopf" id="haltWaehlen">${esc(h.name)} auswählen</button></div>`}`;
    const knopf = $("haltWaehlen");
    if (knopf) knopf.onclick = () => { App.schliesseDetail(); App.setzeOrt("bahnhof", h.name); };
    $("haltLinien").onclick = waehleLinie;
    try {
      const l = await linienAm(h.name);
      if (haltGewaehlt !== i || !$("haltLinien")) return;
      $("haltLinien").innerHTML = linienListe(l);
      $("haltLinienSatz").textContent = l.length ? `${anzahlLinien(l.length)} hier, mit ihrer Pünktlichkeit an diesem Halt. Ein Klick wählt die Linie und zeigt ihre Strecke.`
        : "Im Zeitraum hielt hier keine Linie mit Echtzeit.";
    } catch (e) {
      if (haltGewaehlt === i && $("haltLinienSatz")) $("haltLinienSatz").textContent = e.message;
    }
  }
  // Detail einer Strecke zwischen zwei Halten: Fahrten, Pünktlichkeit an beiden Enden, entstandene Verspätung
  function zeigeKante(i) {
    const k = netz && netz.kanten[i];
    if (!k) return;
    const a = netz.halte[k.a], b = netz.halte[k.b];
    kanteGewaehlt = i; haltGewaehlt = -1;
    markiereNetz(); markiereHalteListe();
    const d = App.zeigeDetail(() => { kanteGewaehlt = -1; markiereNetz(); });
    const e = (daten.entstehung || []).filter(x => (x.von === a.name && x.nach === b.name) || (x.von === b.name && x.nach === a.name));
    const ende = h => `<div><dt>${esc(h.name)}</dt><dd>${zahl(h.puenktlichkeit, 0)}<small>% pünktlich</small></dd></div>`;
    const hier = netz.linien ? netz.kanten.filter(x => x.a === k.a && x.b === k.b) : [k];
    const fahrten = hier.reduce((s, x) => s + x.fahrten, 0);
    const linien = netz.linien ? `<h3 class="unterkopf">Linien auf diesem Abschnitt</h3><ol class="werte-liste">${hier.map(x =>
      `<li><span><i class="farbe" style="background:${linienFarbe(x.l)}"></i>${esc(netz.linien[x.l].linie)}</span><b>${x.fahrten === 1 ? "eine Fahrt" : `${zahl(x.fahrten)} Fahrten`}</b></li>`).join("")}</ol>` : "";
    d.innerHTML = `<h2>${esc(a.name)} – ${esc(b.name)}</h2>
      <p class="klein leise">${esc(zeitraum())}: ${fahrten === 1 ? "eine Fahrt" : `${zahl(fahrten)} Fahrten`}${esc(derAuswahl())} auf diesem Abschnitt, beide Richtungen zusammen</p>
      <dl class="werte">${ende(a)}${ende(b)}</dl>${linien}
      <p class="satz">${e.length ? e.map(x => `Von ${esc(x.von)} nach ${esc(x.nach)} kamen ${zahl(x.minuten)} Minuten Verspätung dazu, verteilt auf ${x.faelle === 1 ? "eine Fahrt" : `${zahl(x.faelle)} Fahrten`}.`).join(" ")
        : "Dieser Abschnitt gehört nicht zu denen, auf denen am meisten Verspätung dazukam."}</p>
      <div class="zeile"><button type="button" class="knopf" data-h="${k.a}">${esc(a.name)} zeigen</button><button type="button" class="knopf" data-h="${k.b}">${esc(b.name)} zeigen</button></div>`;
    for (const knopf of d.querySelectorAll("button[data-h]")) knopf.onclick = () => zeigeHalt(+knopf.dataset.h);
  }

  // ---------- Karte ----------
  const farbe = () => App.a.experte ? "#ffb347" : "#cf4a33";
  const ton = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  function geo(liste) {
    return { type: "FeatureCollection", features: (liste || []).slice(0, App.ansicht.strecken_anzahl).map((x, i) => ({ type: "Feature", properties: { m: x.minuten, i },
      geometry: { type: "LineString", coordinates: [[x.lage[0], x.lage[1]], [x.lage[2], x.lage[3]]] } })) };
  }
  Karte.ebenen("ueberblick", {
    ids: ["entstehung", "entstehung-an"],
    anlegen(map, d) {
      if (map.getSource("entstehung")) return;
      map.addSource("entstehung", { type: "geojson", data: d.entstehung || Karte.leer });
      const breite = ["interpolate", ["linear"], ["get", "m"], 50, 3, 800, 9];
      map.addLayer({ id: "entstehung", type: "line", source: "entstehung", layout: { "line-cap": "round" }, paint: { "line-color": farbe(), "line-opacity": .8, "line-width": breite } });
      map.addLayer({ id: "entstehung-an", type: "line", source: "entstehung", filter: ["==", ["get", "i"], gewaehlt], layout: { "line-cap": "round" },
        paint: { "line-color": App.a.experte ? "#ffffff" : "#14171a", "line-opacity": .9, "line-width": ["+", breite, 4] } });
      map.moveLayer("entstehung");
    },
  });
  // Auswahl: Strecken unter den Abschnitten der Entstehung, Halte darüber; Farbe der Halte nach Pünktlichkeit,
  // der gewählte Halt bzw. die gewählte Strecke mit Ring bzw. breiter
  const haltFarbe = () => ["match", ["get", "s"], "gut", ton("--gut"), "mittel", ton("--mittel"), "zaeh", ton("--schlecht"), ton("--tinte-3")];
  // Zoom-Ausdrücke müssen oben stehen: der Ring um den gewählten Halt bekommt eine eigene Stufung, 5 px größer
  const radius = plus => ["interpolate", ["linear"], ["zoom"], 5, ["case", ["get", "b"], 7 + plus, 3 + plus], 12, ["case", ["get", "b"], 11 + plus, 6.5 + plus]];
  const haltRadius = radius(0);
  const kanteBreite = ["interpolate", ["linear"], ["get", "f"], 1, 2, 40, 4, 200, 7];
  // ohne Linien halbdurchsichtig; mit Linien kräftig, eine hervorgehobene Linie fast deckend, die übrigen blass
  const kanteOpazitaet = () => !netz || !netz.linien ? .5 : linieGewaehlt < 0 ? .85 : ["case", ["==", ["get", "l"], linieGewaehlt], 1, .12];
  Karte.ebenen("ueberblick", {
    ids: ["auswahl-kante", "auswahl-kante-treffer", "auswahl-kante-an", "auswahl-halt", "auswahl-halt-an", "auswahl-name"],
    anlegen(map, d) {
      if (map.getSource("auswahl-halte")) return;
      map.addSource("auswahl-kanten", { type: "geojson", data: d["auswahl-kanten"] || Karte.leer });
      map.addSource("auswahl-halte", { type: "geojson", data: d["auswahl-halte"] || Karte.leer });
      const unter = map.getLayer("entstehung") ? "entstehung" : undefined;
      // jedes Stück zwischen zwei Halten auf seinem Weg (Gleis oder Verlauf laut Fahrplan), sonst gerade
      map.addLayer({ id: "auswahl-kante", type: "line", source: "auswahl-kanten", layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": ["coalesce", ["get", "c"], ton("--tinte")], "line-opacity": kanteOpazitaet(), "line-width": ["+", kanteBreite, ["case", ["get", "fv"], 2.5, 0]] } }, unter);
      // unsichtbar, aber breiter: leichter zu treffen mit Maus und Finger
      map.addLayer({ id: "auswahl-kante-treffer", type: "line", source: "auswahl-kanten", paint: { "line-opacity": 0, "line-width": 14 } }, unter);
      map.addLayer({ id: "auswahl-kante-an", type: "line", source: "auswahl-kanten", filter: ["==", ["get", "i"], kanteGewaehlt], layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": ton("--tinte"), "line-opacity": .95, "line-width": ["+", kanteBreite, 3] } }, unter);
      map.addLayer({ id: "auswahl-halt", type: "circle", source: "auswahl-halte",
        paint: { "circle-color": haltFarbe(), "circle-radius": haltRadius, "circle-stroke-color": ton("--leiste"), "circle-stroke-width": 1.5 } });
      map.addLayer({ id: "auswahl-halt-an", type: "circle", source: "auswahl-halte", filter: ["==", ["get", "i"], haltGewaehlt],
        paint: { "circle-opacity": 0, "circle-radius": radius(5), "circle-stroke-color": ton("--tinte"), "circle-stroke-width": 2.5 } });
      // Namen der Halte in der Schrift der Grundkarte; ohne Schrift im Stil bleiben die Punkte ohne Namen
      const schrift = map.getStyle().layers.find(l => l.type === "symbol" && l.layout && l.layout["text-font"]);
      if (schrift) map.addLayer({ id: "auswahl-name", type: "symbol", source: "auswahl-halte",
        layout: { "text-field": ["get", "n"], "text-font": schrift.layout["text-font"], "text-size": 12.5, "text-offset": [0, 1], "text-anchor": "top", "symbol-sort-key": ["-", ["get", "h"]] },
        paint: { "text-color": ton("--karte-ort"), "text-halo-color": ton("--karte-ort-rand"), "text-halo-width": 1.6 } });
    },
  });
  function farbenDerAuswahl() {
    const m = Karte.map;
    if (!m || !FS.stilBereit(m) || !m.getLayer("auswahl-halt")) return;
    m.setPaintProperty("auswahl-halt", "circle-color", haltFarbe());
    m.setPaintProperty("auswahl-halt", "circle-stroke-color", ton("--leiste"));
    m.setPaintProperty("auswahl-halt-an", "circle-stroke-color", ton("--tinte"));
    m.setPaintProperty("auswahl-kante", "line-color", ["coalesce", ["get", "c"], ton("--tinte")]);
    m.setPaintProperty("auswahl-kante-an", "line-color", ton("--tinte"));
    zeichneNetz(); // Linienfarben kommen aus den Token des Modus
    if (m.getLayer("auswahl-name")) { m.setPaintProperty("auswahl-name", "text-color", ton("--karte-ort")); m.setPaintProperty("auswahl-name", "text-halo-color", ton("--karte-ort-rand")); }
  }
  function zeichneNetz() {
    const n = netz, sel = auswahl(), bahnhof = sel && sel.dimension === "bahnhof" ? sel.wert : null;
    // Verbindungen: nur Linien der gewählten Gattungen und ihre Halte (der Bahnhof bleibt); Breite relativ zur
    // meistbefahrenen Strecke, denn der Fahrplan zählt die Fahrten bis zum Fahrplanwechsel
    const sichtbar = k => !n.linien || !gattungAus.has(n.linien[k.l].gattung || "Sonstige");
    const kanten = n ? n.kanten.map((k, i) => [k, i]).filter(([k]) => sichtbar(k)) : [];
    const max = n && n.linien ? Math.max(1, ...n.kanten.map(k => k.fahrten)) : 0;
    const genutzt = new Set(kanten.flatMap(([k]) => [k.a, k.b]));
    Karte.setzeDaten("auswahl-halte", !n ? Karte.leer : { type: "FeatureCollection", features: n.halte.map((h, i) => [h, i])
      .filter(([h, i]) => !n.linien || genutzt.has(i) || bahnhof === h.name).map(([h, i]) => ({ type: "Feature",
        properties: { i, n: h.name, h: h.halte, s: stufe(h.puenktlichkeit), b: bahnhof === h.name }, geometry: { type: "Point", coordinates: [h.lon, h.lat] } })) });
    Karte.setzeDaten("auswahl-kanten", !n ? Karte.leer : { type: "FeatureCollection", features: kanten.map(([k, i]) => ({ type: "Feature",
      properties: n.linien ? { i, f: 1 + 199 * k.fahrten / max, l: k.l, c: linienFarbe(k.l), fv: n.linien[k.l].fernverkehr } : { i, f: k.fahrten },
      geometry: { type: "LineString", coordinates: k.weg || [[n.halte[k.a].lon, n.halte[k.a].lat], [n.halte[k.b].lon, n.halte[k.b].lat]] } })) });
    markiereNetz();
  }
  function markiereNetz() {
    const m = Karte.map;
    if (!m || !FS.stilBereit(m) || !m.getLayer("auswahl-halt-an")) return;
    m.setFilter("auswahl-halt-an", ["==", ["get", "i"], haltGewaehlt]);
    m.setFilter("auswahl-kante-an", ["==", ["get", "i"], kanteGewaehlt]);
    m.setPaintProperty("auswahl-kante", "line-opacity", kanteOpazitaet());
  }
  Karte.zeiger(["entstehung", "auswahl-halt", "auswahl-kante-treffer"]);
  // Hinweise beim Überfahren: Halt, Abschnitt der Entstehung, Strecke mit ihren Linien
  Karte.tipp("ueberblick", "auswahl-halt", p => {
    const h = netz && netz.halte[p.i];
    if (!h) return "";
    return `<b>${esc(h.name)}</b><br><span class="leise">${h.halte ? `${prozent(h.puenktlichkeit)} · ${h.halte === 1 ? "eine Ankunft" : `${zahl(h.halte)} Ankünfte`}` : "laut Fahrplan auf dem Weg"} · Klick zeigt die Linien</span>`;
  });
  Karte.tipp("ueberblick", "entstehung", p => {
    const x = daten.entstehung && daten.entstehung[p.i];
    return x ? `<b>${esc(x.von)} → ${esc(x.nach)}</b><br><span class="leise">${zahl(x.minuten)} min Verspätung kamen dazu, ${x.faelle === 1 ? "eine Fahrt" : `${zahl(x.faelle)} Fahrten`}</span>` : "";
  });
  Karte.tipp("ueberblick", "auswahl-kante-treffer", p => {
    const k = netz && netz.kanten[p.i];
    if (!k) return "";
    const a = netz.halte[k.a].name, b = netz.halte[k.b].name;
    if (!netz.linien) return `<b>${esc(a)} – ${esc(b)}</b><br><span class="leise">${k.fahrten === 1 ? "eine Fahrt" : `${zahl(k.fahrten)} Fahrten`}${esc(derAuswahl())}</span>`;
    const hier = netz.kanten.filter(x => x.a === k.a && x.b === k.b);
    const max = 4, zeilen = hier.slice(0, max).map(x => `<i style="background:${linienFarbe(x.l)}"></i>${esc(netz.linien[x.l].linie.split(" · ")[0])} <span class="leise">${zahl(x.fahrten)} Fahrten</span>`);
    return `<b>${esc(a)} – ${esc(b)}</b><br>${zeilen.join("<br>")}${hier.length > max ? `<br><span class="leise">und ${hier.length - max} weitere</span>` : ""}`;
  });
  // Klick: zuerst ein Halt, dann ein Abschnitt der Entstehung, dann eine Strecke der Auswahl; ein paar Pixel Spielraum
  Karte.beiKlick("ueberblick", e => {
    const m = Karte.map, r = 6, feld = [[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]];
    const treffer = id => m.getLayer(id) ? m.queryRenderedFeatures(feld, { layers: [id] })[0] : null;
    let f = treffer("auswahl-halt");
    if (f) { zeigeHalt(f.properties.i); return; }
    f = treffer("entstehung");
    if (f) {
      waehle(f.properties.i, false);
      const li = $("strecken").querySelector(`li[data-i="${f.properties.i}"]`);
      if (li) { li.scrollIntoView({ block: "center", behavior: "smooth" }); if (App.istSchmal()) App.blatt("halb"); }
      return;
    }
    f = treffer("auswahl-kante-treffer");
    if (f) zeigeKante(f.properties.i);
  });
  function marken() {
    for (const m of markenListe) m.remove();
    markenListe = [];
    if (!Karte.map || !window.maplibregl || Karte.sicht !== "ueberblick") return;
    (daten.entstehung || []).slice(0, App.ansicht.marken_anzahl).forEach((x, i) => {
      const el = document.createElement("button");
      el.type = "button"; el.className = "kartenmarke"; el.textContent = String(i + 1);
      el.setAttribute("aria-label", `Platz ${i + 1} in „Wo Verspätung entsteht“: ${x.von} bis ${x.nach}`);
      el.title = `Platz ${i + 1} in „Wo Verspätung entsteht“`;
      el.addEventListener("click", ev => { ev.stopPropagation(); waehle(i, true); erklaereMarke(i); });
      markenListe.push(new maplibregl.Marker({ element: el }).setLngLat([(x.lage[0] + x.lage[2]) / 2, (x.lage[1] + x.lage[3]) / 2]).addTo(Karte.map));
    });
    entzerre();
    if (!entzerre.gebunden) { Karte.map.on("zoom", entzerre); entzerre.gebunden = true; }
  }
  // Tipp auf eine Marke: ein kurzer Hinweis, was die Nummer bedeutet (auf dem Handy fehlt die Legende links)
  let markenHinweis = null;
  function erklaereMarke(i) {
    const x = daten.entstehung && daten.entstehung[i];
    if (!x || !window.maplibregl) return;
    if (markenHinweis) markenHinweis.remove();
    markenHinweis = new maplibregl.Popup({ className: "kartentipp", offset: 16, maxWidth: "280px", closeButton: false })
      .setLngLat([(x.lage[0] + x.lage[2]) / 2, (x.lage[1] + x.lage[3]) / 2])
      .setHTML(`<b>Platz ${i + 1} in „Wo Verspätung entsteht“</b><br>${esc(x.von)} → ${esc(x.nach)}: hier kamen ${zahl(x.minuten)} min Verspätung dazu, ${x.faelle === 1 ? "eine Fahrt" : `${zahl(x.faelle)} Fahrten`}.` +
        `<br><span class="leise">Die rote Linie zeigt den Abschnitt; die ganze Liste steht im Ergebnis.</span>`)
      .addTo(Karte.map);
  }
  // Marken, die auf dem Bildschirm übereinanderliegen, rücken nebeneinander (Abstand: ihre eigene Breite)
  function entzerre() {
    const m = Karte.map, frei = [];
    for (const mk of markenListe) {
      const p = m.project(mk.getLngLat()), breite = mk.getElement().offsetWidth + 2;
      let dx = 0;
      while (frei.some(q => Math.hypot(q.x - (p.x + dx), q.y - p.y) < breite)) dx += breite;
      mk.setOffset([dx, 0]);
      frei.push({ x: p.x + dx, y: p.y });
    }
  }
  function zeichneKarte() {
    Karte.setzeDaten("entstehung", geo(daten.entstehung));
    const m = Karte.map;
    if (m && FS.stilBereit(m) && m.getLayer("entstehung-an")) m.setFilter("entstehung-an", ["==", ["get", "i"], gewaehlt]);
    marken();
  }
  function waehle(i, fliegen) {
    gewaehlt = i;
    for (const li of $("strecken").querySelectorAll("li[data-i]")) li.classList.toggle("an", +li.dataset.i === i);
    zeichneKarte();
    const x = daten.entstehung && daten.entstehung[i];
    if (x && fliegen) Karte.passe([[Math.min(x.lage[0], x.lage[2]), Math.min(x.lage[1], x.lage[3])], [Math.max(x.lage[0], x.lage[2]), Math.max(x.lage[1], x.lage[3])]], App.ansicht.abschnitt_max_zoom);
  }

  function start() {
    baueListen();
    $("linieRichtung").addEventListener("click", e => { const b = e.target.closest("[data-r]"); if (b && verlauf) { richtung = +b.dataset.r; zeigeVerlauf(); } });
    $("strecken").addEventListener("click", e => { const li = e.target.closest("li[data-i]"); if (li) waehle(+li.dataset.i, true); });
    $("befunde").addEventListener("click", e => {
      const l = e.target.closest("a[href^='#']");
      if (!l) return;
      e.preventDefault();
      const ziel = $(l.getAttribute("href").slice(1));
      if (ziel) ziel.scrollIntoView({ behavior: "smooth", block: "start" });
      if (App.istSchmal()) App.blatt("voll");
      if (l.getAttribute("href") === "#wo") waehle(0, true);
    });
    $("pufferOrt").addEventListener("click", () => App.oeffneWahlFenster("ort"));
    $("aufzugOrt").addEventListener("click", () => App.oeffneWahlFenster("ort"));
    $("verbindungenGattungen").addEventListener("click", e => { const b = e.target.closest("[data-gattung]"); if (b) schalteGattung(b.dataset.gattung); });
    $("verbindungenListe").addEventListener("click", e => {
      if (e.target.closest("[data-linie]")) { waehleLinie(e); return; }
      const li = e.target.closest("li[data-l]");
      if (li && e.target.closest(".kopf")) waehleVerbindung(+li.dataset.l);
    });
    $("halteListe").addEventListener("click", e => {
      const li = e.target.closest("li[data-h]");
      if (!li || !netz) return;
      const h = netz.halte[+li.dataset.h];
      Karte.passe([[h.lon, h.lat], [h.lon, h.lat]], App.ansicht.abschnitt_max_zoom);
      zeigeHalt(+li.dataset.h);
    });
    document.addEventListener("orte-legende", () => { if (Karte.sicht === "ueberblick") legende(); });
    App.beiSicht(s => { if (s !== "ueberblick") { for (const m of markenListe) m.remove(); markenListe = []; if (markenHinweis) markenHinweis.remove(); } });
    App.beiModus(() => {
      const m = Karte.map;
      if (m && FS.stilBereit(m) && m.getLayer("entstehung")) m.setPaintProperty("entstehung", "line-color", farbe());
      farbenDerAuswahl();
      if (Karte.sicht === "ueberblick") legende();
    });
  }
  function legende() {
    const g = gebiet(), sel = auswahl() || (g ? { dimension: g.dimension, wert: g.werte[0] } : null), teile = [];
    if (sel) {
      teile.push(`<i class="punkt" style="background:var(--gut)"></i><span>Halt der Auswahl, läuft rund</span>`,
        `<i class="punkt" style="background:var(--mittel)"></i><span>etwas zäh</span>`, `<i class="punkt" style="background:var(--schlecht)"></i><span>schwierig; ein Klick auf einen Halt zeigt seine Linien</span>`);
      teile.push(sel.dimension === "bahnhof" ? `<i class="strich" style="background:linear-gradient(90deg, var(--verbindung-1) 33%, var(--verbindung-2) 33% 66%, var(--verbindung-3) 66%)"></i><span>Linien ab diesem Bahnhof auf ihrem Weg, je Linie eine Farbe; Fernverkehr breiter</span>`
        : `<i class="strich" style="background:var(--tinte);opacity:.5"></i><span>Strecke der Auswahl; je breiter, desto mehr Fahrten</span>`);
    }
    teile.push(`<i class="strich" style="background:${farbe()};height:5px"></i><span>hier kamen ${App.a.filter.length ? "" : "bei Zügen "}die meisten Minuten Verspätung dazu; je breiter, desto mehr</span>`,
      `<i class="punkt" style="border:2px solid ${farbe()};width:14px;height:14px"></i><span>Platz in der Liste „Wo Verspätung entsteht“</span>`);
    if (typeof Orte !== "undefined") teile.push(...Orte.legende()); // const Orte (orte.js) hängt nicht an window
    if (typeof Puls !== "undefined") teile.push(...Puls.legende());
    $("legende").innerHTML = teile.join("");
  }
  function betrete() {
    legende();
    Karte.wenn(marken);
  }
  App.modul("ueberblick", { start, lade, zeige: betrete });
})();
