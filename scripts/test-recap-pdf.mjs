// Pruebas de los datos y el generador del PDF del recap. Uso: node scripts/test-recap-pdf.mjs
import assert from "node:assert/strict";
import { register } from "node:module";

register("./alias-loader.mjs", import.meta.url);
const P = await import("../src/lib/recap-pdf.ts");
const R = await import("../src/lib/recap-pdf-render.ts");

let n = 0;
function test(name, fn) { fn(); n += 1; console.log(`ok  ${name}`); }

let seq = 0;
const book = (o = {}) => ({
  $id: `b${++seq}`, googleBooksId: "", title: `Libro ${seq}`, authors: ["Autora"],
  coverUrl: null, publishedYear: null, pageCount: 300, synopsis: "", status: "read",
  favorite: false, order: null, collectionId: null, rating: 8, finishedYear: 2026,
  finishedMonth: 5, addedAt: "2024-01-01T00:00:00Z", progress: 100, botyYear: null, ...o,
});
const entry = (bookId, day, events = ["progress"], from = 0, to = 10) => ({
  $id: `${bookId}-${day}`, bookId, day, events, progressFrom: from, progressTo: to,
});

const boty = book({
  title: "La historia interminable: una novela sobre libros, dragones y el poder de la imaginación",
  authors: ["Michael Ende"], pageCount: 480, rating: 10, favorite: true,
  finishedYear: 2026, finishedMonth: 10, botyYear: 2026,
});
const second = book({
  title: "Cien años de soledad", authors: ["Gabriel García Márquez"], pageCount: 417,
  rating: 10, favorite: true, finishedYear: 2026, finishedMonth: 8,
});
const favorite = book({
  title: "Dune", authors: ["Frank Herbert"], pageCount: 704, rating: 9, favorite: true,
  finishedYear: 2026, finishedMonth: 6,
});
const sameAuthor1 = book({ title: "Un mago de Terramar", authors: ["Ursula K. Le Guin"], pageCount: 280, rating: 9, finishedYear: 2026, finishedMonth: 2 });
const sameAuthor2 = book({ title: "La mano izquierda de la oscuridad", authors: ["Ursula K. Le Guin"], pageCount: 320, rating: 8, finishedYear: 2026, finishedMonth: 4 });
const noPages = book({ title: "Sin páginas", authors: ["Autor Sin Datos"], pageCount: null, rating: 7, finishedYear: 2026, finishedMonth: 3 });
const dropped1 = book({ title: "Ulises", authors: ["James Joyce"], status: "dropped", pageCount: 730, progress: 20, rating: null, finishedYear: 2026, finishedMonth: 1 });
const dropped2 = book({ title: "El infinito en un junco", authors: ["Irene Vallejo"], status: "dropped", pageCount: 480, progress: 35, rating: null, finishedYear: 2026, finishedMonth: 7 });
const oldBook = book({ title: "Ficciones", authors: ["Jorge Luis Borges"], pageCount: 220, rating: 9, finishedYear: 2025, finishedMonth: 11 });
const allBooks = [boty, second, favorite, sameAuthor1, sameAuthor2, noPages, dropped1, dropped2, oldBook];
const activity = [];
for (let day = 3; day <= 16; day += 1) {
  activity.push(entry(boty.$id, `2026-03-${String(day).padStart(2, "0")}`, ["progress"], day * 5, day * 5 + 5));
}
const yearData = P.buildRecapPdfData({
  scope: "year", year: 2026, books: allBooks.slice(0, 8), allBooks,
  activity, marks: ["2026-03-05", "2025-12-31"], generatedAt: new Date(2026, 11, 31),
});

test("datos anuales: hero es el libro del año, con estadísticas y racha del periodo", () => {
  assert.equal(yearData.title, "Recap 2026");
  assert.equal(yearData.hero.label, "Libro del año 2026");
  assert.equal(yearData.hero.book.title, boty.title);
  assert.equal(yearData.hero.book.rating, 10);
  const stats = Object.fromEntries(yearData.stats.map((stat) => [stat.label, stat]));
  assert.equal(stats["Libros leídos"].value, "6");
  assert.equal(stats["Abandonados"].value, "2");
  assert.equal(stats["Mejor racha"].value, "14");
  assert.ok(stats["Mejor racha"].note.includes("mar"));
  assert.equal(stats["Autores"].value, "5");
  assert.equal(yearData.generatedOn, "31 de diciembre de 2026");
  assert.ok(yearData.footnote.includes("1 libro no tiene"));
});

