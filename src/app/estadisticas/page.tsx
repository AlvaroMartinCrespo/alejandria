"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ChevronDown, Download, FileText, Upload } from "lucide-react";
import { LibraryStatusChart, MonthlyReadingChart, RatingChart } from "@/components/library-charts";
import { LibraryAuthors } from "@/components/library-authors";
import { LibraryRecap } from "@/components/library-recap";
import { ReadingCalendar } from "@/components/reading-calendar";
import { BackupEmail } from "@/components/backup-email";
import { BotyPanel } from "@/components/boty-panel";
import { TrophiesPanel } from "@/components/trophies-panel";
import { BotyTag } from "@/components/boty-badge";
import { BookCover } from "@/components/book-cover";
import { YearFold, useFoldState } from "@/components/year-fold";
import { useAnime } from "@/components/anime-provider";
import { useLibrary } from "@/components/library-provider";
import { animeEpisodesWatched } from "@/lib/anime-utils";
import { parseAnimeBackup } from "@/lib/anime-validation";
import { pagesReadInYear } from "@/lib/reading-activity";
import { buildLibraryBackup, downloadJson } from "@/lib/backup";
import { MAX_RATING, RATING_VALUES_DESC } from "@/lib/rating";
import { MONTH_NAMES, MONTH_SHORT, countByMonth, groupByYear, plural } from "@/lib/recap";
import type { Book } from "@/types/book";

type Tab = "resumen" | "calendario" | "recap" | "autores" | "favoritos" | "valoraciones" | "droppeds" | "boty" | "desafios";

const TABS: { id: Tab; label: string }[] = [
  { id: "resumen", label: "Resumen" },
  { id: "calendario", label: "Calendario" },
  { id: "recap", label: "Recap" },
  { id: "autores", label: "Autores" },
  { id: "favoritos", label: "Favoritos" },
  { id: "valoraciones", label: "Valoraciones" },
  { id: "droppeds", label: "Droppeds" },
  { id: "boty", label: "BOTY" },
  { id: "desafios", label: "Desafíos" },
];

const FAVORITES_FOLD_KEY = "alejandria-open-favorite-years-v1";
const RATINGS_FOLD_KEY = "alejandria-open-rating-years-v1";
const DROPPEDS_FOLD_KEY = "alejandria-open-dropped-years-v1";

/**
 * Tarjeta simplificada de solo lectura.
 * - "favorite": título, autor, valoración y páginas.
 * - "rated" (pestaña Valoraciones): solo título, año de lectura y páginas; la nota
 *   ya la indica el grupo de estrellas en el que aparece.
 * - "dropped" (pestaña Droppeds): título, autor, progreso y páginas.
 */
function BookSummaryCard({ book, variant = "favorite" }: { book: Book; variant?: "favorite" | "rated" | "dropped" }) {
  return (
    <article className="book-row favorite-card">
      <Link href={`/libro/${book.$id}`} className="row-cover" aria-label={`Abrir ${book.title}`}>
        <BookCover title={book.title} url={book.coverUrl} />
      </Link>
      <div className="book-row-copy">
        <Link href={`/libro/${book.$id}`} className="book-title-link">{book.title}</Link>
        {variant !== "rated" && <p>{book.authors.join(", ") || "Autor desconocido"}</p>}
        <div className="book-meta-inline">
          {variant === "rated" && <span>{book.finishedYear ? `Leído en ${book.finishedYear}` : "Sin año de lectura"}</span>}
          {variant === "favorite" && book.rating !== null && <span className="rating" aria-label={`${book.rating} de ${MAX_RATING} estrellas`}>★ {book.rating}/{MAX_RATING}</span>}
          {variant === "dropped" && book.progress > 0 && <span>{book.progress} % leído</span>}
          {book.pageCount && <span>{book.pageCount} págs.</span>}
        </div>
        {book.botyYear && <BotyTag year={book.botyYear} />}
      </div>
    </article>
  );
}

/** Libros de un periodo agrupados por puntuación, de 10 a 1 estrellas (solo las que tienen libros). */
function RatingGroups({ books }: { books: Book[] }) {
  return (
    <div className="rating-groups">
      {RATING_VALUES_DESC.map((rating) => {
        const list = books.filter((book) => book.rating === rating).sort(sortByFinishedDesc);
        if (!list.length) return null;
        return (
          <section className="rating-group" key={rating} data-rating={rating} tabIndex={-1} aria-label={`Libros con ${rating} de ${MAX_RATING} estrellas`}>
            <div className="rating-marker" aria-label={`${rating} de ${MAX_RATING} estrellas`}>
              <strong aria-hidden="true">★ {rating}<em>/ {MAX_RATING}</em></strong>
              <span>{list.length} libro{list.length === 1 ? "" : "s"}</span>
            </div>
            <div>{list.map((book) => <BookSummaryCard key={book.$id} book={book} variant="rated" />)}</div>
          </section>
        );
      })}
    </div>
  );
}

