// Pruebas del libro del año (BOTY): marcador en notas, reglas de diciembre, copias y fusión.
// Uso: node scripts/test-boty.mjs
import assert from "node:assert/strict";
import { register } from "node:module";

register("./alias-loader.mjs", import.meta.url);

const B = await import("../src/lib/boty.ts");
const { fromBookRow } = await import("../src/lib/row-mappers.ts");
const { normalizeBook } = await import("../src/lib/book-utils.ts");
const { parseBookBackup, parseBookChanges } = await import("../src/lib/book-validation.ts");
const { buildLibraryBackup } = await import("../src/lib/backup.ts");

let n = 0;
function test(name, fn) { fn(); n += 1; console.log(`ok  ${name}`); }

const book = (o = {}) => normalizeBook({
  $id: "b1", googleBooksId: "g1", title: "Dune", authors: ["Frank Herbert"], status: "read",
  finishedYear: 2026, finishedMonth: 5, rating: 9, ...o,
});
const row = (o = {}) => ({
  id: "b1", google_books_id: "g1", title: "Dune", authors: [], cover_url: null, published_year: null, page_count: null,
  synopsis: "", status: "read", favorite: false, sort_order: null, collection_id: null, rating: 9, finished_year: 2026,
  finished_month: 5, added_at: "2026-01-01T00:00:00Z", progress: 100, notes: "", ...o,
});

test("marcador: separa y vuelve a unir sin perder la nota", () => {
  assert.deepEqual(B.splitBotyNotes("[[boty:2026]]\nmi nota"), { notes: "mi nota", year: 2026 });
  assert.deepEqual(B.splitBotyNotes("[[boty:2026]]\n"), { notes: "", year: 2026 });
  assert.deepEqual(B.splitBotyNotes("sin marca"), { notes: "sin marca", year: null });
  assert.deepEqual(B.splitBotyNotes(null), { notes: "", year: null });
  assert.deepEqual(B.splitBotyNotes("[[boty:1500]]\nx"), { notes: "[[boty:1500]]\nx", year: null });
  assert.equal(B.splitBotyNotes("a\n[[boty:2026]]").year, null, "solo cuenta al inicio");
  for (const notes of ["", "hola", "línea 1\nlínea 2"]) {
    const joined = B.joinBotyNotes(notes, 2026);
    assert.deepEqual(B.splitBotyNotes(joined), { notes, year: 2026 });
    assert.equal(B.joinBotyNotes(notes, null), notes);
  }
});

test("fila: la insignia sale de notes y las notas quedan limpias; sin notes no se toca nada", () => {
  const crowned = fromBookRow(row({ notes: "[[boty:2026]]\nbuenísimo" }));
  assert.equal(crowned.botyYear, 2026);
  assert.equal(crowned.notes, "buenísimo");
  const plain = fromBookRow(row({ notes: "hola" }));
  assert.equal(plain.botyYear, null);
  // Evento de Realtime sin la columna TOAST `notes`: no debe borrar la insignia local al mezclar.
  const { notes, ...partial } = row();
  const event = fromBookRow(partial);
  assert.equal("botyYear" in event, false);
  assert.equal("notes" in event && event.notes !== undefined, false);
});

test("validez: solo leído y terminado ese año", () => {
  assert.equal(B.validBotyYear(2026, "read", 2026), 2026);
  assert.equal(B.validBotyYear(2026, "reading", 2026), null);
  assert.equal(B.validBotyYear(2026, "to_read", null), null);
  assert.equal(B.validBotyYear(2026, "read", 2025), null);
  assert.equal(B.validBotyYear(null, "read", 2026), null);
});

test("pérdida automática: dejar de estar leído o cambiar de año quita la insignia", () => {
  const crowned = book({ botyYear: 2026 });
  assert.equal(crowned.botyYear, 2026);
  assert.equal(B.reconcileBoty(crowned), crowned, "sin cambios devuelve el mismo objeto");
  assert.equal(B.reconcileBoty({ ...crowned, status: "reading", finishedYear: null }).botyYear, null);
  assert.equal(B.reconcileBoty({ ...crowned, finishedYear: 2025 }).botyYear, null);
  // normalizeBook ya la descarta si la fila llega incoherente
  assert.equal(normalizeBook({ ...crowned, status: "to_read", finishedYear: null }).botyYear, null);
});

test("diciembre: ventana, candidatos y coronación", () => {
  assert.equal(B.isBotyWindowOpen("2026-12-01"), true);
  assert.equal(B.isBotyWindowOpen("2026-12-31"), true);
  assert.equal(B.isBotyWindowOpen("2026-11-30"), false);
  assert.equal(B.isBotyWindowOpen("2027-01-01"), false);

  const books = [
    book({ $id: "a", title: "A", finishedYear: 2026, finishedMonth: 3 }),
    book({ $id: "b", title: "B", finishedYear: 2026, finishedMonth: 11 }),
    book({ $id: "c", title: "C", finishedYear: 2025 }),
    book({ $id: "d", title: "D", status: "reading", finishedYear: null }),
  ];
  assert.deepEqual(B.botyCandidates(books, "2026-12-10").map((x) => x.$id), ["b", "a"]);
  assert.deepEqual(B.botyCandidates(books, "2026-11-10"), []);

  assert.deepEqual(B.canCrown(books[0], "2026-12-10"), { ok: true, year: 2026 });
  assert.deepEqual(B.canCrown(books[0], "2026-06-10"), { ok: false, reason: "closed" });
  assert.deepEqual(B.canCrown(books[2], "2026-12-10"), { ok: false, reason: "other-year" });
  assert.deepEqual(B.canCrown(books[3], "2026-12-10"), { ok: false, reason: "not-read" });
});

