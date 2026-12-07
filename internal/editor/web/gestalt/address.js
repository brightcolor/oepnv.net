// Prüfung der Adresse: Was ein Link im Fragment (#…) mitbringt, ist fremde Eingabe. Die Seite übernimmt nur Werte in
// der erwarteten Form; ungültige Filter fallen weg, ungültige Einzelwerte werden durch die Vorgabe ersetzt. So kann
// kein Wert aus einem Link als HTML oder Skript in die Seite gelangen, auch wenn eine Ausgabe das Escapen vergisst.
// Läuft im Browser (global AddressInput) und in node (Test: address_test.mjs).
"use strict";
(function (root) {
  // Vergleiche der Filter; die Schnittstelle /api/abfrage kennt genau diese beiden
  const OPERATORS = Object.freeze(["ist", "ist_nicht"]);
  // Schlüssel von Dimensionen, Kennzahlen und Sichten: Kleinbuchstaben, Ziffern, Unterstrich
  const KEY = /^[a-z][a-z0-9_]*$/;
  const DAY = /^\d{4}-\d{2}-\d{2}$/;

  const isPlainObject = v => v !== null && typeof v === "object" && !Array.isArray(v);
  // Ein Filterwert ist ein Text oder eine endliche Zahl (etwa eine Stunde); Objekte und Listen sind keine Werte
  const isValue = v => typeof v === "string" || (typeof v === "number" && Number.isFinite(v));

  // filter liefert einen gültigen Filter als neues Objekt, sonst null
  function filter(f) {
    if (!isPlainObject(f)) return null;
    if (typeof f.dimension !== "string" || !KEY.test(f.dimension)) return null;
    if (!OPERATORS.includes(f.operator)) return null;
    if (!Array.isArray(f.werte) || f.werte.length === 0 || !f.werte.every(isValue)) return null;
    return { dimension: f.dimension, operator: f.operator, werte: [...f.werte] };
  }
  // filters behält nur gültige Filter einer Liste
  const filters = list => Array.isArray(list) ? list.map(filter).filter(Boolean) : [];
  // day: Datum JJJJ-MM-TT, sonst leer (die Seite nimmt dann den Vorgabetag)
  const day = v => typeof v === "string" && DAY.test(v) ? v : "";
  // tolerance: ganze Minuten ab 0, sonst fallback; welche Werte die Auswahl anbietet, prüft die Seite selbst
  const tolerance = (v, fallback = 0) => Number.isInteger(v) && v >= 0 ? v : fallback;
  // key: ein Schlüssel wie „puenktlichkeit“, sonst fallback
  const key = (v, fallback) => typeof v === "string" && KEY.test(v) ? v : fallback;
  // keys: nur gültige Schlüssel einer Liste
  const keys = list => Array.isArray(list) ? list.filter(x => typeof x === "string" && KEY.test(x)) : [];
  // memory: Merkzettel der Sichten (a.m) nur als einfaches Objekt; die Sichten prüfen ihre Felder beim Lesen
  const memory = v => isPlainObject(v) ? v : {};

  root.AddressInput = Object.freeze({ OPERATORS, filter, filters, day, tolerance, key, keys, memory });
})(typeof window !== "undefined" ? window : globalThis);
