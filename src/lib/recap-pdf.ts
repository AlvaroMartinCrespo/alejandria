import { BOTY_LABEL, botyOfYear, botyYears } from "@/lib/boty";
import { MAX_RATING } from "@/lib/rating";
import { parseDay } from "@/lib/reading-activity";
import {
  MONTH_NAMES,
  MONTH_SHORT,
  booksByAuthor,
  computeRecap,
  formatDays,
  formatHours,
  plural,
  type RecapStats,
} from "@/lib/recap";
import { habitInsights } from "@/lib/recap-insights";
import { renderRecapPdf } from "@/lib/recap-pdf-render";
import type { ReadingLogEntry } from "@/types/activity";
import type { Book } from "@/types/book";

/**
 * Datos y descarga del PDF del recap.
 * La parte de datos es lógica pura (sin React ni DOM) para poder probarla con `npm test`.
 * El dibujado del PDF vive en `recap-pdf-render.ts`.
 */

export type RecapPdfScope = "year" | "total";
export type RecapPdfTone = "default" | "dropped" | "acid" | "gold";
export type RecapPdfTagTone = "gold" | "acid" | "coral" | "dropped" | "neutral";

export interface RecapPdfStat {
  label: string;
  value: string;
  note: string;
  tone?: RecapPdfTone;
}

export interface RecapPdfFeaturedBook {
  title: string;
  author: string;
  rating: number | null;
  pages: number | null;
  tag: string;
  tagTone: RecapPdfTagTone;
}

export interface RecapPdfHero {
  label: string;
  book: { title: string; author: string; rating: number | null; detail: string } | null;
  note: string | null;
  emptyNote: string;
}

export interface RecapPdfData {
  scope: RecapPdfScope;
  year: number | null;
  eyebrow: string;
  title: string;
  subtitle: string;
  generatedOn: string;
  hero: RecapPdfHero;
  stats: RecapPdfStat[];
  featured: RecapPdfFeaturedBook[];
  topAuthor: { name: string; count: number; books: string[]; distinct: number } | null;
  dropped: { count: number; pages: number; books: { title: string; progress: number; pages: number }[] };
  footnote: string | null;
}

export interface RecapPdfInput {
  scope: RecapPdfScope;
  /** Solo para el recap anual. */
  year?: number | null;
  /** Libros leídos y abandonados del periodo (el año o toda la biblioteca). */
  books: Book[];
  /** Todos los libros: de aquí sale el libro del año (BOTY). */
  allBooks: Book[];
  activity: ReadingLogEntry[];
  marks: string[];
  generatedAt?: Date;
}

