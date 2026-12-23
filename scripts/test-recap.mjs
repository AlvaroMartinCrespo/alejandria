// Pruebas de la lógica pura de las curiosidades del recap. Uso: node scripts/test-recap.mjs
import assert from "node:assert/strict";
import { register } from "node:module";

register("./alias-loader.mjs", import.meta.url);
const R = await import("../src/lib/recap-insights.ts");
const T = await import("../src/lib/trophies.ts");
const Q = await import("../src/lib/quotes.ts");
const C = await import("../src/lib/recap.ts");

let n = 0;
function test(name, fn) { fn(); n += 1; console.log(`ok  ${name}`); }

let seq = 0;
const book = (o = {}) => ({
  $id: `b${++seq}`, googleBooksId: "", title: `Libro ${seq}`, authors: ["A"], coverUrl: null,
  publishedYear: null, pageCount: null, synopsis: "", status: "read", favorite: false, order: null,
  collectionId: null, rating: null, finishedYear: 2025, finishedMonth: null, addedAt: "2024-01-01T00:00:00Z",
  progress: 100, ...o,
});
const entry = (bookId, day, events, from = null, to = null) => ({ $id: `${bookId}-${day}`, bookId, day, events, progressFrom: from, progressTo: to });

test("computeRecap: abandonados suman páginas leídas pero no leídos, notas, favoritos ni autores", () => {
  const books = [
    book({ pageCount: 200, rating: 8, favorite: true, authors: ["A"] }),
    book({ status: "dropped", pageCount: 300, progress: 50, rating: 10, favorite: true, authors: ["B"] }),
    book({ status: "dropped", pageCount: null, progress: 50, rating: 4, authors: ["B"] }),
    book({ status: "dropped", pageCount: 100, progress: 25, authors: ["B"] }),
  ];
  const r = C.computeRecap(books);
  assert.equal(r.count, 1);
  assert.equal(r.dropped, 3);
  assert.equal(r.droppedPages, 175);
  assert.equal(r.pages, 375);
  assert.equal(r.averagePages, 125);
  assert.equal(r.withoutPages, 1);
  assert.equal(r.averageRating, 8);
  assert.equal(r.ratedCount, 1);
  assert.deepEqual(r.best.map((item) => item.title), [books[0].title]);
  assert.equal(r.worstRating, null);
  assert.equal(r.favorites, 1);
  assert.equal(r.distinctAuthors, 1);
  assert.deepEqual(r.topAuthor, ["A", 1]);
  assert.equal(r.longest.$id, books[0].$id);
  assert.equal(r.shortest, null);
});

test("computeRecap: un año solo con abandonados conserva sus páginas y no inventa lecturas", () => {
  const r = C.computeRecap([
    book({ status: "dropped", pageCount: 300, progress: 50, rating: 9 }),
    book({ status: "dropped", pageCount: null, progress: 75, rating: 7 }),
  ]);
  assert.equal(r.count, 0);
  assert.equal(r.dropped, 2);
  assert.equal(r.pages, 150);
  assert.equal(r.droppedPages, 150);
  assert.equal(r.averageRating, null);
  assert.equal(r.ratedCount, 0);
  assert.equal(r.favorites, 0);
  assert.equal(r.distinctAuthors, 0);
  assert.equal(r.withoutPages, 1);
});

test("estaciones: diciembre es invierno", () => {
  assert.equal(R.seasonOfMonth(12), "invierno");
  assert.equal(R.seasonOfMonth(1), "invierno");
  assert.equal(R.seasonOfMonth(3), "primavera");
  assert.equal(R.seasonOfMonth(7), "verano");
  assert.equal(R.seasonOfMonth(10), "otoño");
});

test("seasonInsights: empates y libros sin mes", () => {
  const r = R.seasonInsights([book({ finishedMonth: 1 }), book({ finishedMonth: 7 }), book({ finishedMonth: null })]);
  assert.equal(r.dated, 2);
  assert.deepEqual(r.top.map((t) => t.season), ["invierno", "verano"]);
  assert.equal(R.seasonInsights([book()]).top.length, 0);
});

