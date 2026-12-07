// Anwendung: eine Auswahl (Zeitraum, Ort oder Linie, Filter, Toleranz) gilt für alle Sichten. Links steht die
// Auswahl, in der Mitte die Karte, rechts das Ergebnis der Sicht. Die Sichten (ueberblick.js, lage.js, erkunden.js,
// abfrage.js, reise.js, zahlen.js) und die Karte (karte.js) melden sich hier an; der Zustand steht in der Adresse und lässt sich teilen.
"use strict";
const App = (() => {
  const { $, esc, zwei } = FS;
  const html = document.documentElement;
  const SICHTEN = ["ueberblick", "reise", "lage", "erkunden", "abfrage", "zahlen", "aufzuege"];
  const NORMAL = ["ueberblick", "reise", "zahlen", "aufzuege"]; // Sichten der Normalansicht
  const OHNE_KARTE = ["abfrage", "zahlen", "reise", "aufzuege"]; // Sichten, die die volle Breite nutzen und die Karte verbergen
  const UNTERSICHT = { aufzuege: "zahlen" }; // Sichten ohne eigenen Reiter: der Reiter der übergeordneten Sicht gilt als gewählt
  // Dimensionen der Suche „Ort, Linie, Verbund“ aus editor.ansicht_suche_dimensionen ("Dimension|Überschrift|Vorwort"),
  // in dieser Reihenfolge; Züge nur, wenn der Suchtext zu editor.ansicht_suche_zug_muster passt (Vorgabe: ein Wort nur
  // aus Ziffern). Gesetzt, sobald die Einstellungen da sind.
  const ORTE = [], ORT_NAMEN = {}, VORWORT = {};
  function setzeSuchDimensionen(liste) {
    for (const s of liste) {
      const [d, name, vor] = s.split("|");
      ORTE.push(d); ORT_NAMEN[d] = name; VORWORT[d] = vor;
    }
  }
  const GATTUNG = "gattung"; // Dimension der Verkehrsmittel-Auswahl links (Pillen statt Chips)
  const KREUZ = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3L3 9"/></svg>';

  // a: die Auswahl; m: Zustand einzelner Sichten (Zeitpunkt der Lage, Frage der Abfrage, Pivot), ebenfalls in der Adresse
  const a = { experte: false, sicht: "ueberblick", von: "", bis: "", filter: [], toleranz: 0, kennzahl: "puenktlichkeit", m: {} };
  const module = {}, veraltet = {};
  const hoerer = [];
  let konfig = null, vz = null, an = null;

  // ---------- Tage ----------
  const tagPlus = (s, n) => { const d = new Date(s + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const heute = () => konfig.jetzt.slice(0, 10); // Datum in Ortszeit der Auskunft
  const gestern = () => tagPlus(heute(), -1);
  const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
  const tagLang = s => { const d = new Date(s + "T12:00:00Z"); return `${d.getUTCDate()}. ${MONATE[d.getUTCMonth()]}`; };
  const wochentag = s => new Date(s + "T12:00:00Z").toLocaleDateString("de-DE", { weekday: "long", timeZone: "UTC" });
  function zeitraumText(von, bis) {
    if (von === bis) {
      if (von === heute()) return "Heute bisher";
      if (von === gestern()) return "Gestern";
      return `Am ${wochentag(von)}, ${tagLang(von)}`;
    }
    const v = new Date(von + "T12:00:00Z"), b = new Date(bis + "T12:00:00Z");
    if (v.getUTCFullYear() === b.getUTCFullYear() && v.getUTCMonth() === b.getUTCMonth()) return `Vom ${v.getUTCDate()}. bis ${tagLang(bis)}`;
    return `Vom ${tagLang(von)} bis ${tagLang(bis)}`;
  }

  // ---------- Laden: Leiste nach kurzer Wartezeit, Text erst bei längerer ----------
  const laden = { laufend: new Map(), nr: 0, leiste: 0, text: 0 };
  function ladeZeigen() {
    const gruende = [...new Set(laden.laufend.values())].filter(Boolean);
    $("ladezustand").textContent = gruende.length ? gruende[0] : "";
  }
  function ladeStart(grund) {
    const nr = ++laden.nr;
    laden.laufend.set(nr, grund);
    if (laden.laufend.size === 1) {
      laden.leiste = setTimeout(() => $("ladeleiste").classList.add("aktiv"), (konfig && konfig.lade_leiste_ab_ms) ?? 200);
      laden.text = setTimeout(ladeZeigen, (konfig && konfig.lade_hinweis_ab_ms) ?? 3000);
    }
    return nr;
  }
  function ladeEnde(nr) {
    laden.laufend.delete(nr);
    if (!laden.laufend.size) {
      clearTimeout(laden.leiste); clearTimeout(laden.text);
      $("ladeleiste").classList.remove("aktiv"); $("ladezustand").textContent = "";
    } else if ($("ladezustand").textContent) ladeZeigen();
  }
  // Anfrage mit Ladeanzeige; nach einer Zeitüberschreitung (502–504, etwa direkt nach einem Neustart) erneut versuchen.
  // Jede Anfrage geht an die Hörer des Ladeprotokolls (beiLaden): Pfad, Grund, Zustand, Dauer und Größe.
  const ladeHoerer = [];
  let abfrageNr = 0;
  // Namen der Pfade für Ladeprotokoll und Ladefenster; sonst gilt der Grund der Anfrage
  const PFADNAMEN = { "/muster/ursachen": "Ursachen der Verspätung", "/muster/entstehung": "Wo Verspätung entsteht", "/muster/puffer": "Umstiegspuffer",
    "/muster/anlagen": "Aufzüge und Rolltreppen", "/muster/bahnsteige": "Bahnsteige", "/muster/gleiswechsel": "Gleiswechsel", "/muster/leihfahrzeuge/bahnhof": "Leihräder und Roller",
    "/erkunden/verbindungen": "Verbindungen laut Fahrplan", "/erkunden/netz": "Wege der Linien", "/erkunden/abfrage": "Pünktlichkeit und Kennzahlen",
    "/erkunden/karte": "Bahnhöfe auf der Karte", "/erkunden/pivot": "Zahlen für den Pivot", "/muster/linienverlauf": "Strecke der Linie",
    "/muster/zahlen": "Zahlen des Tages", "/muster/nutzung": "Nutzung der Seite", "/muster/anlagen/uebersicht": "Aufzüge und Rolltreppen", "/start/zahlen": "Zahlen der letzten Tage", "/muster/zusammenhang": "Zusammenhänge", "/karte/prognosen": "Prognosen",
    "/karte/tafel": "Abfahrtstafel", "/karte/anschluesse": "Umstiege", "/karte/lage": "Lage der Fahrten", "/karte/halt": "Fahrten am Halt",
    "/karte/baustellen": "Autobahn-Ereignisse", "/karte/warnungen": "Warnungen", "/muster/wetter/lage": "Wetter", "/muster/anlagen/lage": "Aufzüge und Rolltreppen",
    "/muster/leihfahrzeuge/karte": "Leihräder und Roller", "/muster/leihfahrzeuge/punkt": "Leihräder und Roller", "/muster/anlagen/meldungen": "Beobachtete Bahnhöfe",
    "/reise/einzeln": "Einzelne Fahrt", "/editor/abfrage": "Eigene Frage", "/karte/konfig": "Einstellungen der Anwendung", "/erkunden/verzeichnis": "Verzeichnis der Merkmale",
    "/karte/namen": "Namen der Fahrten" };
  const ladeName = (url, grund) => PFADNAMEN[url.split("?")[0]] || grund.replace(/ …$/, "");
  // still: Auffrischen im Hintergrund, ohne Ladeleiste, Ladefenster und Ladeprotokoll
  async function hole(url, body, { grund = "Daten werden geladen …", signal, still = false } = {}) {
    const nr = still ? 0 : ladeStart(grund);
    const e = { id: ++abfrageNr, url, methode: body ? "POST" : "GET", grund, start: performance.now(), zustand: "laeuft", versuch: 0, bytes: 0 };
    const melde = () => { if (still) return; for (const h of ladeHoerer) { try { h({ ...e }); } catch (f) { console.error("Ladeprotokoll:", f); } } };
    melde();
    try {
      for (let versuch = 0; ; versuch++) {
        try {
          const d = await FS.json(url, body, { signal, meta: m => { e.bytes = m.bytes; } });
          e.zustand = "fertig";
          return d;
        } catch (f) {
          const grenze = an ? an.wiederholen : 0;
          if (!f.nochmal || versuch >= grenze || (signal && signal.aborted)) {
            e.zustand = f.name === "AbortError" ? "abgebrochen" : "fehler";
            throw f;
          }
          if (!still) { laden.laufend.set(nr, "Der Server braucht gerade länger, neuer Versuch läuft …"); ladeZeigen(); }
          e.versuch = versuch + 1; melde();
          await new Promise(ok => setTimeout(ok, an.wiederholen_nach_ms));
        }
      }
    } finally { e.ms = performance.now() - e.start; melde(); if (!still) ladeEnde(nr); }
  }

  // ---------- Statistik: was die Seite dem Server meldet ----------
  // Gewählte Sicht, gewählter Suchtreffer, Modus, Teilen und 3D: nur der Name, kein Text der Eingabe. Wer „Do Not Track“
  // oder Global Privacy Control sendet, meldet nichts; der Server zählt solche Besucher ohnehin nicht.
  function melde(art, schluessel) {
    if (navigator.doNotTrack === "1" || navigator.globalPrivacyControl) return;
    try { navigator.sendBeacon("/statistik/ereignis", new Blob([JSON.stringify({ art, schluessel })], { type: "application/json" })); } catch { /* ohne Statistik */ }
  }

  // ---------- Adresse ----------
  function zustand() {
    const z = { s: a.sicht, v: a.von, b: a.bis, f: a.filter, t: a.toleranz, k: a.kennzahl, m: a.m };
    if (a.experte) z.x = 1;
    return z;
  }
  function schreibeAdresse() {
    history.replaceState(null, "", location.pathname + "#" + encodeURIComponent(JSON.stringify(zustand())));
  }

  // ---------- Teilen: Link /teilen/… mit Vorschaubild und eigenem Text (abfrage/teilen.go) ----------
  // Der Link trägt Ansicht und Text als base64url-JSON im Pfad: den Anker sieht kein Server, der Pfad schon.
  function teilLink() {
    const z = zustand(), text = $("teilenText").value.trim();
    if (text) z.n = text.slice(0, an.teilen_text_max);
    const bytes = new TextEncoder().encode(JSON.stringify(z));
    let roh = "";
    for (const b of bytes) roh += String.fromCharCode(b);
    return location.origin + "/teilen/" + btoa(roh).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  let teilUhr = 0;
  function teilHinweis(text) { $("teilenHinweis").textContent = text; }
  function zeigeTeilbild() {
    const link = teilLink(), bild = $("teilenBild");
    if (link.length - location.origin.length - 8 > an.teilen_max_laenge) {
      teilHinweis(`Der Text ist für einen Link zu lang. Bitte kürzen, höchstens ${an.teilen_text_max} Zeichen.`);
      return;
    }
    $("teilenLaedt").hidden = false;
    bild.onload = () => { $("teilenLaedt").hidden = true; };
    bild.onerror = () => { $("teilenLaedt").hidden = true; teilHinweis("Das Vorschaubild ließ sich gerade nicht erstellen. Der Link führt trotzdem in diese Ansicht."); };
    bild.src = link + "/vorschau.png";
  }
  function oeffneTeilen() {
    const d = $("teilenDialog"), max = an ? an.teilen_text_max : 0;
    $("teilenEigen").hidden = !max;
    $("teilenText").maxLength = max;
    $("teilenZaehler").textContent = `${$("teilenText").value.length} von ${max}`;
    $("teilenSenden").hidden = !navigator.share;
    teilHinweis("");
    zeigeTeilbild();
    d.showModal();
  }
  function richteTeilenEin() {
    $("teilen").addEventListener("click", () => { if (an) oeffneTeilen(); });
    $("teilenText").addEventListener("input", () => {
      $("teilenZaehler").textContent = `${$("teilenText").value.length} von ${an.teilen_text_max}`;
      teilHinweis("");
      clearTimeout(teilUhr);
      teilUhr = setTimeout(zeigeTeilbild, 700); // erst nach einer Tipp-Pause neu zeichnen lassen
    });
    $("teilenKopieren").addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(teilLink()); melde("teilen", "Link kopiert"); teilHinweis("Link kopiert. Beim Einfügen zeigt der Messenger das Vorschaubild."); }
      catch { teilHinweis("Kopieren ist hier nicht erlaubt. Den Link aus dem Teilen-Menü nehmen oder die Adresse oben im Browser kopieren."); }
    });
    $("teilenSenden").addEventListener("click", async () => {
      try { await navigator.share({ title: document.title, text: $("teilenText").value.trim() || undefined, url: teilLink() }); melde("teilen", "Teilen-Menü"); }
      catch (e) { if (e.name !== "AbortError") teilHinweis("Teilen hat nicht geklappt. Stattdessen „Link kopieren“ nutzen."); }
    });
  }
  function leseAdresse() {
    const q = new URLSearchParams(location.search);
    if (q.get("sicht") && SICHTEN.includes(q.get("sicht"))) { a.sicht = q.get("sicht"); a.experte = !NORMAL.includes(a.sicht); }
    if (q.get("zeit")) a.m.zeit = q.get("zeit");
    if (location.hash.length < 2) return;
    let z;
    try { z = JSON.parse(decodeURIComponent(location.hash.slice(1))); }
    catch { zeigeFehler("Der Link enthält keine lesbare Auswahl. Die Seite zeigt die Vorgabe."); return; }
    if (!z || typeof z !== "object" || Array.isArray(z)) return;
    // Alles aus dem Fragment ist fremde Eingabe: nur geprüfte Werte übernehmen (address.js)
    const A = AddressInput;
    if ("kennzahl" in z && "dimensionen" in z) { // Link der früheren Abfrage-Seite: eine Frage
      Object.assign(a, { experte: true, sicht: "abfrage", von: A.day(z.von), bis: A.day(z.bis), filter: A.filters(z.filter), kennzahl: A.key(z.kennzahl, a.kennzahl) });
      a.toleranz = A.tolerance(z.toleranz_min, a.toleranz);
      a.m.frage = { dimensionen: A.keys(z.dimensionen) }; a.m.fragen = 1;
      return;
    }
    if ("r" in z || "p" in z) { // Link der früheren Seite Erkunden
      Object.assign(a, { experte: true, sicht: z.r === "pivot" ? "abfrage" : "erkunden", von: A.day(z.v), bis: A.day(z.b), toleranz: A.tolerance(z.t), filter: A.filters(z.f), kennzahl: A.key(z.k, a.kennzahl) });
      if (z.r === "pivot") a.m.pivot = { dimensionen: A.keys(z.p), teil: "pivot", sofort: !!z.a };
      return;
    }
    a.experte = !!z.x;
    if (SICHTEN.includes(z.s)) a.sicht = z.s;
    a.von = A.day(z.v); a.bis = A.day(z.b); a.toleranz = A.tolerance(z.t); a.kennzahl = A.key(z.k, a.kennzahl);
    a.filter = A.filters(z.f);
    if ("m" in z) a.m = A.memory(z.m);
  }

  // ---------- Auswahl ändern ----------
  let stand = 0;
  let modusVorher = null;
  // Was die Auswahl bestimmt, als Namen für die Statistik: der Zeitraum nach Art, die Verkehrsmittel nach Wahl
  const zeitArt = () => a.von !== a.bis ? "Zeitraum" : a.von === heute() ? "heute" : a.von === gestern() ? "gestern" : "anderer Tag";
  const verkehrArt = () => { const f = a.filter.find(x => x.dimension === GATTUNG && x.operator === "ist"); return f ? gattungText(f.werte) : "alle"; };
  function setze(teil = {}) {
    const vorher = JSON.stringify([a.von, a.bis, a.filter, a.toleranz, a.kennzahl]);
    const vorZeit = [a.von, a.bis].join(), vorVerkehr = verkehrArt();
    Object.assign(a, teil);
    if (!a.experte) { if (!NORMAL.includes(a.sicht)) a.sicht = "ueberblick"; a.bis = a.von; a.toleranz = vz.toleranz_vorgabe_min; }
    if (a.bis < a.von) a.bis = a.von;
    const geaendert = JSON.stringify([a.von, a.bis, a.filter, a.toleranz, a.kennzahl]) !== vorher;
    if (geaendert) stand++;
    if (konfig && vorZeit && [a.von, a.bis].join() !== vorZeit) melde("auswahl", `Zeit: ${zeitArt()}`);
    if (konfig && verkehrArt() !== vorVerkehr) melde("auswahl", `Verkehrsmittel: ${verkehrArt()}`);
    schreibeAdresse();
    zeichne();
    if (modusVorher !== null && modusVorher !== a.experte) { for (const h of modusHoerer) h(a.experte); melde("modus", a.experte ? "experte" : "normal"); }
    modusVorher = a.experte;
    if (geaendert) {
      for (const n of Object.keys(module)) veraltet[n] = true;
      for (const h of hoerer) h(a);
      if (module[a.sicht]) { veraltet[a.sicht] = false; module[a.sicht].lade(); }
    }
  }
  // Filter: je Dimension und Operator eine Werteliste; ein zweiter Klick auf denselben Wert nimmt ihn heraus
  function schalteFilter(d, wert, op = "ist") {
    if (!AddressInput.OPERATORS.includes(op)) return; // nur „ist“ und „ist_nicht“
    const f = a.filter.map(x => ({ ...x, werte: [...x.werte] }));
    const andere = op === "ist" ? "ist_nicht" : "ist";
    for (const x of f) if (x.dimension === d && x.operator === andere) x.werte = x.werte.filter(w => w !== wert);
    let g = f.find(x => x.dimension === d && x.operator === op);
    if (!g) { g = { dimension: d, operator: op, werte: [] }; f.push(g); }
    g.werte = g.werte.includes(wert) ? g.werte.filter(w => w !== wert) : [...g.werte, wert];
    setze({ filter: f.filter(x => x.werte.length) });
  }
  // Ort oder Linie: in der Normalansicht genau ein Ort, im Expertenmodus je Dimension ein Wert dazu
  function setzeOrt(d, wert) {
    let f = a.filter.filter(x => a.experte ? x.dimension !== d : !ORTE.includes(x.dimension));
    if (wert) f = [...f, { dimension: d, operator: "ist", werte: [wert] }];
    setze({ filter: f });
  }

  // ---------- Verkehrsmittel: Gattungen als Pillen, Schnellwahl je Bereich ----------
  // Alle an heißt: kein Filter. Sonst ein Filter gattung ist [gewählte], wie jeder andere Filter für alle Sichten.
  const gattungStufen = () => ((vz && vz.dimensionen.find(x => x.schluessel === GATTUNG)) || { stufen: [] }).stufen;
  // Bereiche (Fern-, Nahverkehr) in der Reihenfolge der Gattungen; ein Bereich, der selbst Gattung ist (ohne Zuordnung), fehlt
  const gattungBereiche = () => [...new Set(gattungStufen().map(g => vz.gattung_bereich[g]))].filter(b => b && !gattungStufen().includes(b));
  const imBereich = b => gattungStufen().filter(g => vz.gattung_bereich[g] === b);
  function gattungenAn() {
    const f = a.filter.find(x => x.dimension === GATTUNG && x.operator === "ist");
    return new Set(f ? f.werte : gattungStufen());
  }
  function setzeGattungen(an) {
    const alle = gattungStufen();
    let f = a.filter.filter(x => x.dimension !== GATTUNG);
    if (an.size && an.size < alle.length) f = [...f, { dimension: GATTUNG, operator: "ist", werte: alle.filter(g => an.has(g)) }];
    setze({ filter: f });
  }
  function gattungText(werte) {
    const w = new Set(werte);
    for (const b of gattungBereiche()) {
      const gs = imBereich(b);
      if (gs.length === w.size && gs.every(g => w.has(g))) return `nur ${b}`;
    }
    const ohne = gattungStufen().filter(g => !w.has(g));
    return ohne.length < werte.length && ohne.length <= 3 ? `ohne ${ohne.join(", ")}` : `nur ${werte.join(", ")}`;
  }
  function zeichneGattungen() {
    if (!vz || !vz.gattung_bereich) return;
    const an = gattungenAn(), alle = gattungStufen(), gleich = gs => gs.length === an.size && gs.every(g => an.has(g));
    $("gattungSchnell").innerHTML = `<button type="button" data-schnell="" aria-pressed="${an.size === alle.length}">Alle</button>` +
      gattungBereiche().map(b => `<button type="button" data-schnell="${esc(b)}" aria-pressed="${gleich(imBereich(b))}">${esc(b)}</button>`).join("");
    $("gattungWahl").innerHTML = alle.map(g => `<button type="button" data-gattung="${esc(g)}" aria-pressed="${an.has(g)}" title="${esc(vz.gattung_bereich[g] || "")}">${esc(g)}</button>`).join("");
  }
  function richteGattungenEin() {
    $("gattungWahl").addEventListener("click", e => {
      const b = e.target.closest("[data-gattung]");
      if (!b) return;
      const an = gattungenAn(), g = b.dataset.gattung;
      if (an.has(g)) an.delete(g); else an.add(g);
      setzeGattungen(an.size ? an : new Set(gattungStufen())); // keine Gattung heißt: alle
    });
    $("gattungSchnell").addEventListener("click", e => {
      const b = e.target.closest("[data-schnell]");
      if (b) setzeGattungen(new Set(b.dataset.schnell ? imBereich(b.dataset.schnell) : gattungStufen()));
    });
  }

  // ---------- Darstellung der Auswahl ----------
  const dimName = d => ((vz && vz.dimensionen.find(x => x.schluessel === d)) || { name: d }).name;
  function ortText() {
    const ort = a.filter.find(f => f.operator === "ist" && ORTE.includes(f.dimension) && f.werte.length === 1);
    if (!ort) return a.filter.length ? "" : "in ganz Deutschland";
    return `${VORWORT[ort.dimension] || "in"} ${ort.werte[0]}`;
  }
  // Name der Anwendung (editor.ansicht_name); bis die Einstellungen da sind, der Name aus app.html
  const NAME_START = (document.querySelector('meta[name="application-name"]') || {}).content || document.title;
  const name = () => (an && an.name) || NAME_START;
  function zeichneSatz() {
    if (!konfig || !a.von) return;
    if (a.sicht === "reise") { // die Reise rechnet über alle aufgezeichneten Tage, die Auswahl links gilt nicht
      $("satz").textContent = "Wann fahre ich am besten los?";
      document.title = `Reise · ${name()}`;
      return;
    }
    if (a.sicht === "aufzuege") { // die Seite gilt für ganz Deutschland und die ganze Aufzeichnung
      $("satz").textContent = "Aufzüge und Rolltreppen in ganz Deutschland";
      document.title = `Aufzüge und Rolltreppen · ${name()}`;
      return;
    }
    if (a.sicht === "zahlen") { // die Zahlen gelten für ganz Deutschland, nur der Tag zählt
      $("satz").innerHTML = `<button type="button" data-teil="zeit">${esc(zeitraumText(a.von, a.von))}</button> in ganz Deutschland`;
      document.title = `Zahlen · ${zeitraumText(a.von, a.von)} · ${name()}`;
      return;
    }
    const ort = ortText();
    const rest = a.filter.filter(f => !(f.operator === "ist" && ORTE.includes(f.dimension) && f.werte.length === 1 && ort.endsWith(f.werte[0])));
    const zusatz = rest.map(f => f.dimension === GATTUNG && f.operator === "ist" ? gattungText(f.werte)
      : `${f.operator === "ist_nicht" ? "ohne" : "nur"} ${dimName(f.dimension)} ${f.werte.join(", ")}`).join(" · ");
    $("satz").innerHTML = `<button type="button" data-teil="zeit">${esc(zeitraumText(a.von, a.bis))}</button>` +
      (ort ? ` <button type="button" data-teil="ort">${esc(ort)}</button>` : "") +
      (zusatz ? `<span class="klein leise" style="display:block;font-weight:500;margin-top:4px">${esc(zusatz)}</span>` : "");
    document.title = `${zeitraumText(a.von, a.bis)} ${ort} · ${name()}`.replace(/\s+/g, " ");
  }
  function zeichneChips() {
    $("chips").innerHTML = a.filter.filter(f => f.dimension !== GATTUNG).flatMap(f => f.werte.map(w =>
      `<span class="chip${f.operator === "ist_nicht" ? " nicht" : ""}" title="${esc(dimName(f.dimension))}"><span>${f.operator === "ist_nicht" ? "ohne " : ""}${esc(w)}</span>` +
      `<button type="button" data-d="${esc(f.dimension)}" data-w="${esc(w)}" data-o="${esc(f.operator)}" aria-label="${esc(w)} entfernen">${KREUZ}</button></span>`)).join("");
  }
  function zeichneZeit() {
    const t = a.von === a.bis ? (a.von === heute() ? "heute" : a.von === gestern() ? "gestern" : "frei") : "frei";
    for (const b of $("tagwahl").querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.tag === t));
    $("zeitTitel").textContent = a.experte ? "Zeitraum" : "Tag";
    $("zeitraum").hidden = !(a.experte || t === "frei");
    $("bis").closest("label").hidden = !a.experte;
    $("von").closest("label").firstChild.textContent = a.experte ? "Von" : "Datum";
    $("zeitraum").style.gridTemplateColumns = a.experte ? "" : "1fr";
    $("von").value = a.von; $("bis").value = a.bis;
    const d = new Date(a.von + "T12:00:00Z");
    $("tagFrei").textContent = t === "frei" && !a.experte ? `${d.getUTCDate()}.${d.getUTCMonth() + 1}.` : "Datum";
  }
  function zeichneGruppen() {
    for (const g of $("auswahl").querySelectorAll(".gruppe")) {
      const sichten = (g.dataset.sichten || "").split(" ");
      g.hidden = !sichten.includes(a.sicht) || (g.dataset.modus === "experte" && !a.experte);
    }
    for (const el of document.querySelectorAll("[data-modus='experte']:not(.gruppe)")) el.hidden = !a.experte;
  }
  function zeichne() {
    html.dataset.modus = a.experte ? "experte" : "normal";
    html.dataset.sicht = a.sicht;
    document.querySelector('meta[name="theme-color"]').content = a.experte ? "#090b0e" : "#f6f7f5";
    $("schalter").setAttribute("aria-checked", String(a.experte));
    for (const b of document.querySelectorAll(".sichten button")) b.setAttribute("aria-selected", String(b.dataset.sicht === (UNTERSICHT[a.sicht] || a.sicht)));
    // auf schmalen Bildschirmen wischt die Leiste der Sichten: die gewählte bleibt im Bild
    const gewaehlt = document.querySelector('.sichten button[aria-selected="true"]'), leiste = gewaehlt && gewaehlt.parentElement;
    if (leiste && leiste.scrollWidth > leiste.clientWidth) leiste.scrollTo({ left: gewaehlt.offsetLeft - (leiste.clientWidth - gewaehlt.offsetWidth) / 2, behavior: "smooth" });
    if (vz) $("toleranz").value = String(a.toleranz);
    zeichneZeit(); zeichneChips(); zeichneSatz(); zeichneGruppen(); zeichneGattungen();
    if ($("wahlFenster").open) zeichneWahlFenster();
  }

  // ---------- Sichten ----------
  let aktiv = null;
  function zeigeSicht() {
    if (detailOffen) schliesseDetail(false);
    for (const s of SICHTEN) $("s-" + s).hidden = s !== a.sicht;
    if (aktiv !== a.sicht) {
      if (aktiv && module[aktiv] && module[aktiv].verlasse) module[aktiv].verlasse();
      aktiv = a.sicht;
      melde("sicht", a.sicht);
      for (const h of sichtHoerer) h(a.sicht);
    }
    const m = module[a.sicht];
    if (!m) return;
    if (veraltet[a.sicht] !== false) { veraltet[a.sicht] = false; m.lade(); }
    if (m.zeige) m.zeige();
    if (OHNE_KARTE.includes(a.sicht)) blatt("voll"); else if (blattStufe === "voll" && !detailOffen) blatt("halb");
  }
  function wechsleSicht(s) {
    if (!SICHTEN.includes(s) || (!a.experte && !NORMAL.includes(s))) return;
    a.sicht = s; schreibeAdresse(); zeichne(); zeigeSicht();
  }
  const sichtHoerer = [];

  // ---------- Expertenmodus: Umbau ----------
  // Abbau: die Bedienelemente fahren aus dem Bild (links nach links, das Ergebnis nach rechts, die Sichten nach oben).
  // Umschalten: die leere Fläche wechselt die Farbe, über die Karte laufen Messraster und Abtastlinie, die Karte kippt.
  // Einsetzen: die neuen Elemente klappen nacheinander von oben auf und rasten ein (im Expertenmodus mit Bernsteinkante).
  // Läuft mit den Elementen selbst (Web Animations), also auf jedem Gerät; bei reduzierter Bewegung nur der Wechsel.
  const UMBAU = { aus_ms: 280, aus_versatz_ms: 24, aus_versatz_max_ms: 220, pause_ms: 120, ein_ms: 520, ein_versatz_ms: 48, ein_versatz_max_ms: 640,
    kurve_aus: "cubic-bezier(.55, 0, .9, .4)", kurve_ein: "cubic-bezier(.16, 1, .3, 1)", weg_px: 32, hoch_px: 14, kante: "inset 0 2px 0 #ffb347",
    zurueck_faktor: .7, hud_ms: 2600,
    kippen_grad: 42, drehen_grad: -14, kippen_ms: 1100, aufrichten_nach_ms: 1700, aufrichten_ms: 1300, entschluesseln_ms: 520, zeichen: "ABCDEFGHKLMNPRSTUVXZ0123456789/#" };
  let umbauLaeuft = false;
  const imBild = el => { if (!el || el.hidden) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight; };
  function bauteile() {
    const sicht = $("s-" + a.sicht);
    return {
      kopf: [...document.querySelectorAll(".sichten button")].filter(imBild),
      links: [...$("auswahl").querySelectorAll(".gruppe")].filter(imBild),
      rechts: [$("ergebnis").querySelector(".ergebnis-kopf"), ...(sicht ? [...sicht.children] : [])].filter(imBild),
    };
  }
  function schalteModus(experte) {
    if (experte === a.experte || umbauLaeuft) return;
    const ziel = { experte };
    if (!experte) {
      // die Normalansicht kennt einen Tag und einen Ort: der zuletzt gewählte Ort bleibt, weitere Filter gehen
      const ort = a.filter.filter(f => f.operator === "ist" && ORTE.includes(f.dimension)).pop();
      Object.assign(ziel, { sicht: NORMAL.includes(a.sicht) ? a.sicht : "ueberblick", bis: a.von, filter: [...(ort ? [{ ...ort, werte: ort.werte.slice(-1) }] : []), ...a.filter.filter(f => f.dimension === GATTUNG && f.operator === "ist")] });
    }
    const wechsle = () => { setze(ziel); zeigeSicht(); };
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || !Element.prototype.animate) { wechsle(); return; }
    umbauLaeuft = true;
    $("schalter").setAttribute("aria-checked", String(experte)); // der Schalter antwortet sofort
    const f = experte ? 1 : UMBAU.zurueck_faktor;
    html.classList.add("umbau");
    // Abbau
    const alt = bauteile(), weg = [];
    const fahreWeg = (els, dx, dy) => els.forEach((el, n) => weg.push(el.animate(
      [{ opacity: 1, transform: "none" }, { opacity: 0, transform: `translate(${dx}px, ${dy}px)` }],
      { duration: UMBAU.aus_ms * f, delay: Math.min(n * UMBAU.aus_versatz_ms, UMBAU.aus_versatz_max_ms) * f, easing: UMBAU.kurve_aus, fill: "forwards" })));
    fahreWeg(alt.kopf, 0, -UMBAU.hoch_px);
    fahreWeg(alt.links, -UMBAU.weg_px, 0);
    fahreWeg(alt.rechts, UMBAU.weg_px, 0);
    Promise.all(weg.map(x => x.finished)).catch(() => {}).then(() => {
      try {
        wechsle();
        if (experte) hudEin();
        // Einsetzen: neue Animationen zuerst anlegen (sie halten die Elemente unsichtbar bis zu ihrem Einsatz), dann den Abbau lösen
        const neu = bauteile(), kante = experte ? UMBAU.kante : "inset 0 0 0 transparent", aus = "inset 0 0 0 transparent";
        let n = 0;
        const setzeEin = (el, bei) => {
          const verzug = UMBAU.pause_ms * f + Math.min(n++ * UMBAU.ein_versatz_ms, UMBAU.ein_versatz_max_ms) * f;
          el.animate([
            { opacity: 0, transform: `translateY(${-UMBAU.hoch_px}px)`, clipPath: "inset(0 0 100% 0)", boxShadow: kante },
            { opacity: 1, transform: "none", clipPath: "inset(0 0 0% 0)", boxShadow: kante, offset: .55 },
            { opacity: 1, transform: "none", clipPath: "inset(0 0 0% 0)", boxShadow: aus }],
            { duration: UMBAU.ein_ms * f, delay: verzug, easing: UMBAU.kurve_ein, fill: "backwards" });
          if (bei) bei(el, verzug);
        };
        neu.kopf.forEach(el => setzeEin(el, experte && el.dataset.modus ? entschluessle : null));
        neu.links.forEach(el => setzeEin(el));
        neu.rechts.forEach(el => setzeEin(el));
        for (const x of weg) x.cancel();
        setTimeout(() => { html.classList.remove("umbau"); umbauLaeuft = false; }, (UMBAU.pause_ms + UMBAU.ein_versatz_max_ms + UMBAU.ein_ms) * f);
      } catch (e) {
        for (const x of weg) x.cancel();
        html.classList.remove("umbau"); umbauLaeuft = false;
        throw e;
      }
    });
  }
  // Karte kippt in eine schräge Lageansicht und richtet sich wieder auf
  // Ruhelage der Kamera nach dem Umbau: ein Modul kann sie vorgeben (etwa 3D im Überblick), sonst die Lage davor
  let ruhe = null;
  function kippeKarte() {
    const m = typeof Karte !== "undefined" && Karte.map;
    if (!m || OHNE_KARTE.includes(a.sicht)) return; // die Kamera bewegt sich auch, während der dunkle Stil lädt
    const p = m.getPitch(), b = m.getBearing(), weich = t => 1 - Math.pow(1 - t, 3);
    m.easeTo({ pitch: Math.min(60, p + UMBAU.kippen_grad), bearing: b + UMBAU.drehen_grad, duration: UMBAU.kippen_ms, easing: weich });
    setTimeout(() => m.easeTo({ ...((ruhe && ruhe()) || { pitch: p, bearing: b }), duration: UMBAU.aufrichten_ms, easing: weich }), UMBAU.aufrichten_nach_ms);
  }
  // Beschriftung entschlüsselt sich Zeichen für Zeichen von links; der Name bleibt für Vorleser im aria-label
  function entschluessle(el, verzug) {
    const echt = el.textContent, start = performance.now() + verzug;
    el.setAttribute("aria-label", echt);
    const schritt = jetzt => {
      const anteil = Math.max(0, Math.min(1, (jetzt - start) / UMBAU.entschluesseln_ms)), fertig = Math.floor(anteil * echt.length);
      el.textContent = anteil >= 1 ? echt : echt.slice(0, fertig) + [...echt.slice(fertig)].map(c => c === " " ? " " : UMBAU.zeichen[Math.floor(Math.random() * UMBAU.zeichen.length)]).join("");
      if (anteil < 1) requestAnimationFrame(schritt); else el.removeAttribute("aria-label");
    };
    requestAnimationFrame(schritt);
  }
  // HUD im Expertenmodus: Bernsteinkante unter dem Kopf, Messraster und Abtastlinie über der Karte, Karte kippt
  let hudZeit = 0;
  function hudEin() {
    html.classList.remove("hud-ein");
    void html.offsetWidth;
    const r = $("schalter").querySelector(".spur").getBoundingClientRect();
    html.style.setProperty("--iris-x", `${Math.round(r.left + r.width / 2)}px`); // die Kante zieht vom Schalter aus
    html.classList.add("hud-ein");
    kippeKarte();
    const raster = document.createElement("div"), linie = document.createElement("div");
    raster.className = "hud-raster";
    linie.className = "abtaster";
    $("kartenbereich").append(raster, linie);
    clearTimeout(hudZeit);
    hudZeit = setTimeout(() => { html.classList.remove("hud-ein"); raster.remove(); linie.remove(); }, UMBAU.hud_ms);
  }
  const modusHoerer = [];

  // ---------- Detail aus der Karte (Halt, Abschnitt, Baustelle, Warnung) ----------
  let detailOffen = false, detailZu = null;
  function zeigeDetail(beimSchliessen) {
    klappeRechts(false); // ein Klick auf der Karte, der rechts etwas zeigt, holt die Leiste zurück
    if (detailOffen && detailZu) detailZu();
    detailOffen = true; detailZu = beimSchliessen || null;
    for (const s of SICHTEN) $("s-" + s).hidden = true;
    $("s-detail").hidden = false;
    $("detailZurueck").lastElementChild.textContent = { ueberblick: "Zurück zum Überblick", lage: "Zurück zur Lage", erkunden: "Zurück zu Erkunden", abfrage: "Zurück zur Abfrage", zahlen: "Zurück zu den Zahlen", reise: "Zurück zur Reise" }[a.sicht];
    $("ergebnis").scrollTop = 0;
    if (blattStufe === "klein") blatt("halb");
    return $("detail");
  }
  function schliesseDetail(neuZeigen = true) {
    if (!detailOffen) return;
    detailOffen = false;
    $("s-detail").hidden = true;
    if (detailZu) { const f = detailZu; detailZu = null; f(); }
    if (neuZeigen) zeigeSicht();
  }

  // ---------- Rechte Leiste ein- und ausklappen (breite Bildschirme) ----------
  const RECHTS_SPEICHER = "fahrtenschreiber-rechts-zu";
  function klappeRechts(zu) {
    if (html.classList.contains("rechts-zu") === zu) return;
    html.classList.toggle("rechts-zu", zu);
    $("rechtsAuf").hidden = !zu;
    $("rechtsZu").setAttribute("aria-expanded", String(!zu));
    try { localStorage.setItem(RECHTS_SPEICHER, zu ? "1" : ""); } catch { /* ohne Speicher */ }
  }
  // Legende auf schmalen Bildschirmen: die Auswahl links ist dort verdeckt, ein Knopf in der Karte zeigt dieselbe
  // Legende; sie folgt der Sicht, solange sie offen ist
  function richteLegendeEin() {
    const knopf = $("legendeAuf"), feld = $("kartenlegende"), quelle = $("legende");
    const zeige = auf => {
      feld.hidden = !auf;
      knopf.setAttribute("aria-expanded", String(auf));
      if (auf) $("kartenlegendeInhalt").innerHTML = quelle.innerHTML;
    };
    knopf.addEventListener("click", () => zeige(feld.hidden));
    new MutationObserver(() => { if (!feld.hidden) $("kartenlegendeInhalt").innerHTML = quelle.innerHTML; }).observe(quelle, { childList: true, subtree: true });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && !feld.hidden) zeige(false); });
  }
  function richteRechtsEin() {
    $("rechtsZu").addEventListener("click", () => klappeRechts(true));
    $("rechtsAuf").addEventListener("click", () => { klappeRechts(false); $("rechtsZu").focus(); });
    let zu = false;
    try { zu = localStorage.getItem(RECHTS_SPEICHER) === "1"; } catch { /* ohne Speicher */ }
    if (zu && !istSchmal()) klappeRechts(true);
  }

  // ---------- Fehler ----------
  function zeigeFehler(text) { $("fehler").textContent = text || ""; $("fehler").hidden = !text; }

  // ---------- Suche „Ort oder Linie“ (links und im Fenster „Auswahl ändern“) ----------
  // fest: die Liste steht immer da und zeigt ohne Eingabe leer(); sonst klappt sie unter dem Feld auf und zu
  function richteSucheEin(feld, liste, nimm, { fest = false, leer = () => "" } = {}) {
    let zeitgeber = 0, nr = 0, treffer = [], markiert = -1, steuerung = null;
    const zu = () => {
      markiert = -1; treffer = [];
      if (fest) { liste.innerHTML = leer(); return; }
      liste.hidden = true; feld.setAttribute("aria-expanded", "false");
    };
    const markiere = i => {
      markiert = i;
      liste.querySelectorAll("li[data-i]").forEach(li => li.setAttribute("aria-selected", String(+li.dataset.i === i)));
    };
    const waehle = t => { feld.value = ""; zu(); nimm(t); };
    feld.addEventListener("input", () => {
      clearTimeout(zeitgeber);
      const s = feld.value.trim();
      if (s.length < an.suche_min_zeichen) { nr++; zu(); return; } // nr++: eine noch laufende Suche zeigt nichts mehr an
      zeitgeber = setTimeout(async () => {
        const meine = ++nr;
        if (steuerung) steuerung.abort();
        steuerung = new AbortController();
        const frage = { von: a.von, bis: a.bis }, zug = new RegExp(an.suche_zug_muster);
        const ergebnisse = await Promise.allSettled(ORTE.map(d => d === "zugnummer" && !zug.test(s) ? Promise.resolve({ werte: [] })
          : FS.json("/editor/werte", { dimension: d, suche: s, frage }, { signal: steuerung.signal })));
        if (meine !== nr) return;
        treffer = [];
        let teile = [], fehler = "";
        ergebnisse.forEach((r, i) => {
          if (r.status !== "fulfilled") { if (r.reason && r.reason.name !== "AbortError") fehler = r.reason.message; return; }
          const werte = r.value.werte.filter(w => ORTE[i] !== "zugnummer" || zug.test(w.wert)).slice(0, an.suche_treffer);
          if (!werte.length) return;
          teile.push(`<li class="art" role="presentation">${ORT_NAMEN[ORTE[i]]}</li>`);
          for (const w of werte) {
            treffer.push({ dimension: ORTE[i], wert: w.wert });
            const unter = w.treffer ? "hält in " + w.treffer : w.zusatz || "";
            teile.push(`<li role="option" data-i="${treffer.length - 1}" aria-selected="false"><b>${esc(w.wert)}</b>${unter ? `<span>${esc(unter)}</span>` : ""}</li>`);
          }
        });
        liste.innerHTML = teile.join("") || `<li class="leer">${esc(fehler || `Nichts zu „${s}“ gefunden. Anders schreiben oder weniger Buchstaben eingeben.`)}</li>`;
        liste.hidden = false; feld.setAttribute("aria-expanded", "true"); markiere(-1);
      }, an.suche_verzug_ms);
    });
    feld.addEventListener("keydown", e => {
      if (e.key === "Escape") { if (feld.value) e.preventDefault(); feld.value = ""; nr++; zu(); return; } // im Fenster: erst leeren, beim zweiten Mal schließen
      if (liste.hidden || !treffer.length) return;
      if (e.key === "ArrowDown") { e.preventDefault(); markiere(Math.min(treffer.length - 1, markiert + 1)); }
      if (e.key === "ArrowUp") { e.preventDefault(); markiere(Math.max(0, markiert - 1)); }
      if (e.key === "Enter") { e.preventDefault(); waehle(treffer[Math.max(0, markiert)]); }
    });
    liste.addEventListener("click", e => { const li = e.target.closest("li[data-i]"); if (li) waehle(treffer[+li.dataset.i]); });
    if (!fest) document.addEventListener("click", e => { if (!liste.contains(e.target) && e.target !== feld) zu(); });
    return { leere() { clearTimeout(zeitgeber); nr++; feld.value = ""; zu(); } };
  }

  // ---------- Fenster „Auswahl ändern“: Klick auf Zeit oder Ort im Satz oben rechts ----------
  // Zeigt die Teile, die in der Sicht links stehen (data-sichten der Gruppen); eine Wahl gilt sofort.
  let wfSuche = null;
  const zeigtTeil = el => (el.closest(".gruppe").dataset.sichten || "").split(" ").includes(a.sicht);
  const hatOrt = () => a.filter.some(f => f.operator === "ist" && ORTE.includes(f.dimension));
  const mitZeitraum = () => a.experte && a.sicht !== "zahlen"; // die Zahlen gelten für einen Tag
  function zeichneWahlFenster() {
    const t = a.von === a.bis ? (a.von === heute() ? "heute" : a.von === gestern() ? "gestern" : "") : "";
    for (const b of $("wfTag").querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.tag === t));
    $("wfZeitTitel").textContent = mitZeitraum() ? "Zeitraum" : "Tag";
    $("wfBis").closest("label").hidden = !mitZeitraum();
    $("wfVon").closest("label").firstChild.textContent = mitZeitraum() ? "Von" : "Anderer Tag";
    $("wfZeitraum").style.gridTemplateColumns = mitZeitraum() ? "" : "1fr";
    $("wfSchnell").hidden = !mitZeitraum();
    $("wfVon").value = a.von; $("wfBis").value = a.bis;
  }
  function wfLeer() {
    const n = an.suche_min_zeichen;
    const ort = a.filter.filter(f => f.operator === "ist" && ORTE.includes(f.dimension)).flatMap(f => f.werte);
    return `<li class="leer">${n === 1 ? "Einen Buchstaben" : `${n} Buchstaben`} eingeben, dann erscheinen Bahnhöfe, Orte, Linien, Verbünde und Unternehmen.</li>` +
      (hatOrt() ? `<li class="ganz" role="option" data-ganz="1" aria-selected="false"><b>Ganz Deutschland</b><span>hebt „${esc(ort.join(", "))}“ auf</span></li>` : "") +
      LISTEN_DE().map(({ l, n }) => `<li class="ganz" role="option" data-liste="${n}" aria-selected="false"><b>Alle ${esc(l.mehrzahl)}</b><span>als Liste mit Pünktlichkeit, in ganz Deutschland</span></li>`).join("");
  }
  // Listen im Überblick, die ohne gewählten Ort erscheinen (editor.ansicht_listen mit „deutschland“); n ist ihre Nummer (id liste-n)
  const LISTEN_DE = () => (an.listen || []).map((l, n) => ({ l, n })).filter(x => x.l.bei.includes("deutschland"));
  function oeffneWahlFenster(teil) {
    const d = $("wahlFenster"), zeit = zeigtTeil($("tagwahl")), ort = zeigtTeil($("ort"));
    if (!zeit && !ort) return;
    $("wfZeit").hidden = !zeit; $("wfOrt").hidden = !ort;
    $("wfTitel").textContent = ort ? "Auswahl ändern" : mitZeitraum() ? "Zeitraum wählen" : "Tag wählen";
    zeichneWahlFenster();
    wfSuche.leere();
    if (!d.open) d.showModal();
    const ziel = teil === "ort" && ort || !zeit ? $("wfSuche") : $("wfTag").querySelector('[aria-pressed="true"]') || $("wfVon");
    ziel.focus();
  }
  // ein Datum nur übernehmen, wenn es vollständig im Bereich der Aufzeichnung liegt (beim Tippen kommen Zwischenstände wie 0202-10-01)
  const datumGueltig = el => el.value && (!el.min || el.value >= el.min) && (!el.max || el.value <= el.max);
  function richteWahlFensterEin() {
    const d = $("wahlFenster"), zu = () => d.close();
    wfSuche = richteSucheEin($("wfSuche"), $("wfListe"), t => { melde("suche", `${t.dimension}|${t.wert}`); setzeOrt(t.dimension, t.wert); zu(); }, { fest: true, leer: wfLeer });
    $("wfListe").addEventListener("click", e => {
      const li = e.target.closest("[data-ganz], [data-liste]");
      if (!li) return;
      setze({ filter: a.filter.filter(f => !ORTE.includes(f.dimension)) });
      zu();
      if (!li.dataset.liste) return;
      // zur Liste im Überblick: sie steht nach setze schon im Bild und füllt sich beim Laden
      wechsleSicht("ueberblick");
      const ziel = $("liste-" + li.dataset.liste);
      if (!ziel || ziel.hidden) return;
      if (istSchmal()) blatt("voll");
      ziel.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    });
    $("wfTag").addEventListener("click", e => {
      const b = e.target.closest("button[data-tag]");
      if (!b) return;
      const t = b.dataset.tag === "heute" ? heute() : gestern();
      setze({ von: t, bis: t }); zu();
    });
    $("wfVon").addEventListener("change", () => {
      if (!datumGueltig($("wfVon"))) return;
      const v = $("wfVon").value;
      setze(mitZeitraum() ? { von: v } : { von: v, bis: v });
      if (!mitZeitraum()) zu();
    });
    $("wfBis").addEventListener("change", () => { if (datumGueltig($("wfBis"))) setze({ bis: $("wfBis").value }); });
    $("wfSchnell").addEventListener("click", e => {
      const n = +e.target.dataset.tage;
      if (n) { setze({ von: tagPlus(heute(), -n), bis: tagPlus(heute(), -1) }); zu(); }
    });
    $("wfZu").addEventListener("click", zu);
    $("wfFertig").addEventListener("click", zu);
    d.addEventListener("click", e => { if (e.target === d) zu(); }); // Klick neben das Fenster
  }

  // ---------- Blatt auf schmalen Bildschirmen ----------
  const istSchmal = () => matchMedia("(max-width: 960px)").matches;
  const STUFEN = { klein: .34, halb: .6, voll: 1 };
  let blattStufe = "klein";
  // Einrasten ohne Höhen-Animation: neue Höhe sofort, die Verschiebung gleicht den Sprung aus und läuft auf null
  function blatt(stufe) {
    const e = $("ergebnis"), vorher = e.getBoundingClientRect().height;
    blattStufe = stufe;
    e.classList.remove("rastet");
    e.style.setProperty("--blatt", (STUFEN[stufe] * 100) + "%");
    if (!istSchmal() || matchMedia("(prefers-reduced-motion: reduce)").matches) { e.style.transform = ""; return; }
    e.style.transform = `translateY(${e.getBoundingClientRect().height - vorher}px)`;
    void e.offsetHeight;
    e.classList.add("rastet");
    e.style.transform = "";
  }
  function richteBlattEin() {
    const e = $("ergebnis");
    let start = null;
    const griffe = [$("griff"), e.querySelector(".ergebnis-kopf")];
    for (const g of griffe) g.addEventListener("pointerdown", ev => {
      if (!istSchmal() || ev.target.closest("button")) return;
      start = { y: ev.clientY, h: e.getBoundingClientRect().height, gesamt: e.parentElement.getBoundingClientRect().height, bewegt: false };
      g.setPointerCapture(ev.pointerId);
      e.classList.remove("rastet");
    });
    for (const g of griffe) g.addEventListener("pointermove", ev => {
      if (!start) return;
      const dy = start.y - ev.clientY;
      if (Math.abs(dy) > 4) start.bewegt = true;
      e.style.setProperty("--blatt", Math.max(80, Math.min(start.gesamt, start.h + dy)) + "px");
    });
    const loslassen = () => {
      if (!start) return;
      const anteil = e.getBoundingClientRect().height / start.gesamt;
      if (!start.bewegt) blatt(blattStufe === "klein" ? "halb" : "klein");
      else blatt(Object.entries(STUFEN).sort((x, y) => Math.abs(x[1] - anteil) - Math.abs(y[1] - anteil))[0][0]);
      start = null;
    };
    for (const g of griffe) { g.addEventListener("pointerup", loslassen); g.addEventListener("pointercancel", loslassen); }
    blatt("klein");
  }
  function oeffneAuswahl(fokus) {
    if (istSchmal()) html.classList.add("auswahl-offen");
    if (fokus) setTimeout(() => fokus.focus(), istSchmal() ? 320 : 0);
  }

  // ---------- Bedienung ----------
  function richteBedienungEin() {
    $("tagwahl").addEventListener("click", e => {
      const b = e.target.closest("button[data-tag]");
      if (!b) return;
      if (b.dataset.tag === "frei") { $("zeitraum").hidden = false; $("von").focus(); if ($("von").showPicker) try { $("von").showPicker(); } catch { /* ohne Auswahlfenster */ } return; }
      const t = b.dataset.tag === "heute" ? heute() : gestern();
      setze({ von: t, bis: t });
    });
    $("von").addEventListener("change", () => { if ($("von").value) setze(a.experte ? { von: $("von").value } : { von: $("von").value, bis: $("von").value }); });
    $("bis").addEventListener("change", () => { if ($("bis").value) setze({ bis: $("bis").value }); });
    $("schnell").addEventListener("click", e => {
      const n = +e.target.dataset.tage;
      if (n) setze({ von: tagPlus(heute(), -n), bis: tagPlus(heute(), -1) });
    });
    $("toleranz").addEventListener("change", () => setze({ toleranz: +$("toleranz").value }));
    $("chips").addEventListener("click", e => {
      const b = e.target.closest("button[data-d]");
      if (b) schalteFilter(b.dataset.d, b.dataset.w, b.dataset.o);
    });
    $("satz").addEventListener("click", e => {
      const b = e.target.closest("button[data-teil]");
      if (!b) return;
      oeffneWahlFenster(b.dataset.teil);
    });
    $("auswahlAuf").addEventListener("click", () => oeffneAuswahl());
    $("auswahlZu").addEventListener("click", () => html.classList.remove("auswahl-offen"));
    $("schalter").addEventListener("click", () => schalteModus(!a.experte));
    document.querySelector(".sichten").addEventListener("click", e => { const b = e.target.closest("[data-sicht]"); if (b) wechsleSicht(b.dataset.sicht); });
    $("detailZurueck").addEventListener("click", () => schliesseDetail());
    richteTeilenEin();
    document.addEventListener("keydown", e => {
      if (e.target.closest && e.target.closest("input, select, textarea, dialog")) return;
      if (e.key === "Escape") { if (html.classList.contains("auswahl-offen")) html.classList.remove("auswahl-offen"); else schliesseDetail(); return; }
      const reihe = (a.experte ? SICHTEN : NORMAL).filter(s => !UNTERSICHT[s]), i = reihe.findIndex((_, n) => String(n + 1) === e.key);
      if (i >= 0 && !e.ctrlKey && !e.metaKey && !e.altKey) wechsleSicht(reihe[i]);
    });
    // ein geteilter Link im schon offenen Tab
    window.addEventListener("hashchange", () => { leseAdresse(); setze({}); zeigeSicht(); });
  }

  // ---------- Start ----------
  async function start() {
    richteBlattEin();
    try {
      [konfig, vz] = await Promise.all([hole("/karte/konfig", undefined, { grund: "Die Anwendung wird vorbereitet …" }), hole("/erkunden/verzeichnis", undefined, { grund: "Die Anwendung wird vorbereitet …" })]);
    } catch (e) { zeigeFehler(e.message); $("aussage").textContent = ""; return; }
    an = vz.ansicht;
    setzeSuchDimensionen(an.suche_dimensionen);
    leseAdresse();
    const stunde = +konfig.jetzt.slice(11, 13);
    const vorgabe = stunde >= an.heute_ab_stunde ? heute() : gestern();
    if (!a.von) a.von = vorgabe;
    if (!a.bis) a.bis = a.von;
    if (!a.toleranz) a.toleranz = vz.toleranz_vorgabe_min;
    if (!vz.kennzahlen.some(k => k.schluessel === a.kennzahl)) a.kennzahl = "puenktlichkeit";
    $("toleranz").innerHTML = an.toleranzen.map(m => `<option value="${m}">${m} min</option>`).join("");
    $("schnell").innerHTML = $("wfSchnell").innerHTML = an.zeitraeume.map(n => `<button type="button" data-tage="${n}">${n} Tage</button>`).join("");
    const st = vz.datenstand;
    $("datenstand").textContent = st.von ? `Daten ab ${tagLang(st.von)} ${st.von.slice(0, 4)}` : (st.fehler || "");
    for (const id of ["von", "bis", "wfVon", "wfBis"]) { $(id).min = st.von || ""; $(id).max = heute(); }
    richteBedienungEin();
    richteRechtsEin();
    richteLegendeEin();
    richteGattungenEin();
    richteSucheEin($("ort"), $("ortListe"), t => { melde("suche", `${t.dimension}|${t.wert}`); setzeOrt(t.dimension, t.wert); if (istSchmal()) $("auswahlZu").click(); });
    richteWahlFensterEin();
    for (const m of Object.values(module)) if (m.start) m.start();
    setze({});
    zeigeSicht();
  }
  document.addEventListener("DOMContentLoaded", start);

  return {
    a, get konfig() { return konfig; }, get vz() { return vz; }, get ansicht() { return an; }, get stand() { return stand; },
    name, melde, ortDimensionen: ORTE, ortNamen: ORT_NAMEN, vorwort: d => VORWORT[d] || "in", hole, ladeName, setze, schalteFilter, setzeOrt, wechsleSicht, zeigeFehler, zeigeDetail, schliesseDetail, oeffneAuswahl, oeffneWahlFenster, blatt, istSchmal, klappeRechts,
    heute, gestern, tagPlus, tagLang, zeitraumText, dimName, ortText,
    modul(name, m) { module[name] = m; },
    ruheLage(f) { ruhe = f; }, // f() liefert { pitch, bearing } oder nichts
    beiAuswahl(f) { hoerer.push(f); }, beiSicht(f) { sichtHoerer.push(f); }, beiModus(f) { modusHoerer.push(f); }, beiLaden(f) { ladeHoerer.push(f); },
    merke(teil) { Object.assign(a.m, teil); schreibeAdresse(); },
  };
})();