test("libros destacados: sin repetir el hero, con etiquetas y sin duplicados", () => {
  const titles = yearData.featured.map((item) => item.title);
  assert.ok(!titles.includes(boty.title), "el hero no se repite");
  assert.equal(new Set(titles).size, titles.length);
  assert.ok(titles.includes("Cien años de soledad"));
  assert.ok(yearData.featured.some((item) => item.tag === "Mejor valorado"));
  assert.ok(yearData.featured.some((item) => item.tag === "Favorito"));
  assert.ok(yearData.featured.some((item) => item.tag === "Muy valorado"));
  assert.ok(yearData.featured.length <= 5);
});

test("autor más leído y abandonados", () => {
  assert.equal(yearData.topAuthor.name, "Ursula K. Le Guin");
  assert.equal(yearData.topAuthor.count, 2);
  assert.deepEqual(yearData.topAuthor.books, ["Un mago de Terramar", "La mano izquierda de la oscuridad"]);
  assert.equal(yearData.dropped.count, 2);
  assert.equal(yearData.dropped.pages, Math.round(0.2 * 730) + Math.round(0.35 * 480));
  assert.equal(yearData.dropped.books[0].title, "El infinito en un junco");
  assert.equal(yearData.dropped.books[0].progress, 35);
  assert.equal(yearData.dropped.books[0].pages, 168);
});

test("valoraciones: resumen, distribución y todas las notas ordenadas", () => {
  const ratings = yearData.ratings;
  assert.equal(ratings.rated, 6);
  assert.equal(ratings.total, 6);
  assert.equal(ratings.best, 10);
  assert.equal(ratings.worst, 7);
  assert.equal(ratings.notable, 5);
  assert.equal(ratings.perfect, 2);
  assert.equal(ratings.distribution.length, 11);
  const dist = Object.fromEntries(ratings.distribution.map((bucket) => [bucket.rating, bucket.count]));
  assert.equal(dist[10], 2);
  assert.equal(dist[9], 2);
  assert.equal(dist[8], 1);
  assert.equal(dist[7], 1);
  assert.equal(dist[0], 0);
  assert.equal(ratings.items.length, 6);
  assert.equal(ratings.items[0].title, boty.title);
  assert.equal(ratings.items[0].rating, 10);
  assert.equal(ratings.items[0].boty, true);
  assert.equal(ratings.items[1].title, "Cien años de soledad");
  const last = ratings.items[ratings.items.length - 1];
  assert.equal(last.title, "Sin páginas");
  assert.equal(last.rating, 7);
  assert.ok(last.pages === null);
});

test("autores: todos los autores leídos con sus libros, nota media y orden", () => {
  assert.equal(yearData.authors.total, 5);
  assert.equal(yearData.authors.books, 6);
  const first = yearData.authors.items[0];
  assert.equal(first.name, "Ursula K. Le Guin");
  assert.equal(first.count, 2);
  assert.equal(first.averageRating, 8.5);
  assert.deepEqual(first.books.map((item) => item.title), ["Un mago de Terramar", "La mano izquierda de la oscuridad"]);
  assert.equal(first.books[0].rating, 9);
  assert.equal(first.books[0].finished, "febrero de 2026");
  assert.ok(yearData.authors.items.some((author) => author.name === "Autor Sin Datos" && author.count === 1));
  assert.ok(!yearData.authors.items.some((author) => author.name === "James Joyce"), "los abandonados no cuentan como leídos");
});

test("todas las lecturas: agrupadas por mes, con abandonados y gráfico mensual", () => {
  const list = yearData.readingList;
  assert.equal(list.total, 8);
  assert.equal(list.read, 6);
  assert.equal(list.dropped, 2);
  assert.deepEqual(list.groups.map((group) => group.label), ["Enero", "Febrero", "Marzo", "Abril", "Junio", "Julio", "Agosto", "Octubre"]);
  const january = list.groups[0];
  assert.equal(january.detail, "1 abandonado · 146 págs.");
  assert.equal(january.books[0].title, "Ulises");
  assert.equal(january.books[0].status, "dropped");
  assert.equal(january.books[0].progress, 20);
  assert.equal(january.books[0].pages, 146);
  assert.equal(january.books[0].totalPages, 730);
  assert.equal(list.months.length, 12);
  assert.equal(list.months[1].count, 1);
  assert.equal(list.months[6].count, 0, "el abandonado de julio no cuenta como terminado");
  assert.equal(list.months[9].count, 1);
  const total = P.buildRecapPdfData({
    scope: "total", books: allBooks, allBooks, activity, marks: [], generatedAt: new Date(2026, 11, 31),
  });
  assert.equal(total.readingList.total, 9);
  assert.equal(total.readingList.months, null);
  assert.deepEqual(total.readingList.groups.map((group) => group.label), ["2026", "2025"]);
  assert.equal(total.readingList.groups[0].detail, `6 leídos · 2 abandonados · ${(2515).toLocaleString("es")} págs.`);
  assert.equal(total.ratings.rated, 7);
  assert.equal(total.authors.total, 6);
});