const number = (value: number) => value.toLocaleString("es");
const averageText = (value: number) => value.toLocaleString("es", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function longDate(date: Date) {
  return `${date.getDate()} de ${MONTH_NAMES[date.getMonth()].toLowerCase()} de ${date.getFullYear()}`;
}

function authorText(book: Book) {
  return book.authors.map((name) => name.trim()).filter(Boolean).join(", ") || "Autor desconocido";
}

function finishedText(book: Book) {
  if (book.finishedMonth && book.finishedMonth >= 1 && book.finishedMonth <= 12 && book.finishedYear) {
    return `${MONTH_NAMES[book.finishedMonth - 1].toLowerCase()} de ${book.finishedYear}`;
  }
  return book.finishedYear ? String(book.finishedYear) : null;
}

function heroDetail(book: Book) {
  const bits: string[] = [];
  if ((book.pageCount ?? 0) > 0) bits.push(`${number(book.pageCount ?? 0)} págs.`);
  const finished = finishedText(book);
  if (finished) bits.push(`Terminado en ${finished}`);
  if (book.favorite) bits.push("Favorito");
  return bits.join(" · ");
}

function heroBook(book: Book): NonNullable<RecapPdfHero["book"]> {
  return {
    title: book.title,
    author: authorText(book),
    rating: book.rating,
    detail: heroDetail(book),
  };
}

/** Rango corto de la racha: «3–16 mar» o «3 mar – 2 abr 2026». */
export function shortStreakRange(streak: { from: string; to: string }, includeYear: boolean) {
  const from = parseDay(streak.from);
  const to = parseDay(streak.to);
  const month = (index: number) => MONTH_SHORT[index - 1].toLowerCase();
  const year = (value: number) => (includeYear ? ` ${value}` : "");
  if (from.year === to.year && from.month === to.month && from.date === to.date) {
    return `${from.date} ${month(from.month)}${year(from.year)}`;
  }
  if (from.year === to.year && from.month === to.month) {
    return `${from.date}–${to.date} ${month(from.month)}${year(from.year)}`;
  }
  if (from.year === to.year) {
    return `${from.date} ${month(from.month)} – ${to.date} ${month(to.month)}${year(from.year)}`;
  }
  return `${from.date} ${month(from.month)} ${from.year} – ${to.date} ${month(to.month)} ${to.year}`;
}

function buildStats(stats: RecapStats, streak: { length: number; from: string; to: string } | null, includeYearInRange: boolean): RecapPdfStat[] {
  const streakNote = streak
    ? `${streak.length === 1 ? "día seguido" : "días seguidos"} · ${shortStreakRange(streak, includeYearInRange)}`
    : "sin actividad";
  return [
    {
      label: "Libros leídos",
      value: number(stats.count),
      note: stats.count === 1 ? "terminado" : "terminados",
    },
    {
      label: "Páginas leídas",
      value: number(stats.pages),
      note: stats.averagePages ? `~${number(stats.averagePages)} por libro` : "sin datos",
    },
    {
      label: "Horas de lectura",
      value: stats.pages > 0 ? formatHours(stats.hours) : "—",
      note: stats.pages > 0 ? `~ ${formatDays(stats.days)} seguidos` : "sin páginas",
    },
    {
      label: "Nota media",
      value: stats.averageRating !== null ? averageText(stats.averageRating) : "—",
      note: stats.ratedCount ? `sobre ${MAX_RATING} · ${plural(stats.ratedCount, "valorado", "valorados")}` : "sin valoraciones",
    },
    {
      label: "Abandonados",
      value: number(stats.dropped),
      note: stats.droppedPages > 0 ? `${number(stats.droppedPages)} págs. leídas` : stats.dropped ? "sin páginas" : "ninguno",
      tone: stats.dropped > 0 ? "dropped" : "default",
    },
    {
      label: "Autores",
      value: number(stats.distinctAuthors),
      note: stats.distinctAuthors === 1 ? "distinto" : "distintos",
    },
    {
      label: "Mejor racha",
      value: streak ? number(streak.length) : "—",
      note: streakNote,
    },
    {
      label: "Favoritos",
      value: number(stats.favorites),
      note: stats.favorites === 1 ? "imprescindible" : "imprescindibles",
    },
  ];
}

function sortByImportance(a: Book, b: Book) {
  return (b.rating ?? -1) - (a.rating ?? -1)
    || Number(b.favorite) - Number(a.favorite)
    || (b.pageCount ?? 0) - (a.pageCount ?? 0)
    || a.title.localeCompare(b.title, "es");
}

function toFeatured(book: Book, tag: string, tagTone: RecapPdfTagTone): RecapPdfFeaturedBook {
  return {
    title: book.title,
    author: authorText(book),
    rating: book.rating,
    pages: (book.pageCount ?? 0) > 0 ? book.pageCount : null,
    tag,
    tagTone,
  };
}

function buildFeatured(
  scope: RecapPdfScope,
  year: number | null,
  allBooks: Book[],
  stats: RecapStats,
  readBooks: Book[],
  heroId: string | null,
) {
  const picked: RecapPdfFeaturedBook[] = [];
  // El destacado principal ya tiene su propia tarjeta grande: no se repite en la lista.
  const seen = new Set<string>(heroId ? [heroId] : []);
  const push = (book: Book | null | undefined, tag: string, tagTone: RecapPdfTagTone) => {
    if (!book || seen.has(book.$id) || picked.length >= 4) return;
    seen.add(book.$id);
    picked.push(toFeatured(book, tag, tagTone));
  };

  if (scope === "year" && year) {
    push(botyOfYear(allBooks, year), BOTY_LABEL, "gold");
  } else {
    for (const botyYear of botyYears(allBooks).slice(0, 2)) {
      push(botyOfYear(allBooks, botyYear), BOTY_LABEL, "gold");
    }
  }
  for (const book of [...stats.best].sort(sortByImportance)) push(book, "Mejor valorado", "acid");
  for (const book of readBooks.filter((item) => item.favorite).sort(sortByImportance)) push(book, "Favorito", "coral");
  if (stats.longest) push(stats.longest, "Más largo", "dropped");
  for (const book of readBooks.filter((item) => item.rating !== null && item.rating >= 8).sort(sortByImportance)) {
    push(book, "Muy valorado", "acid");
  }
  const rest = [...readBooks].sort((a, b) =>
    (b.rating ?? -1) - (a.rating ?? -1)
    || (b.finishedYear ?? 0) - (a.finishedYear ?? 0)
    || (b.finishedMonth ?? 0) - (a.finishedMonth ?? 0)
    || a.title.localeCompare(b.title, "es"));
  for (const book of rest) push(book, "Destacado", "neutral");
  return picked;
}

function buildHero(
  scope: RecapPdfScope,
  year: number | null,
  allBooks: Book[],
  stats: RecapStats,
): { hero: RecapPdfHero; heroId: string | null } {
  if (scope === "year" && year) {
    const winner = botyOfYear(allBooks, year);
    if (winner) {
      return {
        hero: { label: `${BOTY_LABEL} ${year}`, book: heroBook(winner), note: null, emptyNote: "" },
        heroId: winner.$id,
      };
    }
    if (stats.best.length) {
      const best = [...stats.best].sort(sortByImportance)[0];
      const ties = stats.best.length - 1;
      return {
        hero: {
          label: `Mejor valorado de ${year}`,
          book: heroBook(best),
          note: ties > 0
            ? `Comparte la nota máxima con ${plural(ties, "libro más", "libros más")}.`
            : `El ${BOTY_LABEL.toLowerCase()} de ${year} aún no está elegido.`,
          emptyNote: "",
        },
        heroId: best.$id,
      };
    }
    return {
      hero: {
        label: `${BOTY_LABEL} ${year}`,
        book: null,
        note: null,
        emptyNote: stats.count > 0
          ? `Ningún libro de ${year} tiene valoración todavía.`
          : `No hay libros terminados en ${year}.`,
      },
      heroId: null,
    };
  }
  if (stats.best.length) {
    const best = [...stats.best].sort(sortByImportance)[0];
    const ties = stats.best.length - 1;
    return {
      hero: {
        label: "Mejor valorado de tu biblioteca",
        book: heroBook(best),
        note: ties > 0 ? `Comparte la nota máxima con ${plural(ties, "libro más", "libros más")}.` : null,
        emptyNote: "",
      },
      heroId: best.$id,
    };
  }
  return {
    hero: {
      label: "Mejor valorado de tu biblioteca",
      book: null,
      note: null,
      emptyNote: "Todavía no hay libros valorados.",
    },
    heroId: null,
  };
}

function buildTopAuthor(stats: RecapStats, readBooks: Book[]): RecapPdfData["topAuthor"] {
  if (!stats.topAuthor) return null;
  const [name] = stats.topAuthor;
  const books = booksByAuthor(readBooks, name).sort(sortByImportance);
  return {
    name,
    count: stats.topAuthor[1],
    books: books.map((book) => book.title),
    distinct: stats.distinctAuthors,
  };
}

function buildDropped(books: Book[], stats: RecapStats): RecapPdfData["dropped"] {
  const dropped = books
    .filter((book) => book.status === "dropped")
    .sort((a, b) => (b.progress ?? 0) - (a.progress ?? 0) || a.title.localeCompare(b.title, "es"));
  return {
    count: stats.dropped,
    pages: stats.droppedPages,
    books: dropped.slice(0, 3).map((book) => {
      const progress = Math.min(100, Math.max(0, Math.round(book.progress ?? 0)));
      return {
        title: book.title,
        progress,
        pages: Math.round((progress / 100) * (book.pageCount ?? 0)),
      };
    }),
  };
}

function buildSubtitle(scope: RecapPdfScope, year: number | null, stats: RecapStats, readBooks: Book[]) {
  if (scope === "year" && year) return `Tus lecturas de ${year}, de un vistazo.`;
  const years = [...new Set(readBooks.map((book) => book.finishedYear).filter((value): value is number => typeof value === "number"))].sort((a, b) => a - b);
  if (!years.length) return "Toda tu vida lectora, de un vistazo.";
  const range = years.length === 1 ? String(years[0]) : `${years[0]} — ${years[years.length - 1]}`;
  return `${range} · ${plural(stats.count, "libro leído", "libros leídos")}`;
}

export function buildRecapPdfData(input: RecapPdfInput): RecapPdfData {
  const scope = input.scope;
  const year = scope === "year" ? input.year ?? null : null;
  const generatedAt = input.generatedAt ?? new Date();
  const stats = computeRecap(input.books);
  const readBooks = input.books.filter((book) => book.status === "read");
  const inYear = (day: string) => !year || day.startsWith(`${year}-`);
  const activity = scope === "year" && year ? input.activity.filter((entry) => inYear(entry.day)) : input.activity;
  const marks = scope === "year" && year ? input.marks.filter(inYear) : input.marks;
  const habits = habitInsights(activity, marks);
  const streak = habits.longestStreak;
  const { hero, heroId } = buildHero(scope, year, input.allBooks, stats);

  return {
    scope,
    year,
    eyebrow: scope === "year" ? "Alejandría · Recap anual" : "Alejandría · Toda tu vida lectora",
    title: scope === "year" && year ? `Recap ${year}` : "Recap total",
    subtitle: buildSubtitle(scope, year, stats, readBooks),
    generatedOn: longDate(generatedAt),
    hero,
    stats: buildStats(stats, streak, scope === "total"),
    featured: buildFeatured(scope, year, input.allBooks, stats, readBooks, heroId),
    topAuthor: buildTopAuthor(stats, readBooks),
    dropped: buildDropped(input.books, stats),
    footnote: stats.withoutPages
      ? `${plural(stats.withoutPages, "libro no tiene", "libros no tienen")} el número de páginas registrado, así que no cuenta${stats.withoutPages === 1 ? "" : "n"} en páginas ni en tiempo.`
      : null,
  };
}

export function recapPdfFilename(data: Pick<RecapPdfData, "scope" | "year">) {
  return data.scope === "year" && data.year ? `alejandria-recap-${data.year}.pdf` : "alejandria-recap-total.pdf";
}

/** Genera el PDF en el navegador y lo descarga. */
export function downloadRecapPdf(data: RecapPdfData) {
  const bytes = renderRecapPdf(data);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = recapPdfFilename(data);
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
