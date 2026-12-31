// Genera dos PDFs de prueba (anual y total) con datos inventados variados.
// Uso: node scripts/make-recap-pdf-samples.mjs [carpeta-destino]
import { mkdirSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { resolve } from "node:path";

register("./alias-loader.mjs", import.meta.url);
const P = await import("../src/lib/recap-pdf.ts");
const R = await import("../src/lib/recap-pdf-render.ts");

const dest = resolve(process.argv[2] ?? ".");
mkdirSync(dest, { recursive: true });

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
const dune = book({
  title: "Dune", authors: ["Frank Herbert"], pageCount: 704, rating: 9, favorite: true,
  finishedYear: 2026, finishedMonth: 6,
});
const terramar = book({
  title: "Un mago de Terramar", authors: ["Ursula K. Le Guin"], pageCount: 280,
  rating: 9, finishedYear: 2026, finishedMonth: 2,
});
const oscuridad = book({
  title: "La mano izquierda de la oscuridad", authors: ["Ursula K. Le Guin"], pageCount: 320,
  rating: 8, finishedYear: 2026, finishedMonth: 4,
});
const sinPaginas = book({
  title: "El nombre del mundo es Bosque", authors: ["Ursula K. Le Guin"], pageCount: null,
  rating: 8, finishedYear: 2026, finishedMonth: 3,
});
const rayuela = book({
  title: "Rayuela", authors: ["Julio Cortázar"], pageCount: 600, rating: 7,
  finishedYear: 2026, finishedMonth: 9,
});
const ensayo = book({
  title: "El infinito en un junco", authors: ["Irene Vallejo"], status: "dropped",
  pageCount: 480, progress: 35, rating: null, finishedYear: 2026, finishedMonth: 7,
});
const ulises = book({
  title: "Ulises", authors: ["James Joyce"], status: "dropped",
  pageCount: 730, progress: 20, rating: null, finishedYear: 2026, finishedMonth: 1,
});
const sombra = book({
  title: "La sombra del viento", authors: ["Carlos Ruiz Zafón"], status: "dropped",
  pageCount: 560, progress: 60, rating: null, finishedYear: 2026, finishedMonth: 11,
});
const ficciones = book({
  title: "Ficciones", authors: ["Jorge Luis Borges"], pageCount: 220, rating: 9,
  favorite: true, finishedYear: 2025, finishedMonth: 11,
});
const nombreRosa = book({
  title: "El nombre de la rosa", authors: ["Umberto Eco"], pageCount: 640, rating: 8,
  finishedYear: 2025, finishedMonth: 7,
});
const cuentos = book({
  title: "Cuentos completos", authors: ["Ted Chiang"], pageCount: 380, rating: 9,
  favorite: true, finishedYear: 2024, finishedMonth: 12,
});
const totalBooks = [boty, second, dune, terramar, oscuridad, sinPaginas, rayuela, ensayo, ulises, sombra, ficciones, nombreRosa, cuentos];
const yearBooks = [boty, second, dune, terramar, oscuridad, sinPaginas, rayuela, ensayo, ulises, sombra];

const activity = [];
for (let day = 3; day <= 16; day += 1) {
  activity.push(entry(boty.$id, `2026-03-${String(day).padStart(2, "0")}`, ["progress"], day * 5, day * 5 + 5));
}
for (const day of ["2026-04-01", "2026-04-02", "2026-04-03", "2026-04-04", "2026-04-05", "2026-04-06", "2026-04-07"]) {
  activity.push(entry(dune.$id, day, ["progress"], 10, 20));
}

const yearData = P.buildRecapPdfData({
  scope: "year", year: 2026, books: yearBooks, allBooks: totalBooks,
  activity, marks: ["2026-03-05", "2026-04-10"], generatedAt: new Date(2026, 11, 31),
});
const totalData = P.buildRecapPdfData({
  scope: "total", books: totalBooks, allBooks: totalBooks,
  activity, marks: ["2024-01-01", "2026-04-10"], generatedAt: new Date(2026, 11, 31),
});

const yearPath = resolve(dest, "recap-2026-prueba.pdf");
const totalPath = resolve(dest, "recap-total-prueba.pdf");
writeFileSync(yearPath, R.renderRecapPdf(yearData));
writeFileSync(totalPath, R.renderRecapPdf(totalData));
console.log(yearPath);
console.log(totalPath);
