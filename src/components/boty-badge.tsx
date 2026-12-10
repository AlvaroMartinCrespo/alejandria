import { useId } from "react";
import { BOTY_LABEL } from "@/lib/boty";

export type BotyBadgeSize = "xs" | "sm" | "md" | "lg" | "xl";

const PETALS = 16;
const STEP = 360 / PETALS;

/**
 * Insignia del «libro del año»: crisantemo imperial (菊花紋章, kikukamon), dorado y sin fondo.
 *
 * 16 pétalos principales al frente y otros 16 asomando por detrás (girados medio paso), con un
 * disco central. Es SVG puro y transparente: funciona sobre cualquier superficie. Los tamaños
 * van de `xs` (etiqueta en filas) a `xl` (puesto de honor en Estadísticas → BOTY).
 *
 * Accesibilidad: el nombre accesible es «Libro del año» (o `label`); pasa `label=""` cuando el
 * texto vecino ya lo dice y la insignia es decorativa.
 */
export function BotyBadge({
  size = "md",
  label = BOTY_LABEL,
  animate = false,
}: {
  size?: BotyBadgeSize;
  /** Nombre accesible. Cadena vacía = decorativa. */
  label?: string;
  /** Reproduce la animación de coronación al montarse (respeta `prefers-reduced-motion`). */
  animate?: boolean;
}) {
  // useId devuelve caracteres no válidos para `url(#…)` en algunas versiones.
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const goldId = `boty-gold-${uid}`;
  const deepId = `boty-deep-${uid}`;
  const decorative = label === "";

  return (
    <svg
      className="boty-badge"
      data-size={size}
      data-crown={animate || undefined}
      viewBox="-32 -32 64 64"
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative || undefined}
      focusable="false"
    >
      {!decorative && <title>{label}</title>}
      <defs>
        <linearGradient id={goldId} x1="0" y1="-1" x2="0" y2="1">
          <stop offset="0" stopColor="var(--boty-light)" />
          <stop offset=".55" stopColor="var(--boty)" />
          <stop offset="1" stopColor="var(--boty-deep)" />
        </linearGradient>
        <linearGradient id={deepId} x1="0" y1="-1" x2="0" y2="1">
          <stop offset="0" stopColor="var(--boty)" />
          <stop offset="1" stopColor="var(--boty-deep)" />
        </linearGradient>
      </defs>

      {/* 16 pétalos de atrás: más oscuros y cortos, entre los de delante */}
      <g fill={`url(#${deepId})`} stroke="var(--boty-edge)" strokeWidth=".7" strokeLinejoin="round">
        {Array.from({ length: PETALS }, (_, index) => (
          <path key={index} className="boty-petal-back" d="M0 -9 C3.6 -13 4.4 -22 0 -29.5 C-4.4 -22 -3.6 -13 0 -9Z" transform={`rotate(${index * STEP + STEP / 2})`} />
        ))}
      </g>

      {/* 16 pétalos principales, al frente */}
      <g fill={`url(#${goldId})`} stroke="var(--boty-edge)" strokeWidth=".8" strokeLinejoin="round">
        {Array.from({ length: PETALS }, (_, index) => (
          <path key={index} className="boty-petal" d="M0 -8 C4.2 -11.5 5.2 -19 3.6 -23.5 C2.4 -26.2 -2.4 -26.2 -3.6 -23.5 C-5.2 -19 -4.2 -11.5 0 -8Z" transform={`rotate(${index * STEP})`} />
        ))}
      </g>

      {/* Disco central */}
      <circle r="8" fill={`url(#${goldId})`} stroke="var(--boty-edge)" strokeWidth=".9" />
      <circle r="5.2" fill="none" stroke="var(--boty-edge)" strokeWidth=".7" opacity=".8" />
      <circle r="2.1" fill="var(--boty-edge)" opacity=".85" />
    </svg>
  );
}

/**
 * Etiqueta pequeña «Libro del año 2026» para filas de libros, tarjetas de estadísticas y vista de impresión.
 * Con `compact` solo muestra «Libro del año» (cuando el año ya se ve en el contexto).
 */
export function BotyTag({ year, compact = false }: { year: number; compact?: boolean }) {
  const text = compact ? BOTY_LABEL : `${BOTY_LABEL} ${year}`;
  return (
    <span className="boty-tag" title={`${BOTY_LABEL} ${year}`}>
      <BotyBadge size="xs" label="" />
      <span>{text}</span>
    </span>
  );
}