function sortByFinishedDesc(a: Book, b: Book) {
  if ((b.finishedYear ?? 0) !== (a.finishedYear ?? 0)) return (b.finishedYear ?? 0) - (a.finishedYear ?? 0);
  return new Date(b.addedAt).getTime() - new Date(a.addedAt).getTime();
}

export default function StatisticsPage() {
  // useSearchParams requiere Suspense en páginas estáticas.
  return <Suspense fallback={null}><Statistics /></Suspense>;
}

function Statistics() {
  const { books, collections, activity, markedDays, historyMissing, editing, restoreBackup } = useLibrary();
  const { anime, animeError, restoreAnime } = useAnime();
  const requestedTab = useSearchParams().get("tab");
  const tab: Tab = TABS.some((item) => item.id === requestedTab) ? (requestedTab as Tab) : "resumen";
  const tabsRef = useRef<HTMLDivElement>(null);
  const exportMenuRef = useRef<HTMLDetailsElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  // En móvil las pestañas se deslizan en horizontal: al llegar con ?tab=… (p. ej. desde
  // el aviso de BOTY), desplaza la barra para que la pestaña activa quede a la vista.
  useEffect(() => {
    const container = tabsRef.current;
    if (!container) return;
    const frame = requestAnimationFrame(() => {
      const active = container.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
      if (!active) return;
      const containerRect = container.getBoundingClientRect();
      const activeRect = active.getBoundingClientRect();
      if (activeRect.left >= containerRect.left && activeRect.right <= containerRect.right) return;
      const target = container.scrollLeft + (activeRect.left - containerRect.left) - (container.clientWidth - activeRect.width) / 2;
      container.scrollLeft = Math.max(0, target);
    });
    return () => cancelAnimationFrame(frame);
  }, [tab]);

  useEffect(() => {
    function dismiss(event: PointerEvent | KeyboardEvent) {
      const menu = exportMenuRef.current;
      if (!menu?.open) return;
      if (event instanceof KeyboardEvent) {
        if (event.key !== "Escape") return;
        menu.open = false;
        menu.querySelector("summary")?.focus();
      } else if (event.target instanceof Node && !menu.contains(event.target)) {
        menu.open = false;
      }
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", dismiss);
    };
  }, []);

  function closeExportMenu() {
    if (exportMenuRef.current) exportMenuRef.current.open = false;
  }

  // La pestaña activa se refleja en la URL (?tab=…) sin añadir entradas al historial:
  // así, al volver desde la ficha de un libro o de un autor, se recupera la misma pestaña.
  function selectTab(next: Tab) {
    window.history.replaceState(null, "", `?tab=${next}`);
  }

  // `completed` = todos los libros leídos (histórico). Lo usan Favoritos y Valoraciones.
  // El Recap incluye también los abandonados; Resumen solo muestra el año actual (`completedThisYear`).
  const currentYear = new Date().getFullYear();
  const { setOpen: openRatingYear } = useFoldState(RATINGS_FOLD_KEY, String(currentYear));
  const [selectedRating, setSelectedRating] = useState<number | null>(null);
  const ratingYearRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (tab !== "valoraciones" || selectedRating === null) return;
    const frame = requestAnimationFrame(() => {
      const group = ratingYearRef.current?.querySelector<HTMLElement>(`[data-rating="${selectedRating}"]`);
      group?.focus({ preventScroll: true });
      group?.scrollIntoView({ block: "start", behavior: "instant" });
    });
    return () => cancelAnimationFrame(frame);
  }, [tab, selectedRating]);

  const completed = books.filter((book) => book.status === "read");
  const completedThisYear = completed.filter((book) => book.finishedYear === currentYear);
  // Terminados = leídos + abandonados del año. Los abandonados no cuentan como leídos,
  // pero sí como terminados y sus páginas leídas (hasta el progreso) suman en `pages`.
  const finishedThisYear = books.filter((book) => (book.status === "read" || book.status === "dropped") && book.finishedYear === currentYear);
  // Páginas del año: lo registrado día a día + el resto de los libros terminados este año.
  const pages = pagesReadInYear(books, activity, currentYear);
  const rated = completedThisYear.filter((book) => book.rating !== null);
  const average = rated.length ? rated.reduce((sum, book) => sum + (book.rating ?? 0), 0) / rated.length : 0;
  const authorCounts = completedThisYear.flatMap((book) => book.authors).reduce<Record<string, number>>((counts, author) => {
    counts[author] = (counts[author] ?? 0) + 1;
    return counts;
  }, {});
  const topAuthor = Object.entries(authorCounts).sort((a, b) => b[1] - a[1])[0];
  const statusCounts = {
    toRead: books.filter((book) => book.status === "to_read").length,
    dropped: books.filter((book) => book.status === "dropped" && book.finishedYear === currentYear).length,
    read: completedThisYear.length,
  };
  const ratingCounts = RATING_VALUES_DESC.map((rating) => ({
    rating,
    count: completedThisYear.filter((book) => book.rating === rating).length,
  }));
  const monthly = countByMonth(completedThisYear);
  const monthlyData = MONTH_SHORT.map((month, index) => ({ month, label: `${MONTH_NAMES[index]} ${currentYear}`, count: monthly.counts[index] }));
  const statusData = [
    { name: "Quiero leer", value: statusCounts.toRead, color: "#e9bb58" },
    { name: `Abandonados en ${currentYear}`, value: statusCounts.dropped, color: "#a78bd8" },
    { name: `Leídos en ${currentYear}`, value: statusCounts.read, color: "#ff735d" },
  ];

  // Favoritos / imprescindibles: libros leídos marcados como favoritos.
  const favorites = completed.filter((book) => book.favorite).sort(sortByFinishedDesc);
  const favoriteYears = Array.from(new Set(favorites.map((book) => book.finishedYear).filter(Boolean) as number[])).sort((a, b) => b - a);
  const favoritesWithoutYear = favorites.filter((book) => !book.finishedYear);
  function favoritesForYear(year: number) {
    return favorites.filter((book) => book.finishedYear === year);
  }

  // Droppeds: libros abandonados, agrupados por año de abandono.
  const dropped = books.filter((book) => book.status === "dropped").sort(sortByFinishedDesc);
  const { byYear: droppedByYear, withoutYear: droppedWithoutYear } = groupByYear(dropped);
  const droppedYears = [...droppedByYear.keys()].sort((a, b) => b - a);
  const droppedCount = (list: Book[]) => `${list.length} abandonado${list.length === 1 ? "" : "s"}`;

  // Valoraciones: libros leídos con nota, agrupados por año de lectura (y, dentro, por estrellas).
  const { byYear: ratedByYear, withoutYear: ratedWithoutYear } = groupByYear(completed.filter((book) => book.rating !== null));
  const ratedYears = [...ratedByYear.keys()].sort((a, b) => b - a);
  const ratedCount = (list: Book[]) => `${list.length} valorado${list.length === 1 ? "" : "s"}`;

  // Anime vistos este año (sección final de Resumen).
  const animeYear = currentYear;
  const animeThisYear = anime.filter((item) => item.status === "watched" && item.finishedYear === animeYear);
  const animeThisYearEpisodes = animeThisYear.reduce((sum, item) => sum + animeEpisodesWatched(item), 0);

  function exportJson() {
    // Si el anime no ha podido cargarse, una copia saldría incompleta sin avisar.
    if (animeError) {
      window.alert("No se puede crear la copia: el anime no se ha cargado correctamente. Resuelve el error e inténtalo de nuevo.");
      return;
    }
    // En Supabase, si el historial no cargó, la lista vacía no es real: se avisa antes de crear una copia coja.
    if (historyMissing.length) {
      const names = historyMissing.map((part) => (part === "marks" ? "los días marcados" : "el historial de lectura")).join(" y ");
      const proceed = window.confirm(`No se ha podido cargar ${names}. La copia saldría sin ${historyMissing.length > 1 ? "ellos" : "ese apartado"}. ¿Quieres descargarla igualmente?`);
      if (!proceed) return;
    }
    downloadJson(
      buildLibraryBackup({ books, collections, anime, activity, marks: markedDays, omitted: historyMissing }),
      `alejandria-${new Date().toISOString().slice(0, 10)}.json`,
    );
  }

  async function importJson(file: File | undefined) {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      // Valida también los animes antes de tocar nada (v1/v2 no traen `anime`).
      const importedAnime = parseAnimeBackup(parsed);
      await restoreBackup(parsed);
      if (importedAnime.length) await restoreAnime(importedAnime);
    } catch (error) {
      const message = error instanceof SyntaxError
        ? "El archivo no contiene JSON válido."
        : error instanceof Error
          ? error.message
          : "No se pudo restaurar la copia.";
      window.alert(message);
    }
  }

  return (
    <>
      <section className="page-heading stats-heading">
        <div><p className="eyebrow">La biblioteca en números</p><h1>Estadísticas</h1></div>
        <details className="export-menu" ref={exportMenuRef}>
          <summary className="button secondary"><Download size={15} aria-hidden="true" />Copias y exportación<ChevronDown size={15} aria-hidden="true" /></summary>
          <div className="export-menu-options">
            <button type="button" onClick={() => { closeExportMenu(); exportJson(); }}><Download size={15} aria-hidden="true" />JSON</button>
            <button type="button" disabled={!editing} onClick={() => { closeExportMenu(); importInputRef.current?.click(); }}><Upload size={15} aria-hidden="true" />Restaurar</button>
            <Link href="/exportar" onClick={closeExportMenu}><FileText size={15} aria-hidden="true" />PDF</Link>
          </div>
          <input ref={importInputRef} hidden disabled={!editing} type="file" accept="application/json,.json" onChange={(event) => { void importJson(event.target.files?.[0]); event.target.value = ""; }} />
        </details>
      </section>

      <div className="stats-tabs" role="tablist" aria-label="Vistas de estadísticas" ref={tabsRef}>
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={`stats-tab${tab === item.id ? " active" : ""}`}
            onClick={() => selectTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "resumen" && (
        <>
          <section className="stat-grid">
            <article><span>Libros terminados</span><strong>{finishedThisYear.length}</strong><small>en {currentYear}</small></article>
            <article><span>Páginas leídas</span><strong>{pages.toLocaleString("es")}</strong><small>en {currentYear}, aproximadamente</small></article>
            <article><span>Puntuación media</span><strong>{average ? average.toFixed(1) : "—"}</strong><small>sobre 10</small></article>
            <article><span>Autor más leído</span><strong className="author-stat">{topAuthor?.[0] ?? "—"}</strong><small>{topAuthor ? `${topAuthor[1]} libros en ${currentYear}` : "sin datos este año"}</small></article>
          </section>
          <section className="stats-insights">
            <article className="status-overview">
              <div>
                <p className="eyebrow">Tu biblioteca en {currentYear}</p>
                <h2>Lecturas por estado</h2>
              </div>
              <LibraryStatusChart data={statusData} />
              <div className="status-legend">
                <span className="to-read"><i />Quiero leer<strong>{statusCounts.toRead}</strong></span>
                <Link href="/estadisticas?tab=droppeds" className="book-dropped"><i />Abandonados en {currentYear}<strong>{statusCounts.dropped}</strong></Link>
                <span className="read"><i />Leídos en {currentYear}<strong>{statusCounts.read}</strong></span>
              </div>
            </article>
            <article className="rating-overview">
              <div>
                <p className="eyebrow">Valoraciones de {currentYear}</p>
                <h2>Cómo puntúas</h2>
              </div>
              <RatingChart data={ratingCounts} onSelectRating={(rating) => {
                openRatingYear(true);
                setSelectedRating(rating);
                selectTab("valoraciones");
              }} />
            </article>
          </section>
          <section className="year-chart monthly-reading">
            <div className="section-title"><div><p className="eyebrow">{currentYear}</p><h2>Libros leídos por mes</h2></div></div>
            <MonthlyReadingChart data={monthlyData} />
            {monthly.withoutMonth > 0 && (
              <p className="recap-note">{plural(monthly.withoutMonth, "libro de este año no tiene", "libros de este año no tienen")} mes asignado, así que no aparece{monthly.withoutMonth === 1 ? "" : "n"} en el gráfico. Puedes indicarlo en la ficha de cada libro.</p>
            )}
          </section>
          {anime.length > 0 && !animeError && (
            <section className="year-chart anime-year-summary">
              <div className="section-title"><div><p className="eyebrow">Anime</p><h2>Anime vistos este año</h2></div></div>
              <div className="stat-grid">
                <article><span>Animes vistos</span><strong>{animeThisYear.length}</strong><small>{animeYear}</small></article>
                <article><span>Capítulos</span><strong>{animeThisYearEpisodes.toLocaleString("es")}</strong><small>aproximadamente</small></article>
              </div>
              <Link className="button secondary" href="/anime/estadisticas">Ver todas las estadísticas de anime →</Link>
            </section>
          )}
        </>
      )}

      {tab === "calendario" && <ReadingCalendar books={books} activity={activity} />}

      {tab === "recap" && <LibraryRecap books={books} />}

      {tab === "autores" && <LibraryAuthors books={completed} />}

      {tab === "favoritos" && (
        <section className="favorites-panel">
          <div className="section-title"><div><p className="eyebrow">Año a año</p><h2>Favoritos por año</h2></div></div>
          {favoriteYears.length ? (
            <div className="year-groups">
              {favoriteYears.map((year) => {
                const list = favoritesForYear(year);
                return (
                  <YearFold key={year} storageKey={FAVORITES_FOLD_KEY} id={String(year)} title={String(year)} count={`${list.length} favorito${list.length === 1 ? "" : "s"}`}>
                    {list.map((book) => <BookSummaryCard key={book.$id} book={book} />)}
                  </YearFold>
                );
              })}
              {favoritesWithoutYear.length > 0 && (
                <YearFold storageKey={FAVORITES_FOLD_KEY} id="sin-anio" title="—" count={`Sin año · ${favoritesWithoutYear.length}`}>
                  {favoritesWithoutYear.map((book) => <BookSummaryCard key={book.$id} book={book} />)}
                </YearFold>
              )}
            </div>
          ) : <div className="big-empty compact"><p>Cuando tus favoritos tengan año de lectura, se agruparán aquí.</p></div>}
        </section>
      )}

      {tab === "valoraciones" && (
        <section className="favorites-panel">
          <div className="section-title"><div><p className="eyebrow">Año a año</p><h2>Valoraciones por año</h2></div></div>
          {ratedYears.length || ratedWithoutYear.length ? (
            <div className="year-groups">
              {ratedYears.map((year) => {
                const list = ratedByYear.get(year) ?? [];
                return (
                  <div key={year} ref={year === currentYear ? ratingYearRef : undefined}>
                    <YearFold storageKey={RATINGS_FOLD_KEY} id={String(year)} title={String(year)} count={ratedCount(list)}>
                      <RatingGroups books={list} />
                    </YearFold>
                  </div>
                );
              })}
              {ratedWithoutYear.length > 0 && (
                <YearFold storageKey={RATINGS_FOLD_KEY} id="sin-anio" title="—" count={`Sin año · ${ratedCount(ratedWithoutYear)}`}>
                  <RatingGroups books={ratedWithoutYear} />
                </YearFold>
              )}
            </div>
          ) : <div className="big-empty compact"><p>Cuando puntúes tus lecturas, se agruparán aquí por año.</p></div>}
        </section>
      )}

      {tab === "droppeds" && (
        <section className="favorites-panel">
          <div className="section-title"><div><p className="eyebrow">Año a año</p><h2>Droppeds por año</h2></div></div>
          {droppedYears.length || droppedWithoutYear.length ? (
            <div className="year-groups">
              {droppedYears.map((year) => {
                const list = droppedByYear.get(year) ?? [];
                return (
                  <YearFold key={year} storageKey={DROPPEDS_FOLD_KEY} id={String(year)} title={String(year)} count={droppedCount(list)}>
                    {list.map((book) => <BookSummaryCard key={book.$id} book={book} variant="dropped" />)}
                  </YearFold>
                );
              })}
              {droppedWithoutYear.length > 0 && (
                <YearFold storageKey={DROPPEDS_FOLD_KEY} id="sin-anio" title="—" count={`Sin año · ${droppedCount(droppedWithoutYear)}`}>
                  {droppedWithoutYear.map((book) => <BookSummaryCard key={book.$id} book={book} variant="dropped" />)}
                </YearFold>
              )}
            </div>
          ) : <div className="big-empty compact"><p>Cuando dejes un libro a medias, aparecerá aquí agrupado por año.</p></div>}
        </section>
      )}

      {tab === "boty" && <BotyPanel />}
      {tab === "desafios" && <TrophiesPanel />}

      <section className="backup-note"><div><h2>Tu biblioteca, siempre tuya</h2><p>JSON conserva o restaura todos los datos. PDF abre la vista de impresión para guardar un listado legible.</p></div><span>Una copia cuando tú quieras</span></section>
      <BackupEmail editing={editing} />
    </>
  );
}
