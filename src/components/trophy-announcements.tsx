"use client";

import Link from "next/link";
import { ArrowRight, Cake, Leaf, PartyPopper, Snowflake, Sprout, Sun, Trophy, X, type LucideIcon } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { BotyBadge } from "@/components/boty-badge";
import { useLibrary } from "@/components/library-provider";
import { TrophyIcon } from "@/components/trophies-panel";
import { isBotyWindowOpen, parseToday } from "@/lib/boty";
import { DEFAULT_TIMEZONE, todayInZone } from "@/lib/reading-activity";
import { annualTrophies, parseTrophyNoticeState, updateTrophyNotices, visibleTrophyNotices, type TrophyNoticeState } from "@/lib/trophies";

/** Copia en memoria para navegadores sin almacenamiento local disponible. */
const memory = new Map<string, string>();
/** Suscriptores de los avisos compartidos entre rutas. */
const listeners = new Set<() => void>();

/** Dias de equinoccios y solsticios en Europe/Madrid: marzo, junio, septiembre y diciembre.
 * Fuente: https://www.timeanddate.com/calendar/seasons.html?n=141
 * Calendario hasta 2049; debe ampliarse antes de 2050, sin inventar fechas fuera del rango.
 */
const SEASON_START_DAYS: Record<number, readonly [number, number, number, number]> = {
  2026: [20, 21, 23, 21],
  2027: [20, 21, 23, 22],
  2028: [20, 20, 22, 21],
  2029: [20, 21, 22, 21],
  2030: [20, 21, 23, 21],
  2031: [20, 21, 23, 22],
  2032: [20, 20, 22, 21],
  2033: [20, 21, 22, 21],
  2034: [20, 21, 23, 21],
  2035: [20, 21, 23, 22],
  2036: [20, 20, 22, 21],
  2037: [20, 21, 22, 21],
  2038: [20, 21, 23, 21],
  2039: [20, 21, 23, 22],
  2040: [20, 20, 22, 21],
  2041: [20, 21, 22, 21],
  2042: [20, 21, 22, 21],
  2043: [20, 21, 23, 22],
  2044: [20, 20, 22, 21],
  2045: [20, 21, 22, 21],
  2046: [20, 21, 22, 21],
  2047: [20, 21, 23, 22],
  2048: [19, 20, 22, 21],
  2049: [20, 20, 22, 21],
};

/** Presentacion compacta de un cambio de estacion, sin enlaces ni acciones. */
interface SeasonAnnouncement {
  /** Nombre de la estacion para la frase breve. */
  name: string;
  /** Mes del equinoccio o solsticio, entre 1 y 12. */
  month: number;
  /** Icono representativo ya disponible en Lucide. */
  icon: LucideIcon;
  /** Color del icono y texto mediante utilidades Tailwind existentes. */
  color: string;
  /** Borde y fondo representativos, conservando el formato del banner. */
  surface: string;
}

/** Estaciones del hemisferio norte, ordenadas como el calendario anual. */
const SEASONS: SeasonAnnouncement[] = [
  { name: "primavera", month: 3, icon: Sprout, color: "!text-emerald-300", surface: "!border-emerald-800 !bg-emerald-950/40" },
  { name: "verano", month: 6, icon: Sun, color: "!text-yellow-300", surface: "!border-yellow-800 !bg-yellow-950/40" },
  { name: "otoño", month: 9, icon: Leaf, color: "!text-orange-300", surface: "!border-orange-800 !bg-orange-950/40" },
  { name: "invierno", month: 12, icon: Snowflake, color: "!text-sky-300", surface: "!border-sky-800 !bg-sky-950/40" },
];

/** Devuelve el aviso solo el dia de inicio en Madrid; null el resto o fuera del calendario. */
function seasonAnnouncement(today: string): SeasonAnnouncement | null {
  const { year, month } = parseToday(today);
  const days = SEASON_START_DAYS[year];
  if (!days) return null;
  const index = SEASONS.findIndex((season) => season.month === month);
  return index >= 0 && today === `${year}-${String(month).padStart(2, "0")}-${String(days[index]).padStart(2, "0")}`
    ? SEASONS[index]
    : null;
}

