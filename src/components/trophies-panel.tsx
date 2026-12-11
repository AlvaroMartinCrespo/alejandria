"use client";

import { BookCheck, CalendarCheck, Castle, Check, Files, Flame, LibraryBig, UserPlus, Users, type LucideIcon } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useLibrary } from "@/components/library-provider";
import { annualTrophies, trophyYears, type AnnualTrophy, type TrophyFamily } from "@/lib/trophies";
import { DEFAULT_TIMEZONE, todayInZone } from "@/lib/reading-activity";

/** Icono Lucide de cada familia, compartido por sus niveles y avisos. */
const ICONS: Record<TrophyFamily, LucideIcon> = {
  books: BookCheck, streak: Flame, authors: Users, pages: Files,
  months: CalendarCheck, long: LibraryBig, monumental: Castle, "new-authors": UserPlus,
};

/** Colores por familia usando las utilidades Tailwind ya disponibles. */
const COLORS: Record<TrophyFamily, string> = {
  books: "text-lime-300", streak: "text-orange-300", authors: "text-sky-300", pages: "text-amber-300",
  months: "text-teal-300", long: "text-rose-300", monumental: "text-yellow-200", "new-authors": "text-fuchsia-300",
};

/** Nombre de cada familia de objetivos anuales. */
const FAMILY_LABELS: Record<TrophyFamily, string> = {
  books: "Libros terminados", streak: "Racha de lectura", authors: "Autores distintos", pages: "Páginas leídas",
  months: "Meses con lectura", long: "Libros de 750 páginas o más", monumental: "Lectura monumental", "new-authors": "Autores nuevos",
};

/** Icono del trofeo: gris pendiente y color de su familia al conseguirlo. */
export function TrophyIcon({ family, earned = true, size = 32 }: { family: TrophyFamily; earned?: boolean; size?: number }) {
  const Icon = ICONS[family];
  return <Icon size={size} className={`shrink-0 ${earned ? COLORS[family] : "text-zinc-400"}`} aria-hidden="true" />;
}

/** Lista reutilizable de trofeos; muestra el progreso o solo los obtenidos en el recap. */
export function TrophyGrid({ trophies, earnedOnly = false }: { trophies: AnnualTrophy[]; earnedOnly?: boolean }) {
  const shown = earnedOnly ? trophies.filter((trophy) => trophy.earned) : trophies;
  if (!shown.length) return <p className="recap-note">Todavía no tienes ningún trofeo este año.</p>;
  return (
    <ul className="grid list-none grid-cols-1 gap-x-6 gap-y-2 p-0 sm:grid-cols-2 lg:grid-cols-3" aria-label={earnedOnly ? "Trofeos obtenidos" : "Desafios anuales"}>
      {shown.map((trophy) => (
        <li key={trophy.id} className="flex min-w-0 gap-3 border-b border-zinc-800 py-4" data-earned={trophy.earned}>
          <TrophyIcon family={trophy.family} earned={trophy.earned} />
          <div className="min-w-0 flex-1 break-words">
            <p className={`flex items-start gap-2 text-sm font-semibold ${trophy.earned ? COLORS[trophy.family] : "text-zinc-400"}`}>
              <span className="min-w-0">{trophy.name}</span>
              {trophy.earned && <Check size={16} className="shrink-0" aria-label="Conseguido" />}
            </p>
            <p className="mt-1 text-xs text-zinc-400">{trophy.description}</p>
            <p className="mt-2 text-xs text-zinc-400">
              {trophy.earned ? "Conseguido" : `${Math.min(trophy.progress, trophy.target).toLocaleString("es")} / ${trophy.target.toLocaleString("es")}`}
            </p>
            {!earnedOnly && <progress className="mt-2 h-1 w-full accent-lime-300" value={Math.min(trophy.progress, trophy.target)} max={trophy.target} aria-label={`${trophy.name}: ${trophy.progress} de ${trophy.target}`} />}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Seccion del recap anual: solo trofeos obtenidos y un mensaje si aun no hay ninguno. */
export function YearTrophies({ year }: { year: number }) {
  const { books, activity, markedDays, historyMissing } = useLibrary();
  const trophies = annualTrophies(books, activity, markedDays, year);
  const count = trophies.filter((trophy) => trophy.earned).length;
  return (
    <section className="recap-trophies" aria-label={`Trofeos obtenidos en ${year}`}>
      <h3 className="recap-subtitle">Trofeos obtenidos · {count} / {trophies.length}</h3>
      <TrophyGrid trophies={trophies} earnedOnly />
      {!!historyMissing.length && <p className="recap-note">El historial está incompleto: faltan datos para algunos desafíos.</p>}
    </section>
  );
}

/** Pestana Desafios: selector anual y todos los trofeos, incluidos los pendientes en gris. */
export function TrophiesPanel() {
  const { books, activity, markedDays, historyMissing } = useLibrary();
  const currentYear = Number(todayInZone(DEFAULT_TIMEZONE).slice(0, 4));
  const searchParams = useSearchParams();
  const requestedYear = Number(searchParams.get("year"));
  const years = [...new Set([currentYear, ...trophyYears(books, activity, markedDays)])].sort((first, second) => second - first);
  const year = years.includes(requestedYear) ? requestedYear : currentYear;
  const trophies = annualTrophies(books, activity, markedDays, year);
  const earned = trophies.filter((trophy) => trophy.earned).length;
  return (
    <section className="favorites-panel">
      <div className="section-title !flex-wrap !gap-3">
        <div><p className="eyebrow">Año a año</p><h2>Desafíos · {year}</h2></div>
        <label className="flex items-center gap-2 text-sm">Año
          <select className="min-w-24" value={year} onChange={(event) => {
            const params = new URLSearchParams(searchParams.toString());
            params.set("tab", "desafios");
            params.set("year", event.target.value);
            window.history.replaceState(null, "", `?${params.toString()}`);
          }}>
            {years.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
      </div>
      <p className="recap-note">{earned} de {trophies.length} trofeos obtenidos</p>
      {!!historyMissing.length && <p className="recap-note">El historial está incompleto: faltan datos para algunos desafíos.</p>}
      {(Object.keys(FAMILY_LABELS) as TrophyFamily[]).map((family) => (
        <section key={family} aria-label={FAMILY_LABELS[family]}>
          <h3 className="recap-subtitle">{FAMILY_LABELS[family]}</h3>
          <TrophyGrid trophies={trophies.filter((trophy) => trophy.family === family)} />
        </section>
      ))}
    </section>
  );
}