test("pageInsights: mediana, tochos y apilado", () => {
  const r = R.pageInsights([book({ pageCount: 100 }), book({ pageCount: 300 }), book({ pageCount: 600 }), book()]);
  assert.equal(r.median, 300);
  assert.equal(r.thick, 1);
  assert.equal(r.thin, 1);
  assert.ok(Math.abs(r.stackCm - 1000 / 150) < 1e-9);
  assert.equal(r.lengthVsRating, null);
});

test("pageInsights: largos vs cortos con muestra suficiente", () => {
  const shorts = [1, 2, 3].map(() => book({ pageCount: 100, rating: 6 }));
  const longs = [1, 2, 3].map(() => book({ pageCount: 500, rating: 9 }));
  const r = R.pageInsights([...shorts, ...longs]).lengthVsRating;
  assert.equal(r.longAvg, 9);
  assert.equal(r.shortAvg, 6);
});

test("ratingInsights: moda con empate va a la nota más alta", () => {
  const r = R.ratingInsights([book({ rating: 7 }), book({ rating: 7 }), book({ rating: 9 }), book({ rating: 9 }), book({ rating: 10 }), book()]);
  assert.deepEqual(r.mode, { rating: 9, count: 2 });
  assert.equal(r.perfect, 1);
  assert.equal(r.notable, 3);
  assert.equal(r.rated, 5);
  assert.equal(R.ratingInsights([book()]).mode, null);
});

test("authorInsights: autores únicos y mejor valorado (≥2 notas)", () => {
  const r = R.authorInsights([
    book({ authors: ["X"], rating: 10 }), book({ authors: ["X"], rating: 8 }),
    book({ authors: ["Y"], rating: 10 }), book({ authors: ["Z"], rating: 5 }), book({ authors: ["Z"], rating: 5 }),
  ]);
  assert.equal(r.distinct, 3);
  assert.equal(r.singles, 1);
  assert.deepEqual(r.bestRated, { author: "X", average: 9, count: 2 });
});

test("publicationInsights: antigüedad al leer, clásicos y rango", () => {
  const r = R.publicationInsights([
    book({ publishedYear: 1605, finishedYear: 2025 }),
    book({ publishedYear: 2024, finishedYear: 2025 }),
    book({ publishedYear: 1975, finishedYear: 2025 }),
    book(),
  ], 2026);
  assert.equal(r.dated, 3);
  assert.equal(r.span, 2024 - 1605);
  assert.equal(r.classics, 2);
  assert.equal(r.fresh, 1);
  assert.equal(r.newest.publishedYear, 2024);
  assert.equal(R.publicationInsights([book()], 2026).averageAge, null);
});

test("favoriteInsights y notas", () => {
  assert.equal(R.favoriteInsights([book({ pageCount: 100, favorite: true })]), null);
  const r = R.favoriteInsights([book({ pageCount: 400, favorite: true }), book({ pageCount: 200 }), book({ pageCount: 100 })]);
  assert.deepEqual(r, { favoriteAvgPages: 400, restAvgPages: 150 });
  assert.equal(R.notesCount([book({ notes: "  " }), book({ notes: "hola" }), book()]), 1);
});

test("yearTrend: racha de años, mejor año y evolución", () => {
  const y = (rating, n = 3) => Array.from({ length: n }, () => book({ rating }));
  const map = new Map([[2019, y(6)], [2020, y(7)], [2021, y(9)], [2024, y(8)]]);
  const t = R.yearTrend(map);
  assert.deepEqual(t.longestRun, { length: 3, from: 2019, to: 2021 });
  assert.deepEqual(t.bestRatedYear, { year: 2021, average: 9 });
  assert.equal(t.ratingTrend.firstYear, 2019);
  assert.equal(t.ratingTrend.lastYear, 2024);
  assert.equal(R.yearTrend(new Map()), null);
  assert.equal(R.yearTrend(new Map([[2020, y(5, 2)]])).bestRatedYear, null);
});

test("longestStreakRange con huecos y cambio de mes", () => {
  const r = R.longestStreakRange(["2026-01-30", "2026-01-31", "2026-02-01", "2026-02-05", "2026-02-06"]);
  assert.deepEqual(r, { length: 3, from: "2026-01-30", to: "2026-02-01" });
  assert.equal(R.longestStreakRange([]), null);
});

