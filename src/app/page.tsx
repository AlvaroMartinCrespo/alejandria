"use client";

import Link from "next/link";
import { CalendarDays, Check, ChevronDown, FolderPlus, MoreHorizontal, Undo2 } from "lucide-react";
import { DndContext, DragEndEvent, DragOverlay, PointerSensor, TouchSensor, closestCorners, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { useEffect, useState, useSyncExternalStore } from "react";
import { BookCover } from "@/components/book-cover";
import { BookRow } from "@/components/book-row";
import { useLibrary } from "@/components/library-provider";
import { LibrarySkeleton } from "@/components/library-skeleton";
import { ProgressEditor } from "@/components/progress-editor";
import { BOTY_LABEL, botyOfYear, isBotyWindowOpen, parseToday } from "@/lib/boty";
import { toneStyle, useCoverTone } from "@/lib/cover-tone";
import { todayInZone } from "@/lib/reading-activity";
import { getDailyQuote } from "@/lib/quotes";
import type { Book } from "@/types/book";

export default function Home() {
  const { books, collections, createCollection, deleteCollection, editing, loading, moveBook, moveCollection, renameCollection, setStatus } = useLibrary();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [newCollectionName, setNewCollectionName] = useState("");
  const [showNewCollection, setShowNewCollection] = useState(false);
  const [openCollections, setOpenCollections] = useState<Record<string, boolean>>({ unclassified: true });
  const [surpriseId, setSurpriseId] = useState<string | null>(null);
  // La fecha solo se conoce en el cliente; en el servidor queda vacía (sin desajustes de hidratación).
  const today = useSyncExternalStore(
    () => () => undefined,
    () => todayInZone(Intl.DateTimeFormat().resolvedOptions().timeZone),
    () => "",
  );
  const botyYear = today && isBotyWindowOpen(today) ? parseToday(today).year : null;
  const botyPending = botyYear !== null && !botyOfYear(books, botyYear);
  const readingList = books.filter((book) => book.status === "reading");
  const toRead = books
    .filter((book) => book.status === "to_read")
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const read = books.filter((book) => book.status === "read");
  // Últimos 10 libros añadidos (solo para recordar cuáles fueron), del más nuevo al más antiguo.
  // Al añadir uno nuevo, el más antiguo sale de esta lista (el libro sigue en la biblioteca).
  const recentlyAdded = [...books]
    .sort((a, b) => (new Date(b.addedAt).getTime() || 0) - (new Date(a.addedAt).getTime() || 0))
    .slice(0, 10);
  const surprise = toRead.find((book) => book.$id === surpriseId);
  const quote = getDailyQuote();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
  );

  useEffect(() => {
    const stored = window.localStorage.getItem("alejandria-open-collections-v1");
    if (stored) setOpenCollections(JSON.parse(stored) as Record<string, boolean>);
  }, []);

  function setCollectionOpen(id: string, open: boolean) {
    setOpenCollections((current) => {
      const next = { ...current, [id]: open };
      window.localStorage.setItem("alejandria-open-collections-v1", JSON.stringify(next));
      return next;
    });
  }

  function booksInCollection(collectionId: string | null) {
    return toRead.filter((book) => book.collectionId === collectionId);
  }

  function handleDragEnd(event: DragEndEvent) {
    const bookId = String(event.active.id);
    const overId = event.over ? String(event.over.id) : null;
    setActiveId(null);
    if (!overId) return;
    if (overId.startsWith("collection:")) {
      const collectionId = overId.slice("collection:".length) || null;
      void moveBook(bookId, collectionId, booksInCollection(collectionId).length);
      return;
    }
    const target = toRead.find((book) => book.$id === overId);
    if (!target) return;
    const index = booksInCollection(target.collectionId).findIndex((book) => book.$id === target.$id);
    void moveBook(bookId, target.collectionId, index);
  }

  if (loading) {
    return <LibrarySkeleton />;
  }

  return (
    <>
      <section className="page-heading quote-heading">
        <blockquote>
          <p>“{quote.text}”</p>
          <cite>{quote.author}</cite>
        </blockquote>
      </section>

      {botyPending && (
        <Link href="/estadisticas?tab=boty" className="boty-open-note">
          Ya está abierto el {BOTY_LABEL} {botyYear} · elige el tuyo →
        </Link>
      )}

      <div className="home-reading-header">
        <div className="section-label"><span>Leyendo ahora</span><i /></div>
        <Link href="/estadisticas?tab=calendario" className="calendar-shortcut"><CalendarDays size={16} aria-hidden="true" />Calendario</Link>
      </div>

      {readingList.length > 0 ? (
        <section className="now-reading">
          <div className="now-reading-list">
            {readingList.map((reading) => <ReadingEntry key={reading.$id} reading={reading} />)}
          </div>
        </section>
      ) : (
        <section className="quiet-empty">
          <span>Ahora mismo</span>
          <h2>El atril está libre.</h2>
          <p>Elige “Leyendo” en cualquier libro para tenerlo siempre a mano.</p>
        </section>
      )}

      <div className="home-sections">
        {toRead.length > 0 && (
          <section className="surprise-zone">
            <div>
              <p className="eyebrow">¿Sin saber cuál elegir?</p>
              <h2>{surprise ? surprise.title : "Deja que decida el azar."}</h2>
              <p>{surprise ? surprise.authors.join(", ") : "Escogeremos uno de tus libros pendientes."}</p>
            </div>
            <div className="surprise-actions">
              {surprise && <button className="button primary" disabled={!editing} onClick={() => void setStatus(surprise.$id, "reading")}>Empezar a leer</button>}
              <button className="button secondary" onClick={() => {
                const candidates = toRead.filter((book) => book.$id !== surpriseId);
                const pool = candidates.length ? candidates : toRead;
                setSurpriseId(pool[Math.floor(Math.random() * pool.length)].$id);
              }}>✦ Sorpréndeme</button>
            </div>
          </section>
        )}
        <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={(event) => setActiveId(String(event.active.id))} onDragCancel={() => setActiveId(null)} onDragEnd={handleDragEnd}>
          <section className="library-section to-read-section">
            <header className="to-read-header">
              <span><strong>Quiero leer</strong><small>{toRead.length} pendientes</small></span>
              <button className="button compact secondary" disabled={!editing} onClick={() => setShowNewCollection((current) => !current)}><FolderPlus size={16} />Carpeta</button>
            </header>
            {showNewCollection && editing && (
              <form className="new-collection-form" onSubmit={(event) => {
                event.preventDefault();
                void createCollection(newCollectionName).then(() => { setNewCollectionName(""); setShowNewCollection(false); });
              }}>
                <input autoFocus maxLength={60} value={newCollectionName} onChange={(event) => setNewCollectionName(event.target.value)} placeholder="Nombre de la carpeta" />
                <button className="button compact primary">Crear</button>
              </form>
            )}
            <div className="section-body">
              {toRead.length > 0 && <CollectionSection id="unclassified" label="Sin clasificar" books={booksInCollection(null)} open={openCollections.unclassified ?? true} onOpenChange={(open) => setCollectionOpen("unclassified", open)} />}
              {[...collections].sort((left, right) => left.order - right.order).map((collection) => (
                <CollectionSection key={collection.$id} id={collection.$id} label={collection.name} books={booksInCollection(collection.$id)} open={openCollections[collection.$id] ?? false} onOpenChange={(open) => setCollectionOpen(collection.$id, open)} menu={editing ?
                  <details className="collection-menu">
                    <summary aria-label={`Opciones de ${collection.name}`}><MoreHorizontal size={18} /></summary>
                    <div>
                      <button onClick={() => { const name = window.prompt("Nuevo nombre", collection.name); if (name) void renameCollection(collection.$id, name); }}>Renombrar</button>
                      <button onClick={() => void moveCollection(collection.$id, "up")}>Subir</button>
                      <button onClick={() => void moveCollection(collection.$id, "down")}>Bajar</button>
                      <button className="danger" onClick={() => { if (window.confirm(`¿Borrar ${collection.name}? Sus libros volverán a Sin clasificar.`)) void deleteCollection(collection.$id); }}>Borrar</button>
                    </div>
                  </details>
                : undefined} />
              ))}
              {!toRead.length && !collections.length && <EmptyList text="Añade un libro y aparecerá aquí listo para ordenar." />}
            </div>
          </section>
          <DragOverlay>{activeId ? <BookRow book={books.find((book) => book.$id === activeId)!} overlay /> : null}</DragOverlay>
          {activeId && <div className="collection-drop-bar" aria-label="Carpetas de destino">{collections.map((collection) => <CollectionDropChip key={collection.$id} collectionId={collection.$id} name={collection.name} />)}</div>}
        </DndContext>

        <details className="library-section">
          <summary>
            <span><strong>Últimos libros añadidos</strong><small>{recentlyAdded.length} más recientes</small></span>
            <i aria-hidden="true"><ChevronDown size={16} /></i>
          </summary>
          <div className="section-body">
            {recentlyAdded.length
              ? <ol className="recent-list">
                  {recentlyAdded.map((book) => (
                    <li key={book.$id}>
                      <Link href={`/libro/${book.$id}`} className="recent-link" aria-label={`Abrir ${book.title}`}>
                        <BookCover title={book.title} url={book.coverUrl} />
                        <div className="recent-copy">
                          <strong>{book.title}</strong>
                          <span>{book.authors.join(", ") || "Autor desconocido"}</span>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ol>
              : <EmptyList text="Aquí verás los últimos libros que añadas." />}
          </div>
        </details>

        <Link href="/estadisticas?tab=favoritos" className="favorites-link">
          <span>Ver tus favoritos por año</span>
          <i aria-hidden="true">→</i>
        </Link>

        <Link href="/leidos" className="read-archive-link">
          <div><span className="eyebrow">Archivo</span><strong>Leídos</strong><p>Tu historia lectora, ordenada por año.</p></div>
          <span className="archive-count">{read.length}<small>terminados</small></span>
          <i aria-hidden="true">→</i>
        </Link>
      </div>
    </>
  );
}

/** Un libro de «Leyendo ahora»: el color dominante de su portada tiñe el resplandor y la barra de progreso. */
function ReadingEntry({ reading }: { reading: Book }) {
  const { editing, setStatus, updateBook } = useLibrary();
  const { tone, onTone } = useCoverTone(reading.coverUrl);
  const progress = reading.progress ?? 0;

  return (
    <div className="reading-layout" data-tone={tone ? "ready" : undefined} style={toneStyle(tone)}>
      <div className="reading-cover-wrap">
        <Link href={`/libro/${reading.$id}`} className="reading-cover-link">
          <BookCover title={reading.title} url={reading.coverUrl} priority sizes="(max-width: 680px) 96px, 154px" onTone={onTone} />
        </Link>
        <div className="reading-cover-actions" aria-label={`Cambiar estado de ${reading.title}`}>
          <button
            className="reading-state-button to-read"
            onClick={() => void setStatus(reading.$id, "to_read")}
            aria-label={`Mover ${reading.title} a Quiero leer`}
            title="Mover a Quiero leer"
            disabled={!editing}
          >
            <Undo2 size={17} aria-hidden="true" />
          </button>
          <button
            className="reading-state-button read"
            onClick={() => void setStatus(reading.$id, "read")}
            aria-label={`Marcar ${reading.title} como terminado`}
            title="Marcar como terminado"
            disabled={!editing}
          >
            <Check size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="reading-copy">
        <p>{reading.authors.join(", ")}</p>
        <Link href={`/libro/${reading.$id}`}><h2>{reading.title}</h2></Link>
        {reading.synopsis && <p className="reading-synopsis">{reading.synopsis}</p>}
        <div className="progress-block">
          <div><span>Progreso</span><strong>{progress}%</strong></div>
          <div className="progress-track"><i style={{ width: `${progress}%` }} /></div>
          <ProgressEditor
            bookId={reading.$id}
            title={reading.title}
            progress={progress}
            disabled={!editing}
            onSave={(id, value) => updateBook(id, { progress: value })}
          />
        </div>
      </div>
    </div>
  );
}

function CollectionSection({ id, label, books, open, onOpenChange, menu }: { id: string; label: string; books: Book[]; open: boolean; onOpenChange: (open: boolean) => void; menu?: React.ReactNode }) {
  const collectionId = id === "unclassified" ? null : id;
  const { editing, moveBook } = useLibrary();
  const { setNodeRef } = useDroppable({ id: `collection:${collectionId ?? ""}` });
  return (
    <details className="collection-section" open={open} onToggle={(event) => onOpenChange((event.currentTarget as HTMLDetailsElement).open)}>
      <summary ref={setNodeRef}><span><ChevronDown size={17} aria-hidden="true" />{label} <small>({books.length})</small></span>{menu}</summary>
      <SortableContext items={books.map((book) => book.$id)} strategy={verticalListSortingStrategy}>
        <div className="collection-books">
          {books.length ? books.map((book, index) => <BookRow key={book.$id} book={book} sortable={editing} onMoveUp={editing && index > 0 ? () => void moveBook(book.$id, collectionId, index - 1) : undefined} onMoveDown={editing && index < books.length - 1 ? () => void moveBook(book.$id, collectionId, index + 1) : undefined} />) : <div className="collection-empty">{editing ? "Suelta aquí un libro" : "Carpeta vacía"}</div>}
        </div>
      </SortableContext>
    </details>
  );
}

function CollectionDropChip({ collectionId, name }: { collectionId: string; name: string }) {
  const { setNodeRef } = useDroppable({ id: `collection:${collectionId}` });
  return <span ref={setNodeRef}>{name}</span>;
}

function EmptyList({ text }: { text: string }) {
  return <div className="list-empty"><span>＋</span><p>{text}</p></div>;
}
