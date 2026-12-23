"use client";

import {
  createContext,
  startTransition,
  useContext,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { parseActivityBackup, parseMarksBackup } from "@/lib/activity-validation";
import { googleResultToBook, normalizeBook } from "@/lib/book-utils";
import { parseBookBackup } from "@/lib/book-validation";
import { BOTY_DENIED_MESSAGES, applyBoty, canCrown, canUncrown, isBotyWindowOpen, mergeRestoredBooks, reconcileBoty } from "@/lib/boty";
import { applyIncoming, describeChange, todayInZone } from "@/lib/reading-activity";
import { applyChanges, sameContent, type ChangeEvent } from "@/lib/realtime-events";
import { fromBookRow, fromCollectionRow, type BookRow, type CollectionRow } from "@/lib/row-mappers";
import { isTypingInField, sameData, useLiveRefresh } from "@/lib/use-live-refresh";
import { useRealtimeSync, type RealtimeStatus } from "@/lib/use-realtime-sync";
import type { ReadingLogEntry } from "@/types/activity";
import type { Book, BookStatus, Collection, GoogleBookResult } from "@/types/book";

const STORAGE_KEY = "alejandria-v1";
const COLLECTIONS_STORAGE_KEY = "alejandria-collections-v1";
const ACTIVITY_STORAGE_KEY = "alejandria-activity-v1";
const MARKS_STORAGE_KEY = "alejandria-marks-v1";
const LEGACY_STORAGE_KEY = "mi-biblioteca-v1";
/** Tope de eventos de tiempo real en cola mientras se edita; por encima se hace un refetch completo. */
const MAX_QUEUED_EVENTS = 300;

type BookChanges = Partial<Omit<Book, "$id" | "googleBooksId" | "addedAt">>;

interface LibraryContextValue {
  books: Book[];
  collections: Collection[];
  /** Historial de lectura (una entrada por libro y día). */
  activity: ReadingLogEntry[];
  /** Días marcados a mano como «he leído» (sin libro), YYYY-MM-DD. Cuentan para la racha. */
  markedDays: string[];
  /**
   * Apartados del historial que no se pudieron cargar del servidor (`"activity"`, `"marks"`).
   * Mientras no esté vacío, las listas `activity` / `markedDays` están incompletas.
   */
  historyMissing: Array<"activity" | "marks">;
  markDays: (days: string[]) => Promise<void>;
  unmarkDays: (days: string[]) => Promise<void>;
  /** Vuelve a pedir el historial al servidor (en modo local no hace nada). */
  refreshActivity: () => Promise<void>;
  loading: boolean;
  editing: boolean;
  editorChecked: boolean;
  editorConfigured: boolean;
  storageMode: "supabase" | "local";
  /** Estado del canal de tiempo real (`off` en modo local o sin variables `NEXT_PUBLIC_*`). */
  realtime: RealtimeStatus;
  notice: { type: "success" | "error"; message: string } | null;
  clearNotice: () => void;
  showNotice: (type: "success" | "error", message: string) => void;
  unlock: (password: string) => Promise<void>;
  lock: () => Promise<void>;
  addBook: (result: GoogleBookResult) => Promise<Book>;
  updateBook: (id: string, changes: BookChanges) => Promise<void>;
  setStatus: (id: string, status: BookStatus) => Promise<void>;
  toggleFavorite: (id: string) => Promise<void>;
  /**
   * Corona (`year`) o retira (`null`) el libro del año. Solo en diciembre y solo para libros leídos ese
   * mismo año; el libro que lo tuviera ese año lo pierde (un único libro por año).
   */
  setBookOfTheYear: (id: string, year: number | null) => Promise<void>;
  removeBook: (id: string) => Promise<void>;
  createCollection: (name: string) => Promise<void>;
  renameCollection: (id: string, name: string) => Promise<void>;
  deleteCollection: (id: string) => Promise<void>;
  moveCollection: (id: string, direction: "up" | "down") => Promise<void>;
  moveBook: (bookId: string, collectionId: string | null, index: number) => Promise<void>;
  restoreBackup: (value: unknown) => Promise<void>;
}

const LibraryContext = createContext<LibraryContextValue | null>(null);

export function LibraryProvider({ children }: { children: ReactNode }) {
  const [books, setBooks] = useState<Book[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [activity, setActivity] = useState<ReadingLogEntry[]>([]);
  const [markedDays, setMarkedDays] = useState<string[]>([]);
  const [historyMissing, setHistoryMissing] = useState<Array<"activity" | "marks">>([]);
  const [loading, setLoading] = useState(true);
  // Copia síncrona de `books`: el autosave dispara varios guardados seguidos y el
  // cierre de `updateBook` podría ver un progreso anterior al real.
  const booksRef = useRef<Book[]>([]);
  // Escrituras en vuelo y contador de cambios: el refresco periódico se omite (o se descarta)
  // si hay un guardado en curso, para no pisar con datos viejos un cambio recién hecho.
  const inflightWritesRef = useRef(0);
  const writeEpochRef = useRef(0);
  // Eventos de tiempo real pendientes de aplicar en bloque (el reordenado genera N UPDATE).
  const eventQueueRef = useRef<Array<{ table: string; event: ChangeEvent }>>([]);
  const eventTimerRef = useRef<number | null>(null);
  const activityTimerRef = useRef<number | null>(null);
  const activityPendingRef = useRef(false);
  const lastRemoteNoticeRef = useRef(0);
  const [editing, setEditing] = useState(false);
  const [editorChecked, setEditorChecked] = useState(false);
  const [editorConfigured, setEditorConfigured] = useState(false);
  const [storageMode, setStorageMode] = useState<"supabase" | "local">("local");
  const [notice, setNotice] = useState<LibraryContextValue["notice"]>(null);

  useEffect(() => {
    booksRef.current = books;
  }, [books]);

  /** `fetch` para escrituras (POST/PATCH/DELETE): lo registra para que el refresco no choque con ello. */
  function mutate(input: string, init?: RequestInit) {
    inflightWritesRef.current += 1;
    writeEpochRef.current += 1;
    return fetch(input, init).finally(() => {
      inflightWritesRef.current -= 1;
      writeEpochRef.current += 1;
      if (inflightWritesRef.current === 0) settle();
    });
  }

  function showNotice(type: "success" | "error", message: string) {
    setNotice({ type, message });
    window.setTimeout(() => setNotice(null), 3500);
  }

  const loadLibrary = useEffectEvent(async () => {
    // Ambos viajes salen a la vez; si los libros fallan, se cae al modo local sin esperar al historial.
    const historyPromise = fetchActivity();
    try {
      const response = await fetch("/api/books", { cache: "no-store" });
      if (!response.ok) throw new Error("Supabase no está configurado");
      const data = (await response.json()) as { books: Book[]; collections: Collection[] };
      // El historial es opcional: si falta la migración, la app sigue funcionando.
      const history = await historyPromise;
      startTransition(() => {
        setBooks(data.books.map(normalizeBook));
        setCollections(data.collections);
        setActivity(history?.entries ?? []);
        setMarkedDays(history?.marks ?? []);
        setHistoryMissing(history?.missing ?? ["activity", "marks"]);
        setStorageMode("supabase");
        setLoading(false);
      });
    } catch {
      const stored = window.localStorage.getItem(STORAGE_KEY) ?? window.localStorage.getItem(LEGACY_STORAGE_KEY);
      let localBooks: Book[] = [];
      let localCollections: Collection[] = [];
      if (stored) {
        try {
          localBooks = (JSON.parse(stored) as Book[]).map(normalizeBook);
        } catch {
          window.localStorage.removeItem(STORAGE_KEY);
          showNotice("error", "La copia local estaba dañada y se ha reiniciado.");
        }
      }
      const storedCollections = window.localStorage.getItem(COLLECTIONS_STORAGE_KEY);
      if (storedCollections) {
        try {
          localCollections = JSON.parse(storedCollections) as Collection[];
        } catch {
          window.localStorage.removeItem(COLLECTIONS_STORAGE_KEY);
          showNotice("error", "Las carpetas locales estaban dañadas y se han reiniciado.");
        }
      }
      let localActivity: ReadingLogEntry[] = [];
      const storedActivity = window.localStorage.getItem(ACTIVITY_STORAGE_KEY);
      if (storedActivity) {
        try {
          localActivity = parseActivityBackup(JSON.parse(storedActivity));
        } catch {
          window.localStorage.removeItem(ACTIVITY_STORAGE_KEY);
          showNotice("error", "El historial de lectura local estaba dañado y se ha reiniciado.");
        }
      }
      let localMarks: string[] = [];
      const storedMarks = window.localStorage.getItem(MARKS_STORAGE_KEY);
      if (storedMarks) {
        try {
          localMarks = parseMarksBackup({ marks: JSON.parse(storedMarks) });
        } catch {
          window.localStorage.removeItem(MARKS_STORAGE_KEY);
        }
      }
      startTransition(() => {
        setBooks(localBooks);
        setCollections(localCollections);
        setActivity(localActivity);
        setMarkedDays(localMarks);
        setStorageMode("local");
        setLoading(false);
      });
      if (stored) window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    }
  });

  async function fetchActivity(): Promise<{
    entries: ReadingLogEntry[];
    marks: string[];
    missing: Array<"activity" | "marks">;
  } | null> {
    try {
      const response = await fetch("/api/activity", { cache: "no-store" });
      if (!response.ok) return null;
      const data = (await response.json()) as { entries: ReadingLogEntry[]; marks?: string[]; marksAvailable?: boolean };
      return {
        entries: data.entries,
        marks: data.marks ?? [],
        missing: data.marksAvailable === false ? ["marks"] : [],
      };
    } catch {
      return null;
    }
  }

  async function refreshActivity() {
    if (storageMode !== "supabase") return;
    const history = await fetchActivity();
    if (history) {
      setActivity(history.entries);
      setMarkedDays(history.marks);
      setHistoryMissing(history.missing);
    }
  }

  /**
   * Opción 0 del plan de tiempo real: vuelve a pedir libros, carpetas e historial y los
   * aplica solo si cambiaron. Se omite con guardados en curso o si se está escribiendo.
   */
  async function refreshLibrary() {
    if (storageMode !== "supabase" || loading) return;
    if (inflightWritesRef.current > 0 || isTypingInField()) return;
    const epoch = writeEpochRef.current;
    try {
      const [response, history] = await Promise.all([
        fetch("/api/books", { cache: "no-store" }),
        fetchActivity(),
      ]);
      if (!response.ok) return;
      const data = (await response.json()) as { books: Book[]; collections: Collection[] };
      // Si durante la petición hubo un cambio propio, esta respuesta puede ser anterior a él.
      if (epoch !== writeEpochRef.current || inflightWritesRef.current > 0 || isTypingInField()) return;
      const nextBooks = data.books.map(normalizeBook);
      startTransition(() => {
        if (!sameData(booksRef.current, nextBooks)) {
          booksRef.current = nextBooks;
          setBooks(nextBooks);
        }
        if (!sameData(collections, data.collections)) setCollections(data.collections);
        if (history) {
          if (!sameData(activity, history.entries)) setActivity(history.entries);
          if (!sameData(markedDays, history.marks)) setMarkedDays(history.marks);
          if (!sameData(historyMissing, history.missing)) setHistoryMissing(history.missing);
        }
      });
    } catch {
      // Sin red: se reintenta en el siguiente ciclo.
    }
  }

  useLiveRefresh(refreshLibrary, storageMode === "supabase" && !loading);

  /** Tiempo real (Fase 4): aplica en bloque los cambios de libros y carpetas hechos desde otro dispositivo. */
  function flushRealtimeEvents() {
    eventTimerRef.current = null;
    if (!eventQueueRef.current.length) return;
    // Con un guardado propio en vuelo o un campo en edición, los eventos esperan en cola
    // y se aplican en `onIdle` (así no se pisa lo que se escribe ni se aplica el eco viejo).
    if (inflightWritesRef.current > 0 || isTypingInField()) return;
    const queued = eventQueueRef.current;
    eventQueueRef.current = [];
    const bookEvents = queued.filter((item) => item.table === "books").map((item) => item.event);
    const collectionEvents = queued.filter((item) => item.table === "collections").map((item) => item.event);

    if (bookEvents.length) {
      const nextBooks = applyChanges<BookRow, Book>(booksRef.current, bookEvents, fromBookRow, normalizeBook);
      // Si el resultado es igual a lo que ya se ve (eco de un cambio propio), no se toca nada.
      if (nextBooks !== booksRef.current && !sameData(nextBooks, booksRef.current)) {
        const foreign = !sameContent(nextBooks, booksRef.current);
        booksRef.current = nextBooks;
        setBooks(nextBooks);
        if (foreign) announceRemoteChange();
      }
      const deleted = new Set(
        bookEvents.filter((event) => event.eventType === "DELETE").map((event) => String(event.old.id)),
      );
      // El historial del libro desaparece con él (`on delete cascade`).
      if (deleted.size) setActivity((current) => current.filter((entry) => !deleted.has(entry.bookId)));
    }
    if (collectionEvents.length) {
      setCollections((current) => {
        const next = applyChanges<CollectionRow, Collection>(current, collectionEvents, fromCollectionRow);
        return sameData(next, current) ? current : next;
      });
      const deleted = new Set(
        collectionEvents.filter((event) => event.eventType === "DELETE").map((event) => String(event.old.id)),
      );
      if (deleted.size) {
        const detached = booksRef.current.map((book) =>
          book.collectionId && deleted.has(book.collectionId) ? { ...book, collectionId: null } : book);
        booksRef.current = detached;
        setBooks(detached);
      }
    }
  }

  /** Aviso discreto (como mucho cada 15 s) cuando llega un cambio hecho desde otro dispositivo. */
  function announceRemoteChange() {
    const now = Date.now();
    if (now - lastRemoteNoticeRef.current < 15_000) return;
    lastRemoteNoticeRef.current = now;
    showNotice("success", "Actualizado desde otro dispositivo.");
  }

  function flushActivity() {
    if (!activityPendingRef.current || inflightWritesRef.current > 0) return;
    activityPendingRef.current = false;
    void refreshActivity();
  }

  function handleRealtime(table: string, event: ChangeEvent) {
    if (table === "reading_log" || table === "reading_marks") {
      // El servidor calcula el historial: no se mapea evento a evento, se vuelve a pedir.
      if (activityTimerRef.current) window.clearTimeout(activityTimerRef.current);
      activityPendingRef.current = true;
      activityTimerRef.current = window.setTimeout(() => {
        activityTimerRef.current = null;
        flushActivity();
      }, 500);
      return;
    }
    eventQueueRef.current.push({ table, event });
    if (eventQueueRef.current.length > MAX_QUEUED_EVENTS) {
      eventQueueRef.current = [];
      markDirty(); // demasiados eventos acumulados: más barato volver a pedirlo todo
      return;
    }
    if (!eventTimerRef.current) eventTimerRef.current = window.setTimeout(flushRealtimeEvents, 150);
  }

  const { status: realtime, markDirty, settle } = useRealtimeSync({
    enabled: storageMode === "supabase" && !loading,
    channel: "alejandria-library",
    tables: ["books", "collections", "reading_log", "reading_marks"],
    onChange: handleRealtime,
    onIdle: () => {
      flushRealtimeEvents();
      flushActivity();
    },
    resync: refreshLibrary,
    isBusy: () => inflightWritesRef.current > 0 || isTypingInField(),
  });

  useEffect(() => () => {
    if (eventTimerRef.current) window.clearTimeout(eventTimerRef.current);
    if (activityTimerRef.current) window.clearTimeout(activityTimerRef.current);
  }, []);

  async function changeMarks(add: string[], remove: string[]) {
    requireEditing();
    const previous = markedDays;
    const removed = new Set(remove);
    setMarkedDays((current) => Array.from(new Set([...current.filter((day) => !removed.has(day)), ...add])).sort());
    if (storageMode !== "supabase") return;
    const response = await mutate("/api/activity/marks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ add, remove }),
    });
    if (!response.ok) {
      setMarkedDays(previous);
      showNotice("error", "No se pudieron guardar los días. ¿Está aplicada la migración de días marcados?");
      throw new Error("No se pudieron guardar los días.");
    }
  }

  const markDays = (days: string[]) => changeMarks(days, []);
  const unmarkDays = (days: string[]) => changeMarks([], days);

  const loadEditorSession = useEffectEvent(async () => {
    try {
      const response = await fetch("/api/auth/session", { cache: "no-store" });
      if (!response.ok) return;
      const session = await response.json() as { editing: boolean; configured: boolean };
      setEditing(session.editing);
      setEditorConfigured(session.configured);
    } catch {
      setEditing(false);
    } finally {
      setEditorChecked(true);
    }
  });

  useEffect(() => {
    void loadLibrary();
    void loadEditorSession();
  }, []);

  useEffect(() => {
    if (!loading && storageMode === "local") {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(books));
    }
  }, [books, loading, storageMode]);

  useEffect(() => {
    if (!loading && storageMode === "local") {
      window.localStorage.setItem(COLLECTIONS_STORAGE_KEY, JSON.stringify(collections));
    }
  }, [collections, loading, storageMode]);

  useEffect(() => {
    if (!loading && storageMode === "local") {
      window.localStorage.setItem(ACTIVITY_STORAGE_KEY, JSON.stringify(activity));
    }
  }, [activity, loading, storageMode]);

  useEffect(() => {
    if (!loading && storageMode === "local") {
      window.localStorage.setItem(MARKS_STORAGE_KEY, JSON.stringify(markedDays));
    }
  }, [markedDays, loading, storageMode]);

  async function addBook(result: GoogleBookResult) {
    requireEditing();
    if (books.some((book) => book.googleBooksId === result.googleBooksId)) {
      throw new Error("Este libro ya está en tu biblioteca.");
    }

    if (storageMode === "supabase") {
      const response = await mutate("/api/books", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(result),
      });
      if (!response.ok) throw new Error("No se pudo guardar el libro.");
      const book = normalizeBook((await response.json()) as Book);
      // El evento de tiempo real del propio INSERT puede llegar antes que esta respuesta.
      setBooks((current) =>
        current.some((item) => item.$id === book.$id)
          ? current.map((item) => (item.$id === book.$id ? book : item))
          : [...current, book]);
      showNotice("success", "Libro añadido a Quiero leer.");
      return book;
    }

    const book = googleResultToBook(result, crypto.randomUUID());
    setBooks((current) => [...current, book]);
    showNotice("success", "Libro añadido a Quiero leer.");
    return book;
  }

  async function updateBook(id: string, changes: BookChanges) {
    requireEditing();
    const previous = booksRef.current;
    const before = previous.find((book) => book.$id === id);
    // Si el libro deja de estar leído o cambia de año, pierde el libro del año (como en el servidor).
    booksRef.current = previous.map((book) => (book.$id === id ? reconcileBoty({ ...book, ...changes }) : book));
    setBooks(booksRef.current);

    // Mismo criterio que el servidor (`describeChange`): en modo local es la única fuente
    // del historial; en modo Supabase es una actualización optimista que luego se refresca.
    const change = before ? describeChange(before, changes) : null;
    if (change) {
      const day = todayInZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
      setActivity((current) =>
        applyIncoming(current, { bookId: id, day, events: change.events, progressFrom: change.from, progressTo: change.to }),
      );
    }

    if (storageMode === "supabase") {
      const response = await mutate(`/api/books/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(changes),
      });
      if (!response.ok) {
        booksRef.current = previous;
        setBooks(previous);
        void refreshActivity();
        showNotice("error", "No se pudo guardar el cambio. Se restauró el valor anterior.");
        throw new Error("No se pudo actualizar el libro.");
      }
    }
  }

  async function setStatus(id: string, status: BookStatus) {
    // «Dropped» también guarda el año en que se abandonó para el archivo y las stats,
    // pero no el mes: no es una lectura terminada.
    const changes: BookChanges = {
      status,
      finishedYear: status === "read" || status === "dropped" ? new Date().getFullYear() : null,
      finishedMonth: status === "read" ? new Date().getMonth() + 1 : null,
      order: status === "to_read" ? Date.now() : null,
      collectionId: null,
    };

    await updateBook(id, changes);
  }

  async function toggleFavorite(id: string) {
    const book = books.find((item) => item.$id === id);
    if (!book) return;
    await updateBook(id, { favorite: !book.favorite });
  }

  async function setBookOfTheYear(id: string, year: number | null) {
    requireEditing();
    const book = booksRef.current.find((item) => item.$id === id);
    if (!book) return;
    const today = todayInZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
    let denied: string | null = null;
    if (year === null) {
      if (book.botyYear && !canUncrown(book.botyYear, today)) {
        denied = BOTY_DENIED_MESSAGES[isBotyWindowOpen(today) ? "locked-year" : "closed"];
      }
    } else {
      const verdict = canCrown(book, today);
      if (!verdict.ok) denied = BOTY_DENIED_MESSAGES[verdict.reason];
      else if (verdict.year !== year) denied = BOTY_DENIED_MESSAGES["other-year"];
    }
    if (denied) {
      showNotice("error", denied);
      throw new Error(denied);
    }

    const previous = booksRef.current;
    booksRef.current = applyBoty(previous, id, year);
    setBooks(booksRef.current);
    if (storageMode === "supabase") {
      const response = await mutate(`/api/books/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ botyYear: year }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null) as { error?: string } | null;
        booksRef.current = previous;
        setBooks(previous);
        showNotice("error", data?.error ?? "No se pudo guardar el libro del año. Se restauró el valor anterior.");
        throw new Error("No se pudo guardar el libro del año.");
      }
    }
    showNotice("success", year ? `«${book.title}» es el libro del año ${year}.` : "Libro del año retirado.");
  }

  async function removeBook(id: string) {
    requireEditing();
    const previous = books;
    const previousActivity = activity;
    setBooks((current) => current.filter((book) => book.$id !== id));
    // El historial del libro desaparece con él (en Supabase lo hace `on delete cascade`).
    setActivity((current) => current.filter((entry) => entry.bookId !== id));
    if (storageMode === "supabase") {
      const response = await mutate(`/api/books/${id}`, { method: "DELETE" });
      if (!response.ok) {
        setBooks(previous);
        setActivity(previousActivity);
        showNotice("error", "No se pudo eliminar el libro.");
        throw new Error("No se pudo eliminar el libro.");
      }
    }
  }

  async function createCollection(name: string) {
    requireEditing();
    const trimmedName = name.trim();
    if (!trimmedName || trimmedName.length > 60) throw new Error("El nombre debe tener entre 1 y 60 caracteres.");
    if (storageMode === "local") {
      setCollections((current) => [...current, { $id: crypto.randomUUID(), name: trimmedName, order: current.length }]);
      return;
    }
    const response = await mutate("/api/collections", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: trimmedName }),
    });
    if (!response.ok) throw new Error("No se pudo crear la carpeta.");
    const collection = (await response.json()) as Collection;
    setCollections((current) =>
      current.some((item) => item.$id === collection.$id)
        ? current.map((item) => (item.$id === collection.$id ? collection : item))
        : [...current, collection]);
  }

  async function renameCollection(id: string, name: string) {
    requireEditing();
    const trimmedName = name.trim();
    if (!trimmedName || trimmedName.length > 60) throw new Error("El nombre debe tener entre 1 y 60 caracteres.");
    const previous = collections;
    setCollections((current) => current.map((collection) => collection.$id === id ? { ...collection, name: trimmedName } : collection));
    if (storageMode === "supabase") {
      const response = await mutate(`/api/collections/${id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: trimmedName }),
      });
      if (!response.ok) {
        setCollections(previous);
        showNotice("error", "No se pudo renombrar la carpeta.");
        throw new Error("No se pudo renombrar la carpeta.");
      }
    }
  }

  async function deleteCollection(id: string) {
    requireEditing();
    const previousBooks = books;
    const previousCollections = collections;
    setCollections((current) => current.filter((collection) => collection.$id !== id));
    setBooks((current) => current.map((book) => book.collectionId === id ? { ...book, collectionId: null } : book));
    if (storageMode === "supabase") {
      const response = await mutate(`/api/collections/${id}`, { method: "DELETE" });
      if (!response.ok) {
        setBooks(previousBooks);
        setCollections(previousCollections);
        showNotice("error", "No se pudo borrar la carpeta.");
        throw new Error("No se pudo borrar la carpeta.");
      }
    }
  }

  async function moveCollection(id: string, direction: "up" | "down") {
    requireEditing();
    const sorted = [...collections].sort((left, right) => left.order - right.order);
    const from = sorted.findIndex((collection) => collection.$id === id);
    const to = from + (direction === "up" ? -1 : 1);
    if (from < 0 || to < 0 || to >= sorted.length) return;
    [sorted[from], sorted[to]] = [sorted[to], sorted[from]];
    const reordered = sorted.map((collection, order) => ({ ...collection, order }));
    const previous = collections;
    setCollections(reordered);
    if (storageMode === "supabase") {
      const responses = await Promise.all(reordered.map((collection) => mutate(`/api/collections/${collection.$id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ order: collection.order }),
      })));
      if (responses.some((response) => !response.ok)) {
        setCollections(previous);
        showNotice("error", "No se pudo reordenar las carpetas.");
        throw new Error("No se pudo reordenar las carpetas.");
      }
    }
  }

  async function moveBook(bookId: string, collectionId: string | null, index: number) {
    requireEditing();
    const movedBook = books.find((book) => book.$id === bookId);
    if (!movedBook || movedBook.status !== "to_read") return;
    const sourceId = movedBook.collectionId;
    const source = books.filter((book) => book.status === "to_read" && book.collectionId === sourceId && book.$id !== bookId)
      .sort((left, right) => (left.order ?? 0) - (right.order ?? 0));
    const destination = sourceId === collectionId
      ? source
      : books.filter((book) => book.status === "to_read" && book.collectionId === collectionId)
        .sort((left, right) => (left.order ?? 0) - (right.order ?? 0));
    destination.splice(Math.max(0, Math.min(index, destination.length)), 0, { ...movedBook, collectionId });
    const changes = new Map<string, { collectionId: string | null; order: number }>();
    if (sourceId !== collectionId) {
      source.forEach((book, order) => changes.set(book.$id, { collectionId: sourceId, order }));
    }
    destination.forEach((book, order) => changes.set(book.$id, { collectionId, order }));
    const previous = books;
    setBooks((current) => current.map((book) => {
      const change = changes.get(book.$id);
      return change ? { ...book, ...change } : book;
    }));
    if (storageMode === "supabase") {
      const response = await mutate("/api/books/reorder", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ moves: Array.from(changes, ([id, change]) => ({ id, ...change })) }),
      });
      if (!response.ok) {
        setBooks(previous);
        showNotice("error", "No se pudo reordenar los libros.");
        throw new Error("No se pudo reordenar los libros.");
      }
    }
  }

  async function restoreBackup(value: unknown) {
    requireEditing();
    const imported = parseBookBackup(value);
    // Las copias v1-v3 no traen historial: `importedActivity` queda vacío.
    const importedActivity = parseActivityBackup(value);
    const importedMarks = parseMarksBackup(value);
    // Copia con solo anime: no hay nada que restaurar en libros.
    if (!imported.books.length && !imported.collections.length) return;

    if (storageMode === "local") {
      // El libro del año de la copia sustituye al que hubiera ese año.
      setBooks((current) => mergeRestoredBooks(current, imported.books));
      setCollections((current) => {
        const merged = new Map(current.map((collection) => [collection.$id, collection]));
        imported.collections.forEach((collection) => merged.set(collection.$id, collection));
        return Array.from(merged.values());
      });
      if (importedActivity.length) {
        setActivity((current) => {
          const merged = new Map(current.map((entry) => [`${entry.bookId}|${entry.day}`, entry]));
          importedActivity.forEach((entry) => merged.set(`${entry.bookId}|${entry.day}`, entry));
          return Array.from(merged.values());
        });
      }
      if (importedMarks.length) {
        setMarkedDays((current) => Array.from(new Set([...current, ...importedMarks])).sort());
      }
      showNotice("success", `${imported.books.length} libros restaurados.`);
      return;
    }

    try {
      const importedResponse = await mutate("/api/books/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ format: "alejandria-library-backup", version: 2, books: imported.books, collections: imported.collections }),
      });
      if (!importedResponse.ok) throw new Error();
      // Va después de los libros: el historial depende de que existan.
      if (importedActivity.length || importedMarks.length) {
        const activityResponse = await mutate("/api/activity/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ activity: importedActivity, marks: importedMarks }),
        });
        if (!activityResponse.ok) throw new Error();
      }
      const refreshed = await fetch("/api/books", { cache: "no-store" });
      const data = (await refreshed.json()) as { books: Book[]; collections: Collection[] };
      setBooks(data.books.map(normalizeBook));
      setCollections(data.collections);
      const history = await fetchActivity();
      if (history) {
        setActivity(history.entries);
        setMarkedDays(history.marks);
        setHistoryMissing(history.missing);
      }
      showNotice("success", `${imported.books.length} libros restaurados en Supabase.`);
    } catch {
      showNotice("error", "La restauración quedó incompleta. Revisa Supabase e inténtalo de nuevo.");
      throw new Error("No se pudo completar la restauración.");
    }
  }

  function requireEditing() {
    if (editing) return;
    showNotice("error", "La edición está bloqueada.");
    throw new Error("La edición está bloqueada.");
  }

  async function unlock(password: string) {
    const response = await fetch("/api/auth/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    const data = await response.json().catch(() => null) as { error?: string } | null;
    if (!response.ok) throw new Error(data?.error ?? "No se pudo desbloquear la edición.");
    setEditing(true);
  }

  async function lock() {
    await fetch("/api/auth/session", { method: "DELETE" });
    setEditing(false);
  }

  return (
    <LibraryContext.Provider
      value={{
        books,
        collections,
        activity,
        markedDays,
        historyMissing,
        markDays,
        unmarkDays,
        refreshActivity,
        loading,
        editing,
        editorChecked,
        editorConfigured,
        storageMode,
        realtime,
        notice,
        clearNotice: () => setNotice(null),
        showNotice,
        unlock,
        lock,
        addBook,
        updateBook,
        setStatus,
        toggleFavorite,
        setBookOfTheYear,
        removeBook,
        createCollection,
        renameCollection,
        deleteCollection,
        moveCollection,
        moveBook,
        restoreBackup,
      }}
    >
      {children}
    </LibraryContext.Provider>
  );
}

export function useLibrary() {
  const value = useContext(LibraryContext);
  if (!value) throw new Error("useLibrary debe usarse dentro de LibraryProvider");
  return value;
}