test("finishTimes: inclusivo, mismo día = 1, ignora los incompletos", () => {
  const t = R.finishTimes([
    entry("a", "2026-03-01", ["started", "status"]), entry("a", "2026-03-10", ["finished", "status"]),
    entry("b", "2026-04-02", ["started", "finished", "status"]),
    entry("c", "2026-05-01", ["started"]),
    entry("d", "2026-06-10", ["finished"]),
  ]);
  const byId = Object.fromEntries(t.map((x) => [x.bookId, x.days]));
  assert.deepEqual(byId, { a: 10, b: 1 });
});

test("habitInsights: día de la semana, fin de semana, mes y mejor día", () => {
  // 2026-11-07 sábado, 2026-11-08 domingo, 2026-11-09 lunes
  const e = [
    entry("a", "2026-11-07", ["progress"], 0, 20), entry("b", "2026-11-07", ["progress"], 10, 15),
    entry("a", "2026-11-08", ["progress"], 20, 60), entry("a", "2026-11-09", ["progress"], 60, 50),
  ];
  const h = R.habitInsights(e, ["2026-10-31"]);
  assert.equal(h.readDays, 4);
  assert.equal(h.weekendShare, 75);
  assert.deepEqual(h.topMonth, { month: "2026-11", days: 3 });
  assert.deepEqual(h.bestDay, { day: "2026-11-08", gain: 40, books: 1 });
  assert.deepEqual(h.biggestJump, { bookId: "a", day: "2026-11-08", gain: 40 });
  assert.equal(h.longestStreak.length, 3);
  assert.equal(R.habitInsights([], []).topWeekday, null);
});

test("backlogInsights: pendientes, esperando y leyendo", () => {
  const now = new Date("2026-11-11T00:00:00Z");
  const r = R.backlogInsights([
    book({ status: "to_read", pageCount: 300, addedAt: "2026-01-01T00:00:00Z" }),
    book({ status: "to_read", pageCount: 200, addedAt: "2026-10-01T00:00:00Z" }),
    book({ status: "reading", progress: 40 }),
    book({ status: "read" }),
  ], now);
  assert.equal(r.toRead, 2);
  assert.equal(r.pendingPages, 500);
  assert.equal(r.oldestWaiting.days, 314);
  assert.equal(r.reading[0].progress, 40);
  assert.equal(r.readShare, 25);
  assert.equal(R.backlogInsights([], now).readShare, null);
});

test("topCollection ignora carpetas inexistentes", () => {
  const cols = [{ $id: "c1", name: "Fantasía", order: 0 }];
  assert.deepEqual(R.topCollection([book({ collectionId: "c1" }), book({ collectionId: "c1" }), book({ collectionId: "zzz" })], cols), { name: "Fantasía", count: 2 });
  assert.equal(R.topCollection([book()], cols), null);
});

test("trofeos: 29 objetivos anuales con limites acordados e ids unicos", () => {
  assert.equal(T.TROPHIES.length, 29);
  assert.equal(new Set(T.TROPHIES.map((trophy) => trophy.id)).size, 29);
  assert.equal(T.TROPHIES.find((trophy) => trophy.id === "long-1").description, "1 libro terminado de 750 páginas o más");
  assert.equal(T.TROPHIES.find((trophy) => trophy.id === "new-authors-1").description, "1 autor nuevo para ti");
  assert.deepEqual(T.TROPHIES.filter((trophy) => trophy.family === "pages").map((trophy) => trophy.target), [2500, 5000, 10000, 15000]);
  assert.deepEqual(T.TROPHIES.filter((trophy) => trophy.family === "books").map((trophy) => trophy.target), [3, 5, 10, 15, 25]);
  assert.ok(T.annualTrophies([], [], [], 2026).every((trophy) => !trophy.earned && trophy.progress === 0));
});

