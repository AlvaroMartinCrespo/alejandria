import type { ReadingLogEntry } from "@/types/activity";
import type { Anime } from "@/types/anime";

/** Estados mutuamente excluyentes dentro del recorrido de lectura. */
export type BookStatus = "to_read" | "reading" | "read" | "dropped";

/**
 * Modelo de un libro, tal y como lo utiliza la aplicación.
 * Coincide con la tabla de la Fase 1 del roadmap.
 */
export interface Book {
  $id: string; // ID estable, compatible con copias históricas de Appwrite
  googleBooksId: string;
  title: string;
  authors: string[];
  coverUrl: string | null;
  publishedYear: number | null;
  pageCount: number | null;
  synopsis: string;
  status: BookStatus;
  favorite: boolean;
  order: number | null; // posición manual, solo relevante en status "to_read"
  collectionId: string | null;
  rating: number | null; // 0-10
  finishedYear: number | null; // año en que se terminó de leer
  finishedMonth: number | null; // mes (1-12) en que se terminó de leer
  addedAt: string; // ISO date
  progress: number; // porcentaje leído, de 0 a 100
  notes?: string; // notas personales opcionales
  /**
   * Año en que este libro es el «libro del año» (BOTY), o null. Sin columna propia: en la base de
   * datos viaja como primera línea de `notes` (ver `src/lib/boty.ts`). Solo es válido si el libro está
   * leído y `finishedYear` coincide; si no, se pierde automáticamente.
   */
  botyYear: number | null;
  /** Marcas de tiempo de la base de datos (ISO). Solo informativas: se exportan pero no se restauran. */
  createdAt?: string;
  updatedAt?: string;
}

export interface Collection {
  $id: string;
  name: string;
  order: number;
  /** Solo informativo: se exporta pero no se restaura. */
  createdAt?: string;
}

export interface LibraryBackup {
  format: "alejandria-library-backup";
  version: 1 | 2 | 3 | 4 | 5;
  exportedAt: string;
  /** Solo en copias v5: aplicación y versión del esquema que generó el archivo. */
  app?: "alejandria";
  bookCount: number;
  /** Solo en copias v3 recientes; informativos, la restauración no depende de ellos. */
  collectionCount?: number;
  animeCount?: number;
  /** Solo en copias v4; informativo. */
  activityCount?: number;
  /** Solo en copias v5; informativo. */
  markCount?: number;
  /**
   * Solo en copias v5. Conjuntos de datos que NO se pudieron cargar al crear la copia
   * (p. ej. `["activity"]`): la copia está incompleta en esos apartados.
   */
  omitted?: string[];
  books: Book[];
  collections?: Collection[];
  /** Solo en copias v3. Las copias v1/v2 no lo traen. */
  anime?: Anime[];
  /** Solo en copias v4: historial del calendario de lectura. */
  activity?: ReadingLogEntry[];
  /** Solo en copias v4: días marcados a mano como «he leído» (sin libro). */
  marks?: string[];
}

/**
 * Forma de un resultado de búsqueda de la API de Google Books,
 * ya normalizado a los campos que nos interesan.
 */
export interface GoogleBookResult {
  googleBooksId: string;
  title: string;
  authors: string[];
  coverUrl: string | null;
  publishedYear: number | null;
  pageCount: number | null;
  synopsis: string;
}
