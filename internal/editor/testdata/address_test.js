// Regressionstest DOM-XSS über das Fragment (02.11.2026): ein Filter mit präpariertem operator gelangte über
// zeichneChips() ungeescaped in data-o="…" und führte per img/onerror Skript aus. Geprüft werden die Prüfung der
// Adresse (address.js) und das Escapen (FS.esc aus gemeinsam.js). Aufruf: node address_test.js <Ordner gestalt>
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");

const dir = process.argv[2];
const ctx = vm.createContext({});
for (const f of ["gemeinsam.js", "address.js"]) vm.runInContext(fs.readFileSync(path.join(dir, f), "utf8"), ctx, { filename: f });
const A = vm.runInContext("AddressInput", ctx);
const esc = vm.runInContext("FS.esc", ctx);
// Objekte aus dem Kontext haben eigene Prototypen; für deepEqual in normale Werte umwandeln
const plain = v => JSON.parse(JSON.stringify(v));

const payload = `"><img src=x onerror="document.title='XSS_PROOF'">`;
const fragment = JSON.parse(JSON.stringify({ s: "ueberblick", f: [
  { dimension: "bahnhof", operator: payload, werte: ["Hamburg Hbf"] },        // der gemeldete Fall
  { dimension: "bahnhof", operator: "ist", werte: ["Hamburg Hbf"] },          // gültig
  { dimension: "gattung", operator: "ist_nicht", werte: ["Bus"] },            // gültig
  { dimension: "stunde", operator: "ist", werte: [7, 8] },                   // gültig, Zahlen
  { dimension: `bahnhof" onmouseover="x`, operator: "ist", werte: ["A"] },   // Dimension mit HTML
  { dimension: "bahnhof", operator: "ist", werte: [{ toString: 1 }] },        // Wert als Objekt
  { dimension: "bahnhof", operator: "ist", werte: [] },                       // leer
  { dimension: "bahnhof", operator: "IST", werte: ["A"] },                    // falsche Schreibweise
  { dimension: "bahnhof", werte: ["A"] },                                     // ohne operator
  null, "text", ["bahnhof", "ist", ["A"]],
] }));

// 1. Ungültige Filter fallen weg, gültige bleiben unverändert
const filters = plain(A.filters(fragment.f));
assert.deepEqual(filters, [
  { dimension: "bahnhof", operator: "ist", werte: ["Hamburg Hbf"] },
  { dimension: "gattung", operator: "ist_nicht", werte: ["Bus"] },
  { dimension: "stunde", operator: "ist", werte: [7, 8] },
]);
assert.equal(JSON.stringify(filters).includes("<img"), false, "kein HTML aus dem Fragment übrig");
assert.deepEqual(plain(A.filters("kein Array")), []);
assert.deepEqual(plain(A.OPERATORS), ["ist", "ist_nicht"]);

// 2. Der Chip aus zeichneChips() mit den geprüften Filtern: kein zusätzliches Element, kein Handler
const chip = f => f.werte.map(w => `<button type="button" data-d="${esc(f.dimension)}" data-w="${esc(w)}" data-o="${esc(f.operator)}">x</button>`).join("");
for (const f of filters) assert.doesNotMatch(chip(f), /<img|onerror/);
// Auch ein ungeprüfter Wert bricht nicht aus dem Attribut aus (Escapen als zweite Schicht)
const roh = chip({ dimension: "bahnhof", operator: payload, werte: ["A"] });
assert.doesNotMatch(roh, /<img/);
assert.match(roh, /data-o="&quot;&gt;&lt;img src=x onerror=&quot;document\.title=&#39;XSS_PROOF&#39;&quot;&gt;"/);
assert.equal(esc(`'"<>&`), "&#39;&quot;&lt;&gt;&amp;");

// 3. Übrige Werte des Fragments
assert.equal(A.day("2026-10-27"), "2026-10-27");
for (const x of ["<img>", "2026-10-27<img>", 20261027, null, undefined]) assert.equal(A.day(x), "");
assert.equal(A.tolerance(3), 3);
assert.equal(A.tolerance(0, 5), 0);
for (const x of ["5<img>", "5", -1, 2.5, NaN, null]) assert.equal(A.tolerance(x, 5), 5);
assert.equal(A.key("puenktlichkeit", "x"), "puenktlichkeit");
for (const x of [`k"><img>`, "Kennzahl", "", 7]) assert.equal(A.key(x, "puenktlichkeit"), "puenktlichkeit");
assert.deepEqual(plain(A.keys(["tag", "<b>", "gattung", 3])), ["tag", "gattung"]);
assert.deepEqual(plain(A.memory([1, 2])), {});
assert.deepEqual(plain(A.memory("text")), {});
assert.deepEqual(plain(A.memory({ reise: { von: "A" } })), { reise: { von: "A" } });

console.log("ok");