test("trofeos: libros largos desde 750 y monumental desde 1000, solo terminados ese ano", () => {
  const books = [749, 750, 999, 1000].map((pageCount) => book({ pageCount, finishedYear: 2026 }));
  books.push(book({ pageCount: 1000, finishedYear: 2025 }), book({ pageCount: 1000, finishedYear: 2026, status: "reading" }));
  const trophies = T.annualTrophies(books, [], [], 2026);
  assert.equal(trophies.find((trophy) => trophy.id === "long-3").earned, true);
  assert.equal(trophies.find((trophy) => trophy.id === "long-5").earned, false);
  assert.equal(trophies.find((trophy) => trophy.id === "monumental-1").progress, 1);
  assert.equal(trophies.find((trophy) => trophy.id === "books-5").progress, 4);
  assert.equal(trophies.find((trophy) => trophy.id === "pages-2500").progress, 3498);
});

test("trofeos: paginas parciales y terminadas reutilizan la cuenta anual sin duplicar", () => {
  const finished = book({ pageCount: 1000, finishedYear: 2026 });
  const reading = book({ pageCount: 3000, status: "reading", finishedYear: null });
  const activity = [entry(finished.$id, "2025-12-31", ["progress"], 0, 20), entry(finished.$id, "2026-01-01", ["finished"], 20, 100), entry(reading.$id, "2026-01-02", ["progress"], 0, 50)];
  assert.equal(T.annualTrophies([finished, reading], activity, [], 2026).find((trophy) => trophy.id === "pages-2500").progress, 2300);
  assert.equal(T.annualTrophies([finished, reading], activity, [], 2025).find((trophy) => trophy.id === "pages-2500").progress, 200);
});

test("trofeos: racha anual con marcas, duplicados, correcciones y fechas invalidas", () => {
  const current = book();
  const activity = [entry(current.$id, "2026-01-01", ["progress"], 0, 10), entry(current.$id, "2026-01-02", ["progress"], 10, 20), entry(current.$id, "2026-01-04", ["progress"], 20, 10), entry("eliminado", "2026-01-04", ["finished"]), entry(current.$id, "2026-02-30", ["finished"])];
  const marks = ["2025-12-31", "2026-01-02", "2026-01-03", "2026-04-01", "2026-07-01", "2026-13-01"];
  const trophies = T.annualTrophies([current], activity, marks, 2026);
  assert.equal(trophies.find((trophy) => trophy.id === "streak-3").progress, 3);
  assert.equal(trophies.find((trophy) => trophy.id === "months-3").earned, true);
  assert.equal(trophies.find((trophy) => trophy.id === "months-6").progress, 3);
  assert.equal(T.annualTrophies([current], activity, marks, 2027).find((trophy) => trophy.id === "streak-3").progress, 0);
});

test("trofeos: autores normalizados, coautorias y nuevos respecto a anos anteriores", () => {
  const books = [book({ finishedYear: 2025, authors: [" Ana  Maria "] }), book({ finishedYear: 2026, authors: ["ANA MARIA", "Bea", "Carlos", "", "Autor desconocido"] }), book({ finishedYear: 2026, authors: [" Bea "] }), book({ finishedYear: null, authors: ["Carlos"] })];
  const trophies = T.annualTrophies(books, [], [], 2026);
  assert.equal(trophies.find((trophy) => trophy.id === "authors-3").progress, 3);
  assert.equal(trophies.find((trophy) => trophy.id === "new-authors-3").progress, 2);
});

test("trofeos: el total destaca anos empatados sin sumar objetivos entre anos", () => {
  assert.equal(T.bestTrophyYears([], [], []), null);
  const books = [book({ finishedYear: 2025, authors: ["A"] }), book({ finishedYear: 2026, authors: ["B"] })];
  assert.deepEqual(T.bestTrophyYears(books, [], []), { years: [2026, 2025], count: 1 });
  assert.deepEqual(T.trophyYears(books, [], ["2024-02-29", "2023-02-29"]), [2026, 2025, 2024]);
});

