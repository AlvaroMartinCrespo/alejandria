import type { Book } from "@/types/book";

/**
 * Libro del año (BOTY, «book of the year»).
 *
 * No hay columna nueva en la base de datos: el año coronado vive como una primera línea
 * `[[boty:2026]]` al inicio de la columna `notes`. El resto de la aplicación nunca la ve:
 * `fromBookRow` la separa (`splitBotyNotes`) y `toRow` / `updateBook` la vuelven a unir
 * (`joinBotyNotes`). En la app el libro lleva `botyYear` y sus `notes` limpias.
 *
 * Reglas (todas puras, para poder probarlas sin React ni Supabase):
 *  - Un único libro por año de lectura.
 *  - Solo se concede, cambia o retira en diciembre, y solo a libros leídos ese mismo año.
 *    Los años anteriores quedan bloqueados.
 *  - Un libro coronado que deja de estar leído o cambia de año pierde la insignia.
 */

const MARKER = /^\[\[boty:(\d{4})\]\]\n?/;

export const BOTY_LABEL = "Libro del año";
/** Mes (1-12) en el que se puede conceder, cambiar o retirar. */
export const BOTY_MONTH = 12;

/** Marcador que identifica a los libros coronados un año (para consultas `like`). */
export function botyMarker(year: number) {
  return `[[boty:${year}]]`;
}

/** Separa el marcador de las notas. Un año fuera de rango se ignora (nota normal). */
export function splitBotyNotes(raw: string | null | undefined): { notes: string; year: number | null } {
  const text = raw ?? "";
  const match = MARKER.exec(text);
  if (!match) return { notes: text, year: null };
  const year = Number(match[1]);
  const notes = text.slice(match[0].length);
  return year >= 1900 && year <= 2100 ? { notes, year } : { notes: text, year: null };
}

/** Une las notas con el marcador (si hay año). Es la inversa de `splitBotyNotes`. */
export function joinBotyNotes(notes: string | null | undefined, year: number | null | undefined) {
  const text = notes ?? "";
  return year ? `${botyMarker(year)}\n${text}` : text;
}

/**
 * Año de la insignia si sigue siendo válida: libro leído y terminado ese mismo año.
 * Si no, `null` (la insignia se pierde sola).
 */
export function validBotyYear(
  year: number | null | undefined,
  status: Book["status"],
  finishedYear: number | null | undefined,
): number | null {
  return year && status === "read" && finishedYear === year ? year : null;
}

/** Quita la insignia a un libro que ya no la merece. Devuelve el mismo objeto si no cambia nada. */
export function reconcileBoty<T extends Pick<Book, "status" | "finishedYear" | "botyYear">>(book: T): T {
  const year = validBotyYear(book.botyYear, book.status, book.finishedYear);
  return year === (book.botyYear ?? null) ? book : { ...book, botyYear: year };
}

/** Libro del año de un año concreto (el primero que cumpla las reglas). */
export function botyOfYear(books: Book[], year: number): Book | undefined {
  return books.find((book) => validBotyYear(book.botyYear, book.status, book.finishedYear) === year);
}

/** Años con libro del año, del más reciente al más antiguo. */
export function botyYears(books: Book[]): number[] {
  const years = new Set<number>();
  for (const book of books) {
    const year = validBotyYear(book.botyYear, book.status, book.finishedYear);
    if (year) years.add(year);
  }
  return [...years].sort((a, b) => b - a);
}

/** `today` es una fecha `YYYY-MM-DD` (ver `todayInZone`). */
export function parseToday(today: string): { year: number; month: number } {
  const [year, month] = today.split("-").map(Number);
  return { year, month };
}

/** ¿Estamos en diciembre? Fuera de él no se puede conceder, cambiar ni retirar. */
export function isBotyWindowOpen(today: string) {
  return parseToday(today).month === BOTY_MONTH;
}

/** Libros entre los que se puede elegir ahora: leídos este año (solo en diciembre). */
export function botyCandidates(books: Book[], today: string): Book[] {
  if (!isBotyWindowOpen(today)) return [];
  const { year } = parseToday(today);
  return books
    .filter((book) => book.status === "read" && book.finishedYear === year)
    .sort((a, b) => (b.finishedMonth ?? 0) - (a.finishedMonth ?? 0) || a.title.localeCompare(b.title, "es"));
}

export type BotyDenied = "closed" | "not-read" | "other-year" | "locked-year";

/**
 * ¿Se puede coronar este libro hoy? Devuelve el año a coronar o el motivo del rechazo.
 */
export function canCrown(
  book: Pick<Book, "status" | "finishedYear">,
  today: string,
): { ok: true; year: number } | { ok: false; reason: BotyDenied } {
  if (!isBotyWindowOpen(today)) return { ok: false, reason: "closed" };
  if (book.status !== "read" || !book.finishedYear) return { ok: false, reason: "not-read" };
  if (book.finishedYear !== parseToday(today).year) return { ok: false, reason: "other-year" };
  return { ok: true, year: book.finishedYear };
}

/** ¿Se puede retirar la insignia de este año hoy? Solo en diciembre y solo la del año en curso. */
export function canUncrown(year: number, today: string) {
  return isBotyWindowOpen(today) && parseToday(today).year === year;
}

export const BOTY_DENIED_MESSAGES: Record<BotyDenied, string> = {
  closed: "El libro del año solo se elige en diciembre.",
  "not-read": "Solo un libro leído puede ser el libro del año.",
  "other-year": "Solo se puede coronar un libro leído este año.",
  "locked-year": "Los años anteriores están bloqueados.",
};

/**
 * Aplica una coronación a una lista: el libro `id` recibe la insignia de `year` (o la pierde
 * con `null`) y cualquier otro libro con ese mismo año la pierde. Devuelve la misma lista si no cambia.
 */
export function applyBoty(books: Book[], id: string, year: number | null): Book[] {
  let changed = false;
  const next = books.map((book) => {
    if (book.$id === id) {
      if ((book.botyYear ?? null) === year) return book;
      changed = true;
      return { ...book, botyYear: year };
    }
    if (year && book.botyYear === year) {
      changed = true;
      return { ...book, botyYear: null };
    }
    return book;
  });
  return changed ? next : books;
}

/**
 * Fusiona los libros de una copia con los actuales (modo local). El libro del año de la copia
 * sustituye al que hubiera ese año. Si la copia no trae insignia para un libro que ya existe
 * (p. ej. una copia anterior a esta función), conserva la suya mientras siga siendo válida.
 */
export function mergeRestoredBooks(current: Book[], incoming: Book[]): Book[] {
  const key = (book: Book) => book.googleBooksId || book.$id;
  const existing = new Map(current.map((book) => [key(book), book]));
  const crowned = new Map<number, string>(); // año → id del libro coronado en la copia
  for (const book of incoming) {
    const year = validBotyYear(book.botyYear, book.status, book.finishedYear);
    if (year) crowned.set(year, book.$id);
  }
  const merged = new Map(existing);
  for (const book of incoming) {
    let year = validBotyYear(book.botyYear, book.status, book.finishedYear);
    if (!year) {
      const old = existing.get(key(book));
      const kept = old ? validBotyYear(old.botyYear, book.status, book.finishedYear) : null;
      if (kept && !crowned.has(kept)) year = kept;
    }
    merged.set(key(book), { ...book, botyYear: year });
  }
  return Array.from(merged.values()).map((book) =>
    book.botyYear && crowned.has(book.botyYear) && crowned.get(book.botyYear) !== book.$id
      ? { ...book, botyYear: null }
      : book);
}
