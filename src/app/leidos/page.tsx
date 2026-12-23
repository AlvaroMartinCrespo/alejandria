"use client";

import { useDeferredValue, useState } from "react";
import Link from "next/link";
import { BookRow } from "@/components/book-row";
import { useLibrary } from "@/components/library-provider";
import { LibrarySkeleton } from "@/components/library-skeleton";
import { YearFold } from "@/components/year-fold";
import { compareRecentlyRead, lastFinishedDays } from "@/lib/reading-activity";
import type { Book } from "@/types/book";

type Sort = "recent" | "rating" | "author";

const FOLD_STORAGE_KEY = "alejandria-open-read-years-v1";

export default function ReadBooksPage() {
  const { books, activity, loading } = useLibrary();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("recent");
  // Día en que se terminó cada libro (según el calendario); sirve para el orden «Más recientes».
  const finishedDays = lastFinishedDays(activity);
  const deferredQuery = useDeferredValue(query.toLocaleLowerCase("es"));
  const yearOf = (book: Book) => book.finishedYear ?? new Date().getFullYear();
  const allRead = books.filter((book) => book.status === "read");
  const allDropped = books.filter((book) => book.status === "dropped");
  // El archivo reúne lecturas terminadas y abandonadas; solo las primeras cuentan como leídas.
  const archive = [...allRead, ...allDropped];
  const filtered = archive
    .filter((book) => `${book.title} ${book.authors.join(" ")}`.toLocaleLowerCase("es").includes(deferredQuery));
  const filteredRead = filtered.filter((book) => book.status === "read").length;
  const years = Array.from(new Set(filtered.map(yearOf)))
    .sort((a, b) => b - a);
  // Resumen global: no depende de la búsqueda.
  const summary = Array.from(new Set(archive.map(yearOf)))
    .sort((a, b) => b - a)
    .map((year) => {
      const inYear = archive.filter((book) => yearOf(book) === year);
      const readInYear = inYear.filter((book) => book.status === "read");
      return {
        year,
        read: readInYear.length,
        dropped: inYear.filter((book) => book.status === "dropped").length,
        favorites: readInYear.filter((book) => book.favorite).length,
      };
    });
  const totalRead = allRead.length;
  const totalDropped = allDropped.length;
  const totalFavorites = allRead.filter((book) => book.favorite).length;
  // Con una búsqueda activa se abren los años para que se vean las coincidencias.
  const searching = deferredQuery.trim().length > 0;

  function booksForYear(year: number) {
    return filtered
      .filter((book) => yearOf(book) === year)
      .sort((a, b) => {
        if (sort === "rating") {
          const left = a.status === "dropped" ? 0 : (a.rating ?? 0);
          const right = b.status === "dropped" ? 0 : (b.rating ?? 0);
          return right - left;
        }
        if (sort === "author") return (a.authors[0] ?? "").localeCompare(b.authors[0] ?? "", "es");
        return compareRecentlyRead(a, b, finishedDays);
      });
  }

  return (
    <>
      <section className="page-heading archive-heading">
        <div><p className="eyebrow">Archivo personal</p><h1>Libros leídos</h1></div>
        <p className="heading-note">{filteredRead} historias terminadas y contando.</p>
      </section>
      <div className="filter-bar">
        <label className="search-field"><span>⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Título o autor" /></label>
        <label className="sort-field"><span>Ordenar</span><select value={sort} onChange={(event) => setSort(event.target.value as Sort)}><option value="recent">Más recientes</option><option value="rating">Puntuación</option><option value="author">Autor</option></select></label>
      </div>
      {loading ? <LibrarySkeleton rows={4} /> : years.length ? (
        <>
          <div className="year-groups">
            {years.map((year) => {
              const list = booksForYear(year);
              return (
                <YearFold
                  key={year}
                  storageKey={FOLD_STORAGE_KEY}
                  id={String(year)}
                  title={String(year)}
                  count={`${list.length} libro${list.length === 1 ? "" : "s"}`}
                  forceOpen={searching}
                >
                  {list.map((book) => <BookRow key={book.$id} book={book} hideStatus />)}
                </YearFold>
              );
            })}
          </div>
          <section className="reading-summary" aria-label="Resumen de lecturas">
            <div className="section-title"><div><p className="eyebrow">En números</p><h2>Resumen</h2></div></div>
            <div className="reading-summary-table">
              <div className="reading-summary-row head"><span>Año</span><span>Leídos</span><span><Link href="/estadisticas?tab=droppeds">Abandonados</Link></span><span>Favoritos</span></div>
              {summary.map((row) => (
                <div className="reading-summary-row" key={row.year}>
                  <strong>{row.year}</strong><span>{row.read}</span><Link className="dropped" href="/estadisticas?tab=droppeds" aria-label={`Ver libros abandonados${row.dropped ? `: ${row.dropped}` : ""}`}>{row.dropped}</Link><span className="fav">{row.favorites}</span>
                </div>
              ))}
              <div className="reading-summary-row total">
                <strong>Total</strong><span>{totalRead}</span><Link className="dropped" href="/estadisticas?tab=droppeds" aria-label={`Ver libros abandonados: ${totalDropped}`}>{totalDropped}</Link><span className="fav">{totalFavorites}</span>
              </div>
            </div>
          </section>
        </>
      ) : <div className="big-empty"><strong>Aún no hay libros en este archivo.</strong><p>Marca una lectura como “Leído” o “Abandonado” y aparecerá agrupada por año.</p></div>}
    </>
  );
}