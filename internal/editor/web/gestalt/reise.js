// Sicht „Reise“: „Ich will von A nach B: wann fahre ich am besten los?“. Die Auskunft rechnet je Abfahrtszeit und
// aufgezeichnetem Tag, wie die Reise nach Plan gelaufen wäre (/reise/zeiten, als NDJSON mit Schritten). Während
// sie rechnet, zeigt das Rechenprotokoll, was gerade geschieht: Tage, gebaute Verbindungen, gerechnete Abfahrten.
"use strict";
(() => {
  const { $, esc, zahl } = FS;
  let lauf = null, frage = null, antwort = null, gewaehlt = -1;

  const TAGE = { alle: "allen Tagen", werktag: "Werktagen", samstag: "Samstagen", sonntag: "Sonntagen" };
  const dauer = m => m == null ? "–" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`;
  const plus = m => m == null ? "" : m > 0 ? `+${dauer(m)}` : m < 0 ? `−${dauer(-m)}` : "pünktlich";
  const tagKurz = s => { const d = new Date(s + "T12:00:00Z"); return `${d.toLocaleDateString("de-DE", { weekday: "short", timeZone: "UTC" }).replace(".", "")} ${d.getUTCDate()}.${d.getUTCMonth() + 1}.`; };
  const tol = () => App.vz.toleranz_vorgabe_min;
  const stufe = v => v == null ? "" : v >= App.ansicht.gut_ab ? "gut" : v >= App.ansicht.mittel_ab ? "mittel" : "zaeh";
  const uhr = d => d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

  // ---------- Kennzahlen je Abfahrtszeit ----------
  function werte(a) {
    const mit = a.fahrten.filter(f => f.soll_min != null);
    if (!mit.length) return null;
    const ist = mit.filter(f => f.ist_min != null).map(f => f.ist_min).sort((x, y) => x - y);
    const soll = mit.map(f => f.soll_min).sort((x, y) => x - y);
    const mitte = l => l.length ? (l.length % 2 ? l[(l.length - 1) / 2] : Math.round((l[l.length / 2 - 1] + l[l.length / 2]) / 2)) : null;
    const gut = mit.filter(f => f.ist_min != null && f.ist_min - f.soll_min <= tol()).length;
    return {
      n: mit.length, gut, anteil: gut / mit.length * 100, median: mitte(ist), soll: mitte(soll), schlecht: ist.length ? ist[ist.length - 1] : null,
      nie: mit.length - ist.length, riss: mit.filter(f => f.gerissen && (f.ist_min == null || f.ist_min - f.soll_min > tol())).length,
    };
  }
  // die beste Abfahrt: die meisten pünktlichen Ankünfte, dann die kürzeste typische Dauer; daneben die Nachbarn,
  // die ebenso gut sind (für „zwischen 9:00 und 10:00“)
  function beste(liste) {
    const w = liste.filter(x => x.w && x.w.median != null);
    if (!w.length) return null;
    const b = w.reduce((x, y) => y.w.anteil > x.w.anteil || (y.w.anteil === x.w.anteil && y.w.median < x.w.median) ? y : x);
    const gleich = x => x && x.w && x.w.median != null && x.w.anteil >= b.w.anteil && x.w.median <= b.w.median + antwort.raster_min;
    let von = b.i, bis = b.i;
    while (gleich(liste[von - 1])) von--;
    while (gleich(liste[bis + 1])) bis++;
    return { b, von: liste[von], bis: liste[bis] };
  }
  function schwerste(liste) {
    const w = liste.filter(x => x.w);
    if (!w.length) return null;
    return w.reduce((x, y) => {
      const sx = x.w.anteil - x.w.nie * 100, sy = y.w.anteil - y.w.nie * 100;
      return sy < sx || (sy === sx && (y.w.median ?? 1e9) - y.w.soll > (x.w.median ?? 1e9) - x.w.soll) ? y : x;
    });
  }

  // ---------- Rechenprotokoll ----------
  function zeigeLauf(f) {
    const tage = new Map();
    const start = performance.now();
    let verbindungen = 0, zeilen = [], anteil = 0;
    $("reiseInhalt").innerHTML = `<section class="r-lauf" aria-busy="true">
      <div class="r-lauf-kopf"><p class="r-lauf-titel">Die Auskunft fährt <b>${esc(f.von)}</b> → <b>${esc(f.nach)}</b> an ${esc(TAGE[f.tage])} nach</p><span class="r-prozent" id="rProzent">0 %</span></div>
      <div class="r-spur gross" role="progressbar" aria-label="Fortschritt der Rechnung" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" id="rSpur"><b></b></div>
      <p class="r-zahlen"><span><b id="rVerb">0</b> Verbindungen gebaut</span><span><b id="rAbf">0</b> Abfahrten nachgefahren</span><span><b id="rTage">–</b> Tage fertig</span><span><b id="rZeit">0:00</b> Laufzeit</span></p>
      <ol class="r-tagliste" id="rTagliste"></ol>
      <div class="r-log" id="rLog" aria-live="polite"></div>
    </section>`;
    const uhrwerk = setInterval(() => {
      const s = Math.floor((performance.now() - start) / 1000);
      if ($("rZeit")) $("rZeit").textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    }, 250);
    const zeichneTage = () => {
      $("rTagliste").innerHTML = [...tage.entries()].map(([t, x]) => `<li class="${x.anteil >= 1 ? "fertig" : x.anteil > 0 ? "laeuft" : ""}"><span class="r-tag">${esc(tagKurz(t))}</span>` +
        `<span class="r-spur"><b style="width:${(x.anteil * 100).toFixed(1)}%"></b></span><span class="r-stand">${esc(x.text)}</span></li>`).join("");
      $("rTage").textContent = `${[...tage.values()].filter(x => x.anteil >= 1).length} von ${tage.size}`;
      $("rAbf").textContent = zahl([...tage.values()].reduce((s, x) => s + x.fertig, 0));
    };
    return {
      schritt(s) {
        if (s.tage) for (const t of s.tage) if (!tage.has(t)) tage.set(t, { anteil: 0, fertig: 0, text: "wartet" });
        if (s.verbindungen) verbindungen += s.verbindungen;
        anteil = Math.max(anteil, s.anteil || 0);
        if (s.tag) {
          const x = tage.get(s.tag) || { anteil: 0, fertig: 0, text: "" };
          x.anteil = Math.max(x.anteil, s.tag_anteil || 0); x.fertig = Math.max(x.fertig, s.fertig || 0); x.text = s.schritt;
          tage.set(s.tag, x);
        }
        zeilen.push(`<p><time>${uhr(new Date())}</time><span class="r-log-tag">${s.tag ? esc(tagKurz(s.tag)) : ""}</span><span>${esc(s.schritt)}</span></p>`);
        zeilen = zeilen.slice(-App.ansicht.reise_protokoll_zeilen);
        $("rLog").innerHTML = zeilen.join("");
        $("rVerb").textContent = zahl(verbindungen);
        $("rProzent").textContent = `${Math.floor(anteil * 100)} %`;
        $("rSpur").firstElementChild.style.width = `${(anteil * 100).toFixed(1)}%`;
        $("rSpur").setAttribute("aria-valuenow", String(Math.floor(anteil * 100)));
        zeichneTage();
      },
      ende() { clearInterval(uhrwerk); },
    };
  }

  // ---------- Rechnen ----------
  // Reisezeiten holen: die Auskunft rechnet unabhängig von der Verbindung und antwortet in kurzen Abschnitten
  // (Schritte als NDJSON, zuletzt {"weiter": n, "auftrag": id} oder das Ergebnis). Die Seite fragt mit ab und
  // auftrag weiter; nach einem Netzfehler bis zu App.ansicht.reise_versuche Mal, so läuft auch ein Proxy mit
  // Zeitlimit oder Puffer nicht ins Leere.
  async function reiseZeiten(param, schritt, signal) {
    let ab = 0, auftrag = "", fehlversuche = 0;
    const pause = () => new Promise(ok => setTimeout(ok, App.ansicht.reise_pause_ms));
    for (;;) {
      const q = new URLSearchParams({ ...param, fortschritt: "1", ...(auftrag ? { ab, auftrag } : {}) });
      let r;
      try { r = await fetch("/reise/zeiten?" + q, { signal }); }
      catch (e) {
        if (e.name === "AbortError") throw e;
        if (++fehlversuche > App.ansicht.reise_versuche) throw new Error("Der Server ist gerade nicht erreichbar. Die Rechnung läuft dort weiter; Verbindung prüfen und erneut „Beste Zeit finden“ wählen, dann kommt das Ergebnis aus dem Zwischenspeicher.");
        await pause();
        continue;
      }
      if (!r.ok) {
        let d = null;
        try { d = await r.json(); } catch { /* Fehlerseite des Proxys */ }
        if (!d && r.status >= 500 && ++fehlversuche <= App.ansicht.reise_versuche) { await pause(); continue; }
        throw new Error((d && d.fehler) || `Die Auskunft antwortet mit Status ${r.status}. Später erneut versuchen; die Rechnung läuft dort weiter.`);
      }
      let weiter = null, ergebnis = null, puffer = "";
      const leser = r.body.getReader(), dekoder = new TextDecoder();
      try {
        for (;;) {
          const { value, done } = await leser.read();
          if (done) break;
          puffer += dekoder.decode(value, { stream: true });
          let i;
          while ((i = puffer.indexOf("\n")) >= 0) {
            const zeile = puffer.slice(0, i).trim();
            puffer = puffer.slice(i + 1);
            if (!zeile) continue;
            const d = JSON.parse(zeile);
            if (d.fehler) throw new Error(d.fehler);
            if (d.ergebnis) ergebnis = d.ergebnis;
            else if (d.weiter != null) weiter = d;
            else { schritt(d); ab++; }
          }
        }
        fehlversuche = 0; // ein ganzer Abschnitt kam an
      } catch (e) {
        if (e.name === "AbortError" || !(e instanceof TypeError)) throw e;
        weiter = { weiter: ab, auftrag }; // Verbindung riss mitten im Abschnitt: dort weiterfragen
        if (++fehlversuche > App.ansicht.reise_versuche) throw new Error("Die Verbindung zum Server reißt immer wieder ab. Die Rechnung läuft dort weiter; später erneut „Beste Zeit finden“ wählen.");
        await pause();
      }
      if (ergebnis) return ergebnis;
      if (!weiter) throw new Error("Die Rechnung endete ohne Ergebnis. Erneut versuchen; fertige Tage kommen dann aus dem Zwischenspeicher.");
      ab = weiter.weiter; auftrag = weiter.auftrag;
    }
  }
  App.reiseZeiten = (param, schritt = () => {}, signal) => reiseZeiten(param, schritt, signal); // für „Meine Strecken“

  async function rechne(f) {
    if (lauf) lauf.abort();
    const steuerung = new AbortController();
    lauf = steuerung;
    frage = f; antwort = null; gewaehlt = -1;
    App.merke({ reise: f });
    App.zeigeFehler("");
    const anzeige = zeigeLauf(f);
    $("reiseLos").disabled = true;
    try {
      antwort = await reiseZeiten({ von: f.von, nach: f.nach, von_h: f.von_h, bis_h: f.bis_h, tage: f.tage }, d => anzeige.schritt(d), steuerung.signal);
      if (!antwort) throw new Error("Die Rechnung endete ohne Ergebnis, etwa weil die Verbindung abbrach. Erneut versuchen; fertige Tage kommen dann aus dem Zwischenspeicher.");
      zeige();
    } catch (e) {
      if (e.name === "AbortError") return;
      $("reiseInhalt").innerHTML = "";
      App.zeigeFehler(e.message);
    } finally {
      anzeige.ende();
      if (lauf === steuerung) { lauf = null; $("reiseLos").disabled = false; }
    }
  }

  // ---------- Ergebnis ----------
  function zeige() {
    const liste = antwort.abfahrten.map((a, i) => ({ a, i, w: werte(a) }));
    const b = beste(liste), s = schwerste(liste);
    const mitW = liste.filter(x => x.w && x.w.median != null);
    if (!b) {
      $("reiseInhalt").innerHTML = `<section class="z-abschnitt r-ergebnis"><div class="z-text"><h2>Keine Verbindung</h2><p class="z-satz">Im gewählten Zeitfenster fand die Auskunft an keinem Tag eine Verbindung von ${esc(antwort.von.name)} nach ${esc(antwort.nach.name)}. Ein anderes Zeitfenster oder andere Orte wählen.</p></div></section>`;
      return;
    }
    const n = antwort.tage.length;
    const fenster = b.von.i === b.bis.i ? `um <em>${b.b.a.ab}</em>` : `zwischen <em>${b.von.a.ab}</em> und <em>${b.bis.a.ab}</em>`;
    const anteilText = w => w.gut === w.n ? (w.n === 1 ? "am einzigen Tag" : `an allen ${w.n} Tagen`) : `an ${w.gut} von ${w.n} Tagen`;
    let satz = `Am verlässlichsten fährst du ${fenster} los: ${anteilText(b.b.w)} höchstens ${tol()} Minuten später als geplant, im Mittel nach <em>${dauer(b.b.w.median)}</em> am Ziel.`;
    if (s && s !== b.b) {
      const mehr = s.w.median != null ? s.w.median - s.w.soll : null;
      satz += ` Am zähesten war es um <em>${s.a.ab}</em>: ${s.w.nie ? `an ${s.w.nie === 1 ? "einem Tag" : `${s.w.nie} Tagen`} kein Ankommen im Zeitfenster der Rechnung, ` : ""}${mehr != null && mehr > 0 ? `im Mittel ${dauer(mehr)} später als geplant` : `${s.w.gut} von ${s.w.n} Tagen pünktlich`}.`;
    }
    const minSoll = Math.min(...mitW.map(x => x.w.soll)), maxWert = Math.max(...mitW.map(x => Math.max(x.w.schlecht ?? x.w.median, x.w.median)));
    const unten = Math.max(0, Math.floor((minSoll - 0.15 * (maxWert - minSoll + 30)) / 30) * 30), oben = maxWert;
    const h = m => Math.max(0, (m - unten) / Math.max(1, oben - unten) * 100);
    const spalten = liste.map(x => {
      const w = x.w, istBest = x.i >= b.von.i && x.i <= b.bis.i, voll = x.a.ab.endsWith(":00");
      if (!w || w.median == null) return `<li class="leer${voll ? " voll" : ""}"><button type="button" data-i="${x.i}" aria-label="${x.a.ab}: keine Verbindung"><span class="r-saeule"></span><span class="r-uhr">${voll ? x.a.ab.slice(0, 2) : ""}</span></button></li>`;
      return `<li class="${istBest ? "beste" : ""}${voll ? " voll" : ""}"><button type="button" data-i="${x.i}" aria-pressed="${x.i === gewaehlt}" aria-label="${x.a.ab}: im Mittel ${dauer(w.median)}, laut Plan ${dauer(w.soll)}, ${w.gut} von ${w.n} Tagen pünktlich">` +
        `<span class="r-saeule"><i class="r-soll" style="height:${h(w.soll)}%"></i><i class="r-ist" data-s="${stufe(w.anteil)}" style="height:${h(w.median)}%"></i>${w.schlecht != null && w.schlecht > w.median ? `<i class="r-max" style="bottom:${h(w.schlecht)}%"></i>` : ""}</span>` +
        `<span class="r-uhr">${voll ? x.a.ab.slice(0, 2) : ""}</span></button></li>`;
    }).join("");
    const achse = [unten, (unten + oben) / 2, oben].map(m => `<span style="bottom:${h(m)}%">${dauer(Math.round(m / 5) * 5)}</span>`).join("");
    $("reiseInhalt").innerHTML = `<section class="z-abschnitt r-ergebnis">
      <div class="z-text">
        <h2>${esc(antwort.von.name)} → ${esc(antwort.nach.name)}</h2>
        <p class="z-satz">${satz}</p>
        <p class="z-leise">Grundlage: ${n} ${n === 1 ? "Tag" : "Tage"} (${antwort.tage.map(tagKurz).join(", ")}), Abfahrt alle ${antwort.raster_min} Minuten. Je Abfahrt fährt die Auskunft den Plan in Wirklichkeit nach; reißt ein Anschluss, geht es mit der nächstbesten Verbindung weiter.</p>
        ${antwort.hinweise.map(x => `<p class="z-leise r-hinweis">${esc(x)}</p>`).join("")}
      </div>
      <div class="z-bild">
        <div class="r-band"><div class="r-achse" aria-hidden="true">${achse}</div><ol class="r-spalten" style="--spalten:${liste.length}">${spalten}</ol></div>
        <ul class="r-legende">
          <li><i class="r-soll"></i>Dauer laut Plan</li>
          <li><i class="r-ist" data-s="gut"></i><i class="r-ist" data-s="mittel"></i><i class="r-ist" data-s="zaeh"></i>typische Dauer, Farbe nach Anteil pünktlicher Tage</li>
          <li><i class="r-max"></i>längste</li>
          <li><i class="r-rahmen"></i>beste Zeit</li>
        </ul>
        <p class="z-leise">Eine Säule wählen: die Tage dieser Abfahrt im Einzelnen.</p>
      </div>
      <div class="z-text" id="reiseDetailText"></div>
      <div class="z-bild" id="reiseDetail"></div>
    </section>`;
    waehle(b.b.i);
  }

  function waehle(i) {
    gewaehlt = i;
    const a = antwort.abfahrten[i], w = werte(a);
    for (const k of document.querySelectorAll(".r-spalten button")) k.setAttribute("aria-pressed", String(+k.dataset.i === i));
    $("reiseDetailText").innerHTML = `<h3>Abfahrt ${a.ab} Uhr</h3><p class="z-satz z-klein">${w ? `Laut Plan ${dauer(w.soll)}; in Wirklichkeit im Mittel <em>${dauer(w.median)}</em>, ${w.gut} von ${w.n} Tagen höchstens ${tol()} Minuten später${w.riss ? `, ${w.riss === 1 ? "einmal" : `${w.riss}-mal`} riss ein Anschluss` : ""}${w.nie ? `, ${w.nie === 1 ? "einmal" : `${w.nie}-mal`} kein Ankommen` : ""}.` : "Zu dieser Zeit gab es keine Verbindung."}</p>`;
    $("reiseDetail").innerHTML = `<table class="z-tabelle r-tage-tabelle"><thead><tr><th scope="col">Tag</th><th scope="col">Plan</th><th scope="col">Wirklich</th><th scope="col" class="z-mittel">was geschah</th></tr></thead><tbody>` +
      a.fahrten.map(f => {
        const mehr = f.ist_min != null && f.soll_min != null ? f.ist_min - f.soll_min : null;
        const s = f.soll_min == null ? "" : f.ist_min == null ? "zaeh" : mehr <= tol() ? "gut" : mehr <= 3 * tol() ? "mittel" : "zaeh";
        return `<tr><th scope="row">${f.soll_min == null ? esc(tagKurz(f.tag)) : `<button type="button" class="r-nachfahren" data-tag="${esc(f.tag)}" data-ab="${esc(a.ab)}" title="Diese Fahrt im Einzelnen nachfahren">${esc(tagKurz(f.tag))}</button>`}</th>` +
          `<td>${f.soll_min == null ? "keine Verbindung" : `${esc(f.zug_ab)} ${esc(f.linie)} · ${dauer(f.soll_min)}${f.umstiege ? ` · ${f.umstiege} Umst.` : ""}`}</td>` +
          `<td data-s="${s}">${f.soll_min == null ? "–" : f.ist_min == null ? "nicht angekommen" : `${dauer(f.ist_min)} <small>${plus(mehr)}</small>`}</td>` +
          `<td class="z-mittel r-grund">${f.gerissen ? esc(f.grund || "Ein Anschluss riss.") : f.soll_min == null ? "" : "nach Plan"}</td></tr>`;
      }).join("") + "</tbody></table>";
  }

  // ---------- Eine Fahrt im Einzelnen (V2): Plan, so kam es, bestmöglich im Rückblick ----------
  const hhmm = iso => iso ? iso.slice(11, 16) : "–";
  const ART_STUFE = { verpasst: "zaeh", zug_kam_nicht: "zaeh", ausfall_gemeldet: "zaeh", anschluss_unerreichbar: "zaeh", halt_ausgelassen: "mittel", nicht_erreicht: "zaeh", neu_geplant: "mittel", angekommen: "gut" };
  function abschnitt(a) {
    if (a.art !== "fahrt") return `<li class="r-fuss"><span class="r-ab">${hhmm(a.ab)}</span><span class="r-linie">zu Fuß</span><span class="r-weg">${a.dauer_min} min${a.nach ? ` zu ${esc(a.nach.name)}` : " zum Ziel"}</span><span class="r-an"></span></li>`;
    const ab = a.soll_ab && hhmm(a.soll_ab) !== hhmm(a.ab) ? `${hhmm(a.ab)}<s>${hhmm(a.soll_ab)}</s>` : hhmm(a.ab);
    const an = a.soll_an && hhmm(a.soll_an) !== hhmm(a.an) ? `${hhmm(a.an)}<s>${hhmm(a.soll_an)}</s>` : hhmm(a.an);
    return `<li><span class="r-ab">${ab}</span><span class="r-linie">${esc(a.linie)}${nummer(a) ? `<small>${esc(a.nummer)}</small>` : ""}</span><span class="r-weg">${esc(a.von ? a.von.name : "Start")} → ${esc(a.nach ? a.nach.name : "Ziel")}</span><span class="r-an">${an}</span></li>`;
  }
  // Zugnummer, wenn sie mehr sagt als die Linie (beim ICE 28 die 507, bei Bus 4 nichts)
  const nummer = a => a.nummer && !String(a.linie || "").replace(/\s/g, "").endsWith(a.nummer);

  // ---------- Fahrtverlauf: jede Fahrt einer Fassung mit allen Halten ----------
  const minDiff = (ist, soll) => ist && soll ? Math.round((Date.parse(ist) - Date.parse(soll)) / 60000) : 0;
  function zeitZelle(soll, ist, h) {
    if (!soll && !ist) return "<td></td>";
    if (!ist || h.ausgelassen) return `<td><span class="r-plan">${hhmm(soll)}</span></td>`;
    const d = minDiff(ist, soll), spaet = d > App.a.toleranz;
    return `<td${h.geschaetzt ? ' title="Ohne eigene Meldung an diesem Halt: Verspätung vom vorigen Halt übernommen"' : ""}>` +
      `<b class="r-ist${h.geschaetzt ? " geschaetzt" : ""}">${hhmm(ist)}</b>` +
      (d ? ` <span class="r-plus" data-s="${spaet ? "zaeh" : ""}">${d > 0 ? "+" : "−"}${Math.abs(d)}</span>` : "") +
      (hhmm(ist) !== hhmm(soll) ? `<s>${hhmm(soll)}</s>` : "") + "</td>";
  }
  function fahrtKarte(a) {
    if (a.art !== "fahrt") {
      const umstieg = a.von && a.nach && a.von.name === a.nach.name;
      return `<li class="r-gang">${umstieg ? `Umstieg in ${esc(a.von.name)}` : `${a.dauer_min} min zu Fuß${a.nach ? ` zu ${esc(a.nach.name)}` : " zum Ziel"}`}</li>`;
    }
    const kopf = `<b>${esc(a.linie)}</b>` + [nummer(a) ? `${a.verkehrsmittel === "Zug" ? "Zug" : "Fahrt"} ${esc(a.nummer)}` : "",
      a.richtung ? `Richtung ${esc(a.richtung)}` : "", a.betreiber ? esc(a.betreiber) : ""].filter(Boolean).map(x => `<span>${x}</span>`).join("");
    const zusatz = [a.ausgefallen ? `<span class="r-marke" data-s="zaeh">fiel aus</span>` : "", a.echtzeit ? "" : `<span class="r-marke">ohne Echtzeit</span>`,
      a.betriebstag && a.halte && a.halte[0] && a.halte[0].soll_ab && a.halte[0].soll_ab.slice(0, 10) !== a.betriebstag ? `<span class="r-marke">Betriebstag ${esc(tagKurz(a.betriebstag))}</span>` : ""].join("");
    // Gleis-Spalte nur, wenn IRIS für die Fahrt Gleise kennt
    const withPlatform = (a.halte || []).some(h => h.gleis);
    const platformCell = h => !withPlatform ? "" : !h.gleis ? "<td class=\"r-gleis\"></td>" : h.gleis_ist
      ? `<td class="r-gleis" title="Gleiswechsel: geplant war Gleis ${esc(h.gleis)}"><b class="r-wechsel">${esc(h.gleis_ist)}</b><s>${esc(h.gleis)}</s></td>`
      : `<td class="r-gleis">${esc(h.gleis)}</td>`;
    const zeilen = (a.halte || []).map((h, i, alle) =>
      `<tr class="${h.ausgelassen ? "entfiel" : ""}${i === 0 || i === alle.length - 1 ? " ende" : ""}"><th scope="row">${esc(h.name)}${h.ausgelassen ? ' <span class="r-marke" data-s="zaeh">entfiel</span>' : ""}</th>${zeitZelle(h.soll_an, h.ist_an, h)}${zeitZelle(h.soll_ab, h.ist_ab, h)}${platformCell(h)}</tr>`).join("");
    const meldungen = (a.meldungen || []).map(m => `<p class="r-meldung" data-s="${m.art === "stoerung" ? "zaeh" : ""}">${esc(m.kopf)}</p>`).join("");
    return `<li class="r-fahrt"><p class="r-fahrt-kopf">${kopf}${zusatz}</p>${meldungen}
      <table class="r-halte"><thead><tr><th scope="col">Halt</th><th scope="col">Ankunft</th><th scope="col">Abfahrt</th>${withPlatform ? '<th scope="col" class="r-gleis">Gleis</th>' : ""}</tr></thead><tbody>${zeilen}</tbody></table></li>`;
  }
  function verlauf(f) {
    const teile = (f.abschnitte || []).map(fahrtKarte).join("");
    return teile ? `<ol class="r-fahrten">${teile}</ol>` : `<p class="z-leise">Für diese Fassung gab es keine Verbindung.</p>`;
  }

  function fassung(titel, f) {
    const kopf = f.erreicht ? `an <b>${hhmm(f.ankunft)}</b> · ${dauer(f.dauer_min)}${f.gegen_soll_min != null ? ` · ${plus(f.gegen_soll_min)}` : ""}` : "nicht angekommen";
    return `<div class="r-fassung"><h4>${titel}</h4><p class="r-fazit">${kopf}</p><ol class="r-abschnitte">${(f.abschnitte || []).map(abschnitt).join("") || "<li class=\"r-fuss\"><span class=\"r-weg\">keine Verbindung</span></li>"}</ol></div>`;
  }
  App.reiseNachfahren = (von, nach, ab) => einzeln(von, nach, ab); // für „Meine Strecken“
  async function einzeln(von, nach, ab) {
    const ziel = $("reiseEinzeln");
    ziel.hidden = false;
    ziel.innerHTML = `<p class="z-leise r-leer">Die Fahrt ab ${esc(ab.slice(11))} am ${esc(tagKurz(ab.slice(0, 10)))} wird nachgefahren. Beim ersten Mal an einem Tag lädt die Auskunft dessen Echtzeit.</p>`;
    ziel.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    try {
      const r = await App.hole("/reise/einzeln?" + new URLSearchParams({ von, nach, ab }), undefined, { grund: "Die Fahrt wird nachgefahren …" });
      const s = r.soll, w = r.realistisch, b = r.rueckblickend;
      let satz = s.erreicht ? `Laut Plan um <em>${hhmm(s.ankunft)}</em> am Ziel.` : "Laut Plan gab es keine Verbindung.";
      satz += w.erreicht ? ` So kam es: <em>${hhmm(w.ankunft)}</em>${w.gegen_soll_min ? ` (${plus(w.gegen_soll_min)})` : ""}` : " So kam es: nicht angekommen";
      if (w.verpasste_anschluesse) satz += `, ${w.verpasste_anschluesse === 1 ? "ein Anschluss verpasst" : `${w.verpasste_anschluesse} Anschlüsse verpasst`}`;
      if (w.neuplanungen) satz += `, ${w.neuplanungen === 1 ? "einmal" : `${w.neuplanungen}-mal`} neu geplant`;
      satz += ".";
      if (b.erreicht && w.erreicht && b.ankunft < w.ankunft) satz += ` Mit allem Wissen im Rückblick wäre <em>${hhmm(b.ankunft)}</em> möglich gewesen.`;
      const fassungen = { soll: s, realistisch: w, rueckblickend: b };
      ziel.innerHTML = `<section class="z-abschnitt r-einzel">
        <div class="z-text">
          <h2>Abfahrt ${esc(ab.slice(11))} am ${esc(tagKurz(r.betriebstag))}</h2>
          <p class="z-satz">${satz}</p>
          ${(r.hinweise || []).map(x => `<p class="z-leise r-hinweis">${esc(x)}</p>`).join("")}
        </div>
        <div class="z-bild">
          <div class="r-fassungen">${fassung("Plan", s)}${fassung("So kam es", w)}${fassung("Bestmöglich im Rückblick", b)}</div>
          <div class="r-detail">
            <div class="r-detail-kopf"><h3 class="r-verlauf-titel" id="reiseDetailTitel">Alle Halte, Zug- und Liniennummern</h3>
              <div class="segment eng" role="group" aria-labelledby="reiseDetailTitel">
                <button type="button" data-f="soll" aria-pressed="false">Plan</button><button type="button" data-f="realistisch" aria-pressed="true">So kam es</button><button type="button" data-f="rueckblickend" aria-pressed="false">Bestmöglich im Rückblick</button>
              </div></div>
            <p class="z-leise r-detail-hinweis">Fett die tatsächliche Zeit, durchgestrichen der Plan. Kursiv: an diesem Halt gab es keine eigene Meldung, die Verspätung des vorigen Halts gilt weiter. Ein rotes Gleis ist ein Gleiswechsel.</p>
            <div class="r-detail-inhalt">${verlauf(w)}</div>
          </div>
          ${w.ereignisse && w.ereignisse.length ? `<h3 class="r-verlauf-titel">Was unterwegs geschah</h3><ol class="r-verlauf">${w.ereignisse.map(x => `<li data-s="${ART_STUFE[x.art] || ""}"><time>${hhmm(x.zeit)}</time><span>${esc(x.text)}</span></li>`).join("")}</ol>` : ""}
        </div>
      </section>`;
      const wahl = ziel.querySelector(".r-detail .segment");
      wahl.addEventListener("click", e => {
        const k = e.target.closest("button[data-f]");
        if (!k) return;
        for (const x of wahl.querySelectorAll("button")) x.setAttribute("aria-pressed", String(x === k));
        ziel.querySelector(".r-detail-inhalt").innerHTML = verlauf(fassungen[k.dataset.f]);
      });
    } catch (e) {
      ziel.innerHTML = `<p class="fehler">${esc(e.message)}</p>`;
    }
  }

  // ---------- Frage ----------
  function leseFrage() {
    return { von: $("reiseVon").value.trim(), nach: $("reiseNach").value.trim(), von_h: +$("reiseVonH").value, bis_h: +$("reiseBisH").value,
      tage: $("reiseTage").querySelector("[aria-pressed='true']").dataset.tage };
  }
  function setzeFrage(f) {
    $("reiseVon").value = f.von || ""; $("reiseNach").value = f.nach || "";
    $("reiseVonH").value = String(f.von_h ?? App.konfig.reise_von_stunde); $("reiseBisH").value = String(f.bis_h ?? App.konfig.reise_bis_stunde);
    for (const b of $("reiseTage").querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.tage === (f.tage || "alle")));
  }

  function start() {
    $("reiseVonH").innerHTML = Array.from({ length: 24 }, (_, h) => `<option value="${h}">${h}</option>`).join("");
    $("reiseBisH").innerHTML = Array.from({ length: 24 }, (_, h) => `<option value="${h + 1}">${h + 1}</option>`).join("");
    const heute = () => App.a.von;
    FS.suche($("reiseVon"), $("reiseVonListe"), heute, () => {}, "bahnhof");
    FS.suche($("reiseNach"), $("reiseNachListe"), heute, () => {}, "bahnhof");
    $("reiseTage").addEventListener("click", e => {
      const b = e.target.closest("button[data-tage]");
      if (b) for (const x of $("reiseTage").querySelectorAll("button")) x.setAttribute("aria-pressed", String(x === b));
    });
    $("reiseTausch").addEventListener("click", () => { const v = $("reiseVon").value; $("reiseVon").value = $("reiseNach").value; $("reiseNach").value = v; });
    $("reiseFrage").addEventListener("submit", e => {
      e.preventDefault();
      const f = leseFrage();
      if (!f.von || !f.nach) { App.zeigeFehler("Start und Ziel eintragen, etwa „Lübeck Hbf“ und „München Hbf“."); return; }
      if (f.von_h >= f.bis_h) { App.zeigeFehler("Das Zeitfenster muss vor seinem Ende beginnen. Die erste Stunde kleiner als die zweite wählen."); return; }
      rechne(f);
    });
    $("reiseInhalt").addEventListener("click", e => {
      const b = e.target.closest(".r-spalten button[data-i]");
      if (b && antwort) waehle(+b.dataset.i);
      const n = e.target.closest(".r-nachfahren");
      if (n && frage) einzeln(frage.von, frage.nach, `${n.dataset.tag} ${n.dataset.ab}`);
    });
    $("reiseEinzelLos").addEventListener("click", () => {
      const f = leseFrage(), tag = $("reiseEinzelTag").value, uhrzeit = $("reiseEinzelUhr").value;
      if (!f.von || !f.nach) { App.zeigeFehler("Start und Ziel eintragen, etwa „Lübeck Hbf“ und „München Hbf“."); return; }
      if (!tag || !uhrzeit) { App.zeigeFehler("Tag und Uhrzeit der Abfahrt wählen."); return; }
      einzeln(f.von, f.nach, `${tag} ${uhrzeit}`);
    });
    App.beiSicht(s => { if (s !== "reise" && lauf) { lauf.abort(); lauf = null; $("reiseLos").disabled = false; } });
  }

  // Beim Öffnen: die Frage aus der Adresse, sonst die Vorgabe; eine gemerkte Frage wird gleich gerechnet
  function lade() {
    const f = App.a.m.reise;
    setzeFrage(f || {});
    if (f && f.von && f.nach && !lauf && (!antwort || JSON.stringify(f) !== JSON.stringify(frage))) rechne(f);
    else if (!f && !antwort) $("reiseInhalt").innerHTML = `<p class="z-leise r-leer">Start und Ziel eintragen. Die Auskunft fährt die Strecke an jedem aufgezeichneten Tag zu jeder Abfahrtszeit nach und zeigt, wann es am verlässlichsten klappt.</p>`;
  }
  App.modul("reise", { start, lade });
})();
