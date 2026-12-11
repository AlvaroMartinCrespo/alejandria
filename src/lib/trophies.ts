import { addDays, pagesReadInYear, progressDelta, streaks } from "@/lib/reading-activity";
import type { ReadingLogEntry } from "@/types/activity";
import type { Book } from "@/types/book";

/** Familia del desafio anual; determina su objetivo, icono y color. */
export type TrophyFamily = "books" | "streak" | "authors" | "pages" | "months" | "long" | "monumental" | "new-authors";

/** Objetivo anual con identificador estable para recordar los avisos vistos. */
export interface Trophy {
  /** Identificador independiente del ano. */
  id: string;
  /** Familia visual y metrica del desafio. */
  family: TrophyFamily;
  /** Nombre del nivel. */
  name: string;
  /** Objetivo legible. */
  description: string;
  /** Cantidad necesaria para obtenerlo. */
  target: number;
}

/** Trofeo calculado exclusivamente con los datos de su ano. */
export interface AnnualTrophy extends Trophy {
  /** Ano al que pertenece el progreso. */
  year: number;
  /** Progreso real, que puede superar el objetivo. */
  progress: number;
  /** Indica si el objetivo se ha alcanzado. */
  earned: boolean;
}

/** Crea niveles con identificadores estables; singularUnit es la unidad para objetivos de uno. */
function levels(family: TrophyFamily, targets: number[], names: string[], unit: string, singularUnit = unit): Trophy[] {
  return targets.map((target, index) => ({
    id: `${family}-${target}`, family, target, name: names[index],
    description: `${target.toLocaleString("es")} ${target === 1 ? singularUnit : unit}`,
  }));
}

/** Los 29 objetivos acordados; todos se reinician cada ano. */
export const TROPHIES: Trophy[] = [
  ...levels("books", [3, 5, 10, 15, 25], ["Primeras lecturas", "Buen comienzo", "Doble cifra", "Biblioteca en marcha", "Gran año lector"], "libros terminados"),
  ...levels("streak", [3, 7, 10, 15, 25], ["La chispa", "Una semana", "Ritmo constante", "Sin perder el hilo", "Llama imparable"], "días seguidos leyendo"),
  ...levels("authors", [3, 5, 10, 15], ["Varias voces", "Nuevas miradas", "Diez voces", "Horizonte literario"], "autores distintos leídos"),
  ...levels("pages", [2500, 5000, 10000, 15000], ["Miles de páginas", "Un largo viaje", "Diez mil historias", "Océano de páginas"], "páginas leídas"),
  ...levels("months", [3, 6, 9, 12], ["Un trimestre", "Medio año", "Tres estaciones", "Todo el año"], "meses con lectura"),
  ...levels("long", [1, 3, 5], ["Lectura de largo recorrido", "Tres grandes viajes", "Cinco grandes viajes"], "libros terminados de 750 páginas o más", "libro terminado de 750 páginas o más"),
  ...levels("monumental", [1], ["Lectura monumental"], "libro terminado de 1.000 páginas o más"),
  ...levels("new-authors", [1, 3, 5], ["Primer encuentro", "Tres descubrimientos", "Explorador de voces"], "autores nuevos para ti", "autor nuevo para ti"),
];

/** Normaliza nombres sin confundir autores cuyos acentos son distintos. */
function authorKey(author: string): string {
  return author.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase("es");
}

/** Autores conocidos, sin duplicados ni nombres vacios o de reserva. */
function authorsOf(books: Book[]): Set<string> {
  return new Set(books.flatMap((book) => book.authors).map(authorKey)
    .filter((author) => author && author !== "autor desconocido" && author !== "unknown author"));
}

/** Comprueba el formato y la fecha real, incluidos los anos bisiestos. */
function validDay(day: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && addDays(day, 0) === day;
}