/** Presentacion compacta de una fecha especial, sin enlaces ni acciones. */
interface SpecialDayAnnouncement {
  /** Identificador estable para pruebas y estilos. */
  id: "new-year" | "birthday";
  /** Felicitacion breve. */
  phrase: string;
  /** Icono representativo ya disponible en Lucide. */
  icon: LucideIcon;
  /** Color del icono y texto mediante utilidades Tailwind existentes. */
  color: string;
  /** Borde y fondo representativos, conservando el formato del banner. */
  surface: string;
}

/** Fechas especiales del calendario (mes-dia), siempre con formato reducido. */
const SPECIAL_DAYS: Record<string, SpecialDayAnnouncement> = {
  "01-01": { id: "new-year", phrase: "¡Feliz año nuevo!", icon: PartyPopper, color: "!text-amber-300", surface: "!border-amber-800 !bg-amber-950/40" },
  "10-16": { id: "birthday", phrase: "¡Feliz cumpleaños!", icon: Cake, color: "!text-pink-300", surface: "!border-pink-800 !bg-pink-950/40" },
};

/** Devuelve el aviso solo en la fecha especial correspondiente; null el resto del ano. */
function specialDayAnnouncement(today: string): SpecialDayAnnouncement | null {
  return SPECIAL_DAYS[today.slice(5)] ?? null;
}

/** Clave local por ano y modo de biblioteca para no mezclar fuentes de datos. */
function noticeKey(year: number, mode: string): string {
  return `alejandria-trophy-notices-v1-${mode}-${year}`;
}

/** Reloj de Madrid actualizado cada minuto y al recuperar visibilidad, para fechas y caducidad. */
function useAnnouncementClock(): { today: string; now: number } {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const refresh = () => setNow(Date.now());
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return { today: todayInZone(DEFAULT_TIMEZONE, new Date(now)), now };
}