test("datos totales: mejor valorado, rango de años y actividad completa", () => {
  const total = P.buildRecapPdfData({
    scope: "total", books: allBooks, allBooks,
    activity, marks: ["2024-01-01"], generatedAt: new Date(2026, 11, 31),
  });
  assert.equal(total.title, "Recap total");
  assert.equal(total.hero.label, "Mejor valorado de tu biblioteca");
  assert.equal(total.hero.book.title, boty.title);
  assert.ok(total.hero.note.includes("1 libro más"));
  assert.ok(total.subtitle.includes("2025 — 2026"));
  assert.equal(total.scope, "total");
});

test("repaso sin valoraciones ni actividad: no falla y deja notas claras", () => {
  const empty = P.buildRecapPdfData({
    scope: "year", year: 2026, allBooks: [], books: [],
    activity: [], marks: [], generatedAt: new Date(2026, 0, 2),
  });
  assert.equal(empty.hero.book, null);
  assert.equal(empty.featured.length, 0);
  assert.equal(empty.topAuthor, null);
  assert.equal(empty.stats[6].value, "—");
  const pdf = R.renderRecapPdf(empty);
  assert.ok(pdf.length > 1500);
});

test("saltos de línea: respetan el ancho y parten palabras largas", () => {
  const text = "Una novela muy larga con muchísimas palabras para comprobar que los saltos de línea funcionan de verdad y no se salen del ancho disponible";
  const lines = R.wrapText(text, "sans", 10, 130);
  assert.ok(lines.length > 3);
  for (const line of lines) assert.ok(R.measureText(line, "sans", 10) <= 130.001, line);
  assert.equal(lines.join(" "), text);
  const longWord = "supercalifragilisticoespialidoso".repeat(3);
  const broken = R.wrapText(longWord, "sansBold", 11, 90);
  assert.ok(broken.length > 1);
  for (const line of broken) assert.ok(R.measureText(line, "sansBold", 11) <= 90.001, line);
  assert.equal(broken.join(""), longWord);
});

test("recorte con puntos suspensivos sin pasarse del ancho", () => {
  const cut = R.truncateText("Un título larguísimo que no cabe en una línea estrecha", "sansBold", 10, 100);
  assert.ok(cut.endsWith("…"));
  assert.ok(R.measureText(cut, "sansBold", 10) <= 100.001);
  assert.equal(R.truncateText("Corto", "sansBold", 10, 100), "Corto");
});

test("PDF anual válido: cabecera, xref, páginas, fuentes y acentos WinAnsi", () => {
  const pdf = R.renderRecapPdf(yearData);
  const text = Buffer.from(pdf).toString("latin1");
  assert.ok(text.startsWith("%PDF-1.4\n"));
  assert.ok(text.endsWith("%%EOF\n"));
  assert.ok(text.includes("\nxref\n"));
  assert.ok(text.includes("startxref\n"));
  assert.ok(text.includes("/Type /Page "));
  assert.ok(text.includes("/BaseFont /Helvetica"));
  assert.ok(text.includes("/Encoding /WinAnsiEncoding"));
  assert.ok(text.includes("Recap 2026"));
  assert.ok(text.includes("\\355"), "los acentos se codifican en WinAnsi");
  assert.ok(text.includes("P\\341gina 1 de "), "el pie también escapa los acentos");
  const pageCount = Number(/\/Type \/Pages \/Kids \[[^\]]*\] \/Count (\d+)/.exec(text)?.[1]);
  assert.ok(pageCount >= 1);
  assert.equal((text.match(/\/Type \/Page\b/g) ?? []).length, pageCount);
});