/** Calcula los 29 trofeos de un ano; las correcciones de datos recalculan los logros. */
export function annualTrophies(books: Book[], activity: ReadingLogEntry[], marks: string[], year: number): AnnualTrophy[] {
  const completed = books.filter((book) => book.status === "read" && book.finishedYear === year);
  const existing = new Set(books.map((book) => book.$id));
  const knownActivity = activity.filter((entry) => existing.has(entry.bookId) && validDay(entry.day));
  const inYear = (day: string) => validDay(day) && day.startsWith(`${year}-`);
  const days = [...new Set([
    ...knownActivity.filter((entry) => inYear(entry.day) &&
      (progressDelta(entry) > 0 || entry.events.includes("started") || entry.events.includes("finished")))
      .map((entry) => entry.day),
    ...marks.filter(inYear),
  ])];
  const authors = authorsOf(completed);
  const previousAuthors = authorsOf(books.filter((book) => book.status === "read" && book.finishedYear != null && book.finishedYear < year));
  const progress: Record<TrophyFamily, number> = {
    books: completed.length,
    streak: streaks(days, `${year}-12-31`).longest,
    authors: authors.size,
    pages: pagesReadInYear(books, knownActivity, year),
    months: new Set(days.map((day) => day.slice(0, 7))).size,
    long: completed.filter((book) => (book.pageCount ?? 0) >= 750).length,
    monumental: completed.filter((book) => (book.pageCount ?? 0) >= 1000).length,
    "new-authors": [...authors].filter((author) => !previousAuthors.has(author)).length,
  };
  return TROPHIES.map((trophy) => ({ ...trophy, year, progress: progress[trophy.family], earned: progress[trophy.family] >= trophy.target }));
}

/** Anos con lecturas o actividad; no atribuye libros sin fecha a ningun ano. */
export function trophyYears(books: Book[], activity: ReadingLogEntry[], marks: string[]): number[] {
  const existing = new Set(books.map((book) => book.$id));
  const years = new Set(books.filter((book) => book.status === "read" && book.finishedYear != null).map((book) => book.finishedYear!));
  for (const day of [...activity.filter((entry) => existing.has(entry.bookId)).map((entry) => entry.day), ...marks]) {
    if (validDay(day)) years.add(Number(day.slice(0, 4)));
  }
  return [...years].sort((first, second) => second - first);
}

/** Mejor resultado anual, incluyendo todos los anos empatados; null si no hay logros. */
export function bestTrophyYears(books: Book[], activity: ReadingLogEntry[], marks: string[]): { years: number[]; count: number } | null {
  const results = trophyYears(books, activity, marks).map((year) => ({ year, count: annualTrophies(books, activity, marks, year).filter((trophy) => trophy.earned).length }));
  const count = Math.max(0, ...results.map((result) => result.count));
  return count ? { years: results.filter((result) => result.count === count).map((result) => result.year), count } : null;
}

/** Estado local por ano para evitar repetir avisos; nunca se guarda en la base de datos. */
export interface TrophyNoticeState {
  /** Trofeos ya detectados, aunque despues se corrijan los datos. */
  seen: string[];
  /** Avisos pendientes con su instante de deteccion en milisegundos. */
  pending: { id: string; at: number }[];
}

/** Tres dias de vigencia para que un logro no deje ocupado Inicio indefinidamente. */
export const TROPHY_NOTICE_TTL = 3 * 24 * 60 * 60 * 1000;

/** Trofeos con aviso vigente en el instante indicado; excluye caducados, futuros y logros retirados. */
export function visibleTrophyNotices(state: TrophyNoticeState | null, trophies: AnnualTrophy[], now: number): AnnualTrophy[] {
  if (!state) return [];
  const ids = new Set(state.pending.filter((notice) => notice.at <= now && now - notice.at < TROPHY_NOTICE_TTL).map((notice) => notice.id));
  return trophies.filter((trophy) => trophy.earned && ids.has(trophy.id));
}

/** Lee un estado local validado; null significa primera visita o almacenamiento corrupto. */
export function parseTrophyNoticeState(raw: string | null): TrophyNoticeState | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as TrophyNoticeState;
    const ids = new Set(TROPHIES.map((trophy) => trophy.id));
    if (!value || !Array.isArray(value.seen) || !Array.isArray(value.pending) ||
      !value.seen.every((id) => typeof id === "string" && ids.has(id)) ||
      !value.pending.every((notice) => notice && ids.has(notice.id) && Number.isFinite(notice.at))) return null;
    return { seen: [...new Set(value.seen)], pending: value.pending };
  } catch {
    return null;
  }
}

/** Detecta nuevos logros, descarta avisos caducados y evita anunciar el historial inicial. */
export function updateTrophyNotices(state: TrophyNoticeState | null, trophies: AnnualTrophy[], now: number): TrophyNoticeState {
  const earned = trophies.filter((trophy) => trophy.earned).map((trophy) => trophy.id);
  if (!state) return { seen: earned, pending: [] };
  const seen = new Set(state.seen);
  const pending = state.pending.filter((notice) => earned.includes(notice.id) && notice.at <= now && now - notice.at < TROPHY_NOTICE_TTL);
  for (const id of earned) {
    if (!seen.has(id)) pending.push({ id, at: now });
    seen.add(id);
  }
  return { seen: [...seen], pending };
}