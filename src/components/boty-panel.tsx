"use client";

import Link from "next/link";
import { Lock } from "lucide-react";
import { useState } from "react";
import { BotyBadge } from "@/components/boty-badge";
import { BookCover } from "@/components/book-cover";
import { useLibrary } from "@/components/library-provider";
import { YearFold } from "@/components/year-fold";
import { BOTY_LABEL, botyCandidates, botyOfYear, botyYears, isBotyWindowOpen, parseToday } from "@/lib/boty";
import { todayInZone } from "@/lib/reading-activity";
import { MAX_RATING } from "@/lib/rating";
import { MONTH_NAMES } from "@/lib/recap";
import type { Book } from "@/types/book";

const BOTY_FOLD_KEY = "alejandria-open-boty-years-v1";

/** «Diciembre de 2026», «2026» o texto de reserva según lo que se sepa de la fecha de lectura. */
function readingDate(book: Book) {
  if (!book.finishedYear) return "Sin año de lectura";
  const month = book.finishedMonth && book.finishedMonth >= 1 && book.finishedMonth <= 12
    ? `${MONTH_NAMES[book.finishedMonth - 1]} de `
    : "";
  return `Leído en ${month}${book.finishedYear}`;
}

/** Puesto de honor: insignia grande, portada, título, autor, nota y mes de lectura. */
function HonorCard({ book, year }: { book: Book; year: number }) {
  return (
    <article className="boty-honor">
      <div className="boty-honor-badge"><BotyBadge size="xl" animate /></div>
      <Link href={`/libro/${book.$id}`} className="boty-honor-cover" aria-label={`Abrir ${book.title}`}>
        <BookCover title={book.title} url={book.coverUrl} />
      </Link>
      <div className="boty-honor-copy">
        <p className="eyebrow">{BOTY_LABEL} {year}</p>
        <h3><Link href={`/libro/${book.$id}`} className="book-title-link">{book.title}</Link></h3>
        <p className="boty-honor-author">{book.authors.join(", ") || "Autor desconocido"}</p>
        <div className="book-meta-inline">
          {book.rating !== null
            ? <span className="rating" aria-label={`${book.rating} de ${MAX_RATING} estrellas`}>★ {book.rating}/{MAX_RATING}</span>
            : <span>Sin nota</span>}
          <span>{readingDate(book)}</span>
        </div>
      </div>
    </article>
  );
}

function Candidate({ book, disabled, label, onPick }: { book: Book; disabled: boolean; label: string; onPick: () => void }) {
  return (
    <article className="book-row favorite-card boty-candidate">
      <Link href={`/libro/${book.$id}`} className="row-cover" aria-label={`Abrir ${book.title}`}>
        <BookCover title={book.title} url={book.coverUrl} />
      </Link>
      <div className="book-row-copy">
        <Link href={`/libro/${book.$id}`} className="book-title-link">{book.title}</Link>
        <p>{book.authors.join(", ") || "Autor desconocido"}</p>
        <div className="book-meta-inline">
          {book.rating !== null && <span className="rating">★ {book.rating}/{MAX_RATING}</span>}
          <span>{readingDate(book)}</span>
        </div>
      </div>
      <button type="button" className="button secondary compact" disabled={disabled} onClick={onPick} aria-label={`${label}: ${book.title}`}>
        <BotyBadge size="xs" label="" />{label}
      </button>
    </article>
  );
}

function YearBody({ year, today }: { year: number; today: string }) {
  const { books, editing, setBookOfTheYear } = useLibrary();
  const winner = botyOfYear(books, year);
  const current = parseToday(today).year === year;
  const open = isBotyWindowOpen(today) && current; // solo el año en curso y solo en diciembre
  const candidates = open ? botyCandidates(books, today).filter((book) => book.$id !== winner?.$id) : [];
  const [chooserOpen, setChooserOpen] = useState(false);
  const choosing = open && (!winner || chooserOpen);

  async function crown(book: Book) {
    // Si falla, el proveedor ya muestra el aviso; aquí solo se evita el rechazo sin capturar.
    await setBookOfTheYear(book.$id, year).then(() => setChooserOpen(false)).catch(() => undefined);
  }

  async function remove(book: Book) {
    if (!window.confirm(`¿Quitar «${book.title}» como libro del año ${year}?`)) return;
    await setBookOfTheYear(book.$id, null).catch(() => undefined);
  }

  return (
    <div className="boty-year">
      {winner && <HonorCard book={winner} year={year} />}
      {winner && open && (
        <div className="boty-actions">
          <button type="button" className="button secondary compact" disabled={!editing} aria-expanded={chooserOpen} onClick={() => setChooserOpen((value) => !value)}>
            {chooserOpen ? "Cancelar cambio" : "Cambiar"}
          </button>
          <button type="button" className="button secondary compact" disabled={!editing} onClick={() => void remove(winner)}>Quitar</button>
        </div>
      )}
      {winner && !open && (
        <p className="recap-note boty-lock">
          {current ? "El libro del año solo se puede cambiar en diciembre." : `El año ${year} está cerrado: ya no se puede cambiar.`}
        </p>
      )}
      {choosing && (
        <div className="boty-chooser">
          <p className="boty-chooser-title">{winner ? "Elige otro libro leído en" : "Elige tu libro del año entre los leídos en"} {year}</p>
          {candidates.length ? (
            <div>{candidates.map((book) => <Candidate key={book.$id} book={book} disabled={!editing} label={winner ? "Elegir este" : "Coronar"} onPick={() => void crown(book)} />)}</div>
          ) : <p className="recap-note">{winner ? `No hay más libros leídos en ${year}.` : `Todavía no has terminado ningún libro en ${year}.`}</p>}
          {!editing && <p className="recap-note">Desbloquea la edición para elegir el libro del año.</p>}
        </div>
      )}
    </div>
  );
}

/** Pestaña BOTY de Estadísticas: un desplegable por año, como en Favoritos y Valoraciones. */
export function BotyPanel() {
  const { books } = useLibrary();
  const today = todayInZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
  const { year: currentYear } = parseToday(today);
  const years = new Set(botyYears(books));
  // El año en curso aparece siempre: abierto en diciembre (para elegir) y con candado el resto del año.
  years.add(currentYear);
  const sorted = [...years].sort((a, b) => b - a);
  const windowOpen = isBotyWindowOpen(today);

  return (
    <section className="favorites-panel boty-panel">
      <div className="section-title"><div><p className="eyebrow">Año a año</p><h2>Libro del año</h2></div></div>
      {sorted.length ? (
        <div className="year-groups">
          {sorted.map((year) => {
            const has = Boolean(botyOfYear(books, year));
            if (!has && year === currentYear && !windowOpen) {
              return (
                <div key={year} className="year-fold boty-locked-year" role="group" aria-label={`${year}: se abre en diciembre`}>
                  <div className="boty-locked-summary">
                    <Lock size={17} aria-hidden="true" />
                    <strong>{year}</strong>
                    <span className="year-count">Se abre en diciembre</span>
                  </div>
                </div>
              );
            }
            return (
              <YearFold key={year} storageKey={BOTY_FOLD_KEY} id={String(year)} title={String(year)} count={has ? BOTY_LABEL : "Sin elegir"}>
                <YearBody year={year} today={today} />
              </YearFold>
            );
          })}
        </div>
      ) : (
        <div className="big-empty compact"><p>En diciembre podrás coronar un libro del año entre los que hayas leído en ese año.</p></div>
      )}
    </section>
  );
}