test("años anteriores bloqueados: no se puede retirar fuera de diciembre ni un año pasado", () => {
  assert.equal(B.canUncrown(2026, "2026-12-10"), true);
  assert.equal(B.canUncrown(2025, "2026-12-10"), false);
  assert.equal(B.canUncrown(2026, "2026-10-10"), false);
});

test("un único libro por año: coronar a uno se lo quita al otro", () => {
  const books = [book({ $id: "a", botyYear: 2026 }), book({ $id: "b", googleBooksId: "g2" }), book({ $id: "c", googleBooksId: "g3", finishedYear: 2025, botyYear: 2025 })];
  const next = B.applyBoty(books, "b", 2026);
  assert.deepEqual(next.map((x) => x.botyYear), [null, 2026, 2025], "el de 2025 no se toca");
  assert.equal(B.applyBoty(books, "a", 2026), books, "sin cambios devuelve la misma lista");
  assert.deepEqual(B.applyBoty(next, "b", null).map((x) => x.botyYear), [null, null, 2025]);
  assert.equal(B.botyOfYear(next, 2026)?.$id, "b");
  assert.deepEqual(B.botyYears(next), [2026, 2025]);
});

test("validación de cambios: botyYear acepta año o null y rechaza basura", () => {
  assert.equal(parseBookChanges({ botyYear: 2026 }).botyYear, 2026);
  assert.equal(parseBookChanges({ botyYear: null }).botyYear, null);
  assert.throws(() => parseBookChanges({ botyYear: "2026" }), /no válido/);
  assert.throws(() => parseBookChanges({ botyYear: 1800 }), /no válido/);
  assert.equal("botyYear" in parseBookChanges({ title: "x" }), false);
});

test("copia de seguridad: el JSON exporta la insignia y la importa", () => {
  const crowned = book({ botyYear: 2026 });
  const backup = buildLibraryBackup({ books: [crowned, book({ $id: "b2", googleBooksId: "g2" })], collections: [], anime: [], activity: [], marks: [] });
  const json = JSON.parse(JSON.stringify(backup));
  assert.equal(json.books[0].botyYear, 2026);
  const restored = parseBookBackup(json);
  assert.equal(restored.books.find((x) => x.$id === "b1").botyYear, 2026);
  assert.equal(restored.books.find((x) => x.$id === "b2").botyYear, null);
});

test("copia: una insignia incoherente se descarta y solo queda un libro por año", () => {
  const restored = parseBookBackup({ books: [
    { $id: "a", googleBooksId: "ga", title: "A", status: "read", finishedYear: 2026, botyYear: 2026 },
    { $id: "b", googleBooksId: "gb", title: "B", status: "read", finishedYear: 2026, botyYear: 2026 },
    { $id: "c", googleBooksId: "gc", title: "C", status: "reading", botyYear: 2026 },
    { $id: "d", googleBooksId: "gd", title: "D", status: "read", finishedYear: 2024, botyYear: 2025 },
    { $id: "e", googleBooksId: "ge", title: "E", status: "read", finishedYear: 2025, boty_year: 2025 },
  ] });
  const byId = Object.fromEntries(restored.books.map((x) => [x.$id, x.botyYear]));
  assert.deepEqual(byId, { a: 2026, b: null, c: null, d: null, e: 2025 });
});

test("restaurar: el libro del año de la copia sustituye al de ese año; sin insignia en la copia se conserva la actual", () => {
  const current = [
    book({ $id: "a", googleBooksId: "ga", botyYear: 2026 }),
    book({ $id: "x", googleBooksId: "gx", finishedYear: 2025, botyYear: 2025 }),
  ];
  const incoming = [book({ $id: "b", googleBooksId: "gb", botyYear: 2026 })];
  const merged = B.mergeRestoredBooks(current, incoming);
  assert.deepEqual(Object.fromEntries(merged.map((x) => [x.$id, x.botyYear])), { a: null, x: 2025, b: 2026 });

  // Copia antigua (sin el campo) sobre un libro que ya estaba coronado: conserva su insignia.
  const old = B.mergeRestoredBooks(current, [{ ...book({ $id: "a", googleBooksId: "ga" }), botyYear: null }]);
  assert.equal(old.find((x) => x.$id === "a").botyYear, 2026);
  // …pero no si el libro ya no cumple las reglas en la copia.
  const stale = B.mergeRestoredBooks(current, [{ ...book({ $id: "a", googleBooksId: "ga", finishedYear: 2024 }), botyYear: null }]);
  assert.equal(stale.find((x) => x.$id === "a").botyYear, null);
});

console.log(`\n${n} pruebas correctas`);