/** Lee una instantanea estable de los avisos para useSyncExternalStore. */
function readNotices(key: string): string | null {
  try {
    return window.localStorage.getItem(key) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
}

/** Persiste los avisos y notifica las vistas solo cuando cambia su contenido. */
function writeNotices(key: string, state: TrophyNoticeState): void {
  const raw = JSON.stringify(state);
  if (readNotices(key) === raw) return;
  try {
    window.localStorage.setItem(key, raw);
  } catch {
    memory.set(key, raw);
  }
  listeners.forEach((notify) => notify());
}

/** Suscripcion a cambios locales y a cierres de avisos desde otra pestana. */
function subscribeNotices(notify: () => void): () => void {
  listeners.add(notify);
  window.addEventListener("storage", notify);
  return () => {
    listeners.delete(notify);
    window.removeEventListener("storage", notify);
  };
}

/** No hay avisos durante el render de servidor; evita desajustes de hidratacion. */
function serverNotices(): null {
  return null;
}

/** Detecta logros desde cualquier ruta; no establece la base con datos incompletos. */
export function TrophyNoticeTracker() {
  const { books, activity, markedDays, loading, historyMissing, storageMode } = useLibrary();
  const { today } = useAnnouncementClock();
  useEffect(() => {
    if (loading || historyMissing.length) return;
    const year = parseToday(today).year;
    const key = noticeKey(year, storageMode);
    const refresh = () => {
      const trophies = annualTrophies(books, activity, markedDays, year);
      writeNotices(key, updateTrophyNotices(parseTrophyNoticeState(readNotices(key)), trophies, Date.now()));
    };
    refresh();
    const timer = window.setInterval(refresh, 60_000);
    return () => window.clearInterval(timer);
  }, [books, activity, markedDays, loading, historyMissing, storageMode, today]);
  return null;
}

/** Inicio: BOTY primero, trofeos despues, estacion y fechas especiales al final, siempre reducidas y solo un dia. */
export function HomeAnnouncements() {
  const { books, activity, markedDays, loading, historyMissing, storageMode } = useLibrary();
  const { today, now } = useAnnouncementClock();
  const year = parseToday(today).year;
  const botyOpen = isBotyWindowOpen(today);
  const season = seasonAnnouncement(today);
  const SeasonIcon = season?.icon;
  const specialDay = specialDayAnnouncement(today);
  const SpecialDayIcon = specialDay?.icon;
  const key = noticeKey(year, storageMode);
  const raw = useSyncExternalStore(subscribeNotices, () => readNotices(key), serverNotices);
  const state = parseTrophyNoticeState(raw);
  const trophies = annualTrophies(books, activity, markedDays, year);
  const pending = !loading && !historyMissing.length && state
    ? visibleTrophyNotices(state, trophies, now)
    : [];

  /** Cierra el grupo sin permitir que vuelva a anunciarse en este navegador. */
  function dismiss(): void {
    const latest = parseTrophyNoticeState(readNotices(key));
    if (latest) writeNotices(key, { ...latest, pending: [] });
  }

  if (!botyOpen && !pending.length && !season && !specialDay) return null;

  return (
    <div className="mb-6 flex min-w-0 flex-col gap-2" aria-label="Avisos de inicio">
      {botyOpen && (
        <Link href="/estadisticas?tab=boty" className="boty-banner !mb-0">
          <BotyBadge size="sm" label="" />
          <div>
            <strong>¡Ya está el BOTY {year}!</strong>
            <span>Es diciembre: elige tu libro del año entre los que has leído.</span>
          </div>
          <ArrowRight size={18} className="shrink-0" aria-hidden="true" />
        </Link>
      )}
      {!!pending.length && (
        <div className={`boty-banner !mb-0 ${botyOpen ? "!gap-3 !px-3 !py-2" : ""}`} data-trophy-format={botyOpen ? "reduced" : "normal"} role="status">
          {pending.length === 1 ? <TrophyIcon family={pending[0].family} size={botyOpen ? 20 : 32} /> : <Trophy size={botyOpen ? 20 : 32} className="shrink-0 text-amber-300" aria-hidden="true" />}
          <div>
            <Link href={`/estadisticas?tab=desafios&year=${year}`} onClick={dismiss} className="min-w-0 break-words">
              <strong className={botyOpen ? "!text-sm" : ""}>
                {botyOpen ? pending.length === 1 ? `${pending[0].name} · Trofeo conseguido` : `${pending.length} trofeos conseguidos` : pending.length === 1 ? "¡Trofeo conseguido!" : `¡Has conseguido ${pending.length} trofeos!`}
              </strong>
              {!botyOpen && <span className="block">{pending.length === 1 ? pending[0].description : pending.map((trophy) => trophy.name).join(" · ")}</span>}
            </Link>
          </div>
          <button type="button" className="icon-button shrink-0" onClick={dismiss} aria-label="Cerrar aviso de trofeos" title="Cerrar aviso de trofeos"><X size={botyOpen ? 16 : 18} aria-hidden="true" /></button>
        </div>
      )}
      {season && SeasonIcon && (
        <div className={`boty-banner !mb-0 !gap-3 !px-3 !py-2 !bg-none ${season.surface}`} data-season-format="reduced" role="status">
          <SeasonIcon size={16} strokeWidth={1.5} className={`shrink-0 ${season.color}`} aria-hidden="true" />
          <div><strong className={`!text-sm break-words ${season.color}`}>Ya estamos en {season.name}</strong></div>
        </div>
      )}
      {specialDay && SpecialDayIcon && (
        <div className={`boty-banner !mb-0 !gap-3 !px-3 !py-2 !bg-none ${specialDay.surface}`} data-special-day={specialDay.id} data-special-format="reduced" role="status">
          <SpecialDayIcon size={16} strokeWidth={1.5} className={`shrink-0 ${specialDay.color}`} aria-hidden="true" />
          <div><strong className={`!text-sm break-words ${specialDay.color}`}>{specialDay.phrase}</strong></div>
        </div>
      )}
    </div>
  );
}