test("PDF anual incluye las páginas de lecturas, valoraciones y autores", () => {
  const pdf = R.renderRecapPdf(yearData);
  const text = Buffer.from(pdf).toString("latin1");
  const pageCount = Number(/\/Type \/Pages \/Kids \[[^\]]*\] \/Count (\d+)/.exec(text)?.[1]);
  assert.ok(pageCount >= 4, `esperaba varias páginas, hay ${pageCount}`);
  for (const title of [
    "Tus lecturas de 2026",
    "Valoraciones",
    "Autores",
    "Todas las valoraciones",
    "Ursula K. Le Guin",
    "Un mago de Terramar",
    "LIBROS TERMINADOS POR MES",
    "DISTRIBUCI\\323N DE NOTAS",
    "media 8,5",
  ]) {
    assert.ok(text.includes(title), `falta ${title}`);
  }
  assert.ok(text.includes("Sin p\\341ginas"), "los títulos con acentos se codifican en WinAnsi");
});

test("PDF con muchas lecturas: pagina las listas y añade páginas sin romper el archivo", () => {
  const many = Array.from({ length: 45 }, (_, index) => book({
    title: `Libro de prueba ${index + 1} con un título bastante largo para comprobar los saltos de línea`,
    authors: [`Autor ${String.fromCharCode(65 + (index % 12))}`],
    rating: index % 11,
    finishedYear: 2026,
    finishedMonth: (index % 12) + 1,
    pageCount: 200 + index,
  }));
  const data = P.buildRecapPdfData({
    scope: "year", year: 2026, books: many, allBooks: many, activity: [], marks: [], generatedAt: new Date(2026, 11, 31),
  });
  const pdf = R.renderRecapPdf(data);
  const text = Buffer.from(pdf).toString("latin1");
  const pageCount = Number(/\/Type \/Pages \/Kids \[[^\]]*\] \/Count (\d+)/.exec(text)?.[1]);
  assert.ok(pageCount >= 6, `esperaba al menos 6 páginas, hay ${pageCount}`);
  assert.equal((text.match(/\/Type \/Page\b/g) ?? []).length, pageCount);
  assert.ok(text.includes("Libro de prueba"));
  assert.ok(text.includes("Autor A"));
  assert.ok(text.includes("P\\341gina 1 de "));
});

test("PDF total válido y con texto largo que envuelve en varias líneas", () => {
  const total = P.buildRecapPdfData({
    scope: "total", books: allBooks, allBooks, activity, marks: [], generatedAt: new Date(2026, 11, 31),
  });
  const pdf = R.renderRecapPdf(total);
  const text = Buffer.from(pdf).toString("latin1");
  assert.ok(text.startsWith("%PDF-1.4\n"));
  assert.ok(text.endsWith("%%EOF\n"));
  assert.ok(text.includes("Recap total"));
  // El título del hero se parte en dos líneas: se dibuja con dos operadores Tj separados.
  const heroChunk = text.slice(text.indexOf("La historia interminable"), text.indexOf("La historia interminable") + 400);
  assert.ok(heroChunk.includes("Tj"));
});

test("caracteres no soportados por WinAnsi no rompen el PDF", () => {
  const cjk = book({ title: "日本語のタイトル — prueba", authors: ["村上春樹"], rating: 9, finishedYear: 2026 });
  const data = P.buildRecapPdfData({
    scope: "year", year: 2026, books: [cjk], allBooks: [cjk], activity: [], marks: [], generatedAt: new Date(2026, 0, 1),
  });
  const pdf = R.renderRecapPdf(data);
  const text = Buffer.from(pdf).toString("latin1");
  assert.ok(text.startsWith("%PDF-1.4\n"));
  assert.ok(text.includes("?"));
});

test("PDF anual: solo disponible en diciembre", () => {
  assert.equal(P.isAnnualRecapPdfAvailable("2026-12-01"), true);
  assert.equal(P.isAnnualRecapPdfAvailable("2026-12-31"), true);
  assert.equal(P.isAnnualRecapPdfAvailable("2026-11-30"), false);
  assert.equal(P.isAnnualRecapPdfAvailable("2026-01-15"), false);
});

test("rango corto de racha", () => {
  assert.equal(P.shortStreakRange({ from: "2026-03-03", to: "2026-03-16" }, false), "3–16 mar");
  assert.equal(P.shortStreakRange({ from: "2026-03-03", to: "2026-03-16" }, true), "3–16 mar 2026");
  assert.equal(P.shortStreakRange({ from: "2025-12-30", to: "2026-01-02" }, false), "30 dic 2025 – 2 ene 2026");
  assert.equal(P.shortStreakRange({ from: "2026-05-09", to: "2026-05-09" }, false), "9 may");
});

console.log(`\n${n} pruebas OK`);