test("avisos de trofeos: no anuncian historial inicial, agrupan nuevos y no se repiten", () => {
  const empty = T.annualTrophies([], [], [], 2026);
  const earned = T.annualTrophies([book({ finishedYear: 2026, pageCount: 1000 })], [], [], 2026);
  assert.equal(T.updateTrophyNotices(null, earned, 1000).pending.length, 0);
  const initial = T.updateTrophyNotices(null, empty, 1000);
  const notices = T.updateTrophyNotices(initial, earned, 2000);
  assert.deepEqual(notices.pending.map((notice) => notice.id), ["long-1", "monumental-1", "new-authors-1"]);
  assert.equal(T.updateTrophyNotices(notices, earned, 3000).pending.length, 3);
  assert.equal(T.updateTrophyNotices({ ...notices, pending: [] }, earned, 4000).pending.length, 0);
  assert.equal(T.updateTrophyNotices(notices, earned, 2000 + T.TROPHY_NOTICE_TTL).pending.length, 0);
  const corrected = T.updateTrophyNotices(notices, empty, 3000);
  assert.equal(corrected.pending.length, 0);
  assert.equal(T.updateTrophyNotices(corrected, earned, 4000).pending.length, 0);
});

test("avisos de trofeos: almacenamiento corrupto o desconocido se ignora", () => {
  assert.equal(T.parseTrophyNoticeState(null), null);
  assert.equal(T.parseTrophyNoticeState("{mal"), null);
  assert.equal(T.parseTrophyNoticeState('{"seen":["desconocido"],"pending":[]}'), null);
  assert.equal(T.parseTrophyNoticeState('{"seen":[],"pending":[{"id":"books-3","at":"ayer"}]}'), null);
  const state = { seen: ["books-3"], pending: [{ id: "books-3", at: 1234 }] };
  assert.deepEqual(T.parseTrophyNoticeState(JSON.stringify(state)), state);
});

test("avisos visibles: caducidad exacta, fechas futuras, correcciones y duplicados", () => {
  const trophies = T.annualTrophies([book({ finishedYear: 2026, pageCount: 1000 })], [], [], 2026);
  const state = { seen: ["monumental-1"], pending: [{ id: "monumental-1", at: 1000 }, { id: "monumental-1", at: 1000 }] };
  assert.equal(T.visibleTrophyNotices(null, trophies, 1000).length, 0);
  assert.equal(T.visibleTrophyNotices(state, trophies, 999).length, 0);
  assert.equal(T.visibleTrophyNotices(state, trophies, 1000).length, 1);
  assert.equal(T.visibleTrophyNotices(state, trophies, 999 + T.TROPHY_NOTICE_TTL).length, 1);
  assert.equal(T.visibleTrophyNotices(state, trophies, 1000 + T.TROPHY_NOTICE_TTL).length, 0);
  assert.equal(T.visibleTrophyNotices(state, T.annualTrophies([], [], [], 2026), 1000).length, 0);
});

test("citas: textos unicos, atribucion completa y autores alternados incluso al reiniciar", () => {
  assert.equal(new Set(Q.QUOTES.map((quote) => quote.text)).size, Q.QUOTES.length);
  Q.QUOTES.forEach((quote, index) => {
    assert.ok(quote.text.trim() && quote.author.trim() && quote.source.trim());
    assert.notEqual(quote.author, Q.QUOTES[(index + 1) % Q.QUOTES.length].author);
  });
});

test("citas nuevas: fragmentos breves con enlace a la edicion consultada", () => {
  const verified = Q.QUOTES.filter((quote) => quote.sourceUrl);
  assert.ok(verified.length >= 8);
  verified.forEach((quote) => {
    assert.ok(quote.text.length <= 120);
    assert.equal(new URL(quote.sourceUrl).protocol, "https:");
  });
});

test("cita diaria: estable dentro del dia UTC y ciclo completo sin repeticiones", () => {
  const dayMilliseconds = 86_400_000;
  Q.QUOTES.forEach((quote, index) => {
    assert.equal(Q.getDailyQuote(index * dayMilliseconds), quote);
    assert.equal(Q.getDailyQuote((index + 1) * dayMilliseconds - 1), quote);
  });
  assert.equal(Q.getDailyQuote(Q.QUOTES.length * dayMilliseconds), Q.QUOTES[0]);
});

console.log(`\n${n} pruebas OK`);
