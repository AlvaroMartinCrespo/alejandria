import type {
  RecapPdfData,
  RecapPdfFeaturedBook,
  RecapPdfStat,
  RecapPdfTagTone,
  RecapPdfTone,
} from "@/lib/recap-pdf";

/**
 * Generador de PDF propio y sin dependencias para el recap.
 * Usa las fuentes estándar de PDF (Helvetica y Times con codificación WinAnsi),
 * así que el texto es seleccionable, los saltos de línea se calculan con las
 * métricas reales de cada fuente y cada página se maqueta con su propio flujo.
 */

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 42;
const CONTENT_W = PAGE_W - MARGIN * 2;
const BOTTOM_LIMIT = PAGE_H - 50;

type Rgb = readonly [number, number, number];

function rgb(hex: string): Rgb {
  const value = hex.replace("#", "");
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16),
  ];
}

const COLORS = {
  paper: rgb("#F4F1E8"),
  card: rgb("#FFFDF8"),
  ink: rgb("#171A17"),
  dark: rgb("#141716"),
  onDark: rgb("#F7F5EE"),
  onDarkMuted: rgb("#B9BDB5"),
  onDarkSubtle: rgb("#7C847D"),
  darkGhost: rgb("#222925"),
  darkGhostLine: rgb("#2C352F"),
  muted: rgb("#666B63"),
  subtle: rgb("#8A8E85"),
  line: rgb("#DDD8CA"),
  acid: rgb("#B8F34A"),
  acidDark: rgb("#4F6E16"),
  acidBg: rgb("#EAF5D2"),
  gold: rgb("#D9A536"),
  goldDark: rgb("#8C6114"),
  goldBg: rgb("#FBF4E2"),
  goldLine: rgb("#E4CB94"),
  dropped: rgb("#7B60B3"),
  droppedDark: rgb("#5C458C"),
  droppedBg: rgb("#F3EEFB"),
  droppedTrack: rgb("#E7E0F3"),
  coral: rgb("#C4553F"),
  coralBg: rgb("#FBE7E1"),
  neutralBg: rgb("#ECE9E0"),
  neutralText: rgb("#5B6057"),
} as const;

/* ---------- Fuentes y métricas ---------- */

export type FontKey = "sans" | "sansBold" | "sansItalic" | "serif" | "serifBold" | "serifItalic";

const FONT_ORDER: FontKey[] = ["sans", "sansBold", "sansItalic", "serif", "serifBold", "serifItalic"];

const FONT_BASE: Record<FontKey, string> = {
  sans: "Helvetica",
  sansBold: "Helvetica-Bold",
  sansItalic: "Helvetica-Oblique",
  serif: "Times-Roman",
  serifBold: "Times-Bold",
  serifItalic: "Times-Italic",
};

const FONT_REF: Record<FontKey, string> = {
  sans: "F1",
  sansBold: "F2",
  sansItalic: "F3",
  serif: "F4",
  serifBold: "F5",
  serifItalic: "F6",
};

const WIDTH_HELVETICA = `278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278
278 278 278 278 278 278 278 278 278 278
278 278 584 584 584 556 1015
667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611
278 278 278 469 556 333
556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500
334 260 334 584`;

const WIDTH_HELVETICA_BOLD = `278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278
556 556 556 556 556 556 556 556 556 556
333 333 584 584 584 611 975
722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611
333 278 333 584 556 333
556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500
389 280 389 584`;

const WIDTH_TIMES = `250 333 408 500 500 833 778 180 333 333 500 564 250 333 250 278
500 500 500 500 500 500 500 500 500 500
278 278 564 564 564 444 921
722 667 667 722 611 556 722 722 333 389 722 611 889 722 722 556 722 667 556 611 722 722 944 722 722 611
333 278 333 469 500 333
444 500 444 500 444 333 500 500 278 278 500 278 778 500 500 500 500 333 389 278 500 500 722 500 500 444
480 200 480 541`;

const WIDTH_TIMES_BOLD = `250 333 555 500 500 1000 833 278 333 333 500 570 250 333 250 278
500 500 500 500 500 500 500 500 500 500
333 333 570 570 570 500 930
722 667 722 722 667 611 778 778 389 500 778 667 944 722 778 611 778 722 556 667 722 722 1000 722 722 667
333 278 333 581 500 333
500 556 444 556 444 333 500 556 278 333 556 278 833 556 500 556 556 444 389 333 556 500 722 500 500 444
394 220 394 520`;

const parseWidths = (source: string) => source.trim().split(/\s+/).map(Number);
const WIDTH_TABLES = {
  helvetica: parseWidths(WIDTH_HELVETICA),
  helveticaBold: parseWidths(WIDTH_HELVETICA_BOLD),
  times: parseWidths(WIDTH_TIMES),
  timesBold: parseWidths(WIDTH_TIMES_BOLD),
};

type WidthTable = keyof typeof WIDTH_TABLES;

const FONT_WIDTH_TABLE: Record<FontKey, WidthTable> = {
  sans: "helvetica",
  sansBold: "helveticaBold",
  sansItalic: "helvetica",
  serif: "times",
  serifBold: "timesBold",
  serifItalic: "times",
};

if (Object.values(WIDTH_TABLES).some((table) => table.length !== 95)) {
  throw new Error("Tabla de métricas de fuente incompleta");
}

const WIN_ANSI_SPECIAL: Record<number, number> = {
  0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85,
  0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A,
  0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92,
  0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97,
  0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C,
  0x017E: 0x9E, 0x0178: 0x9F,
};

function winAnsiBytes(text: string): number[] {
  const bytes: number[] = [];
  const normalized = String(text ?? "").normalize("NFC");
  for (const char of normalized) {
    const code = char.codePointAt(0) ?? 0x3F;
    if (code === 0x09 || code === 0x0A || code === 0x0D || code === 0x20 || code === 0xA0) {
      bytes.push(0x20);
    } else if (WIN_ANSI_SPECIAL[code] !== undefined) {
      bytes.push(WIN_ANSI_SPECIAL[code]);
    } else if (code >= 0x20 && code <= 0x7E) {
      bytes.push(code);
    } else if (code >= 0xA1 && code <= 0xFF) {
      bytes.push(code);
    } else if (code === 0x2212 || code === 0x2010 || code === 0x2011) {
      bytes.push(0x2D);
    } else if (code === 0x2248) {
      bytes.push(0x7E);
    } else if (code === 0x2009 || code === 0x202F) {
      bytes.push(0x20);
    } else {
      bytes.push(0x3F);
    }
  }
  return bytes;
}

function charWidthEm(table: WidthTable, byte: number) {
  const widths = WIDTH_TABLES[table];
  const serif = table === "times" || table === "timesBold";
  if (byte >= 32 && byte <= 126) return widths[byte - 32];
  if (byte === 0x97 || byte === 0x85) return 1000;
  if (byte === 0x96) return serif ? 500 : 556;
  if (byte === 0x91 || byte === 0x92) return serif ? 333 : 222;
  if (byte === 0x93 || byte === 0x94) return serif ? 444 : 333;
  if (byte === 0x95) return 350;
  if (byte === 0x80) return 556;
  if (byte === 0xAB || byte === 0xBB) return serif ? 500 : 556;
  if (byte === 0xA1 || byte === 0xBF) return serif ? 333 : 556;
  if (byte === 0xAD) return 0;
  if (byte >= 0xC0 && byte <= 0xFF) {
    const stripped = String.fromCharCode(byte).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const base = stripped.charCodeAt(0);
    if (base >= 32 && base <= 126) return widths[base - 32];
  }
  return serif ? 500 : 556;
}

export function measureText(text: string, font: FontKey, size: number, charSpace = 0) {
  const table = FONT_WIDTH_TABLE[font];
  const bytes = winAnsiBytes(text);
  let total = 0;
  for (const byte of bytes) total += (charWidthEm(table, byte) * size) / 1000 + charSpace;
  return total;
}

export function wrapText(text: string, font: FontKey, size: number, maxWidth: number, charSpace = 0): string[] {
  const normalized = String(text ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\t ]+/g, " ")
    .trim();
  if (!normalized) return [];
  const lines: string[] = [];
  for (const paragraph of normalized.split("\n")) {
    const words = paragraph.trim().split(" ").filter(Boolean);
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (measureText(candidate, font, size, charSpace) <= maxWidth) {
        current = candidate;
        continue;
      }
      if (current) {
        lines.push(current);
        current = "";
      }
      if (measureText(word, font, size, charSpace) <= maxWidth) {
        current = word;
        continue;
      }
      // Palabra más larga que la línea: se parte por caracteres.
      let piece = "";
      for (const char of Array.from(word)) {
        const next = piece + char;
        if (piece && measureText(next, font, size, charSpace) > maxWidth) {
          lines.push(piece);
          piece = char;
        } else {
          piece = next;
        }
      }
      current = piece;
    }
    if (current) lines.push(current);
  }
  return lines;
}

export function truncateText(text: string, font: FontKey, size: number, maxWidth: number, charSpace = 0) {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  if (!clean || measureText(clean, font, size, charSpace) <= maxWidth) return clean;
  const ellipsis = "…";
  let result = "";
  for (const char of Array.from(clean)) {
    if (measureText(result + char + ellipsis, font, size, charSpace) > maxWidth) break;
    result += char;
  }
  return `${result.trimEnd()}${ellipsis}`;
}

function fitFontSize(text: string, font: FontKey, start: number, min: number, maxWidth: number) {
  let size = start;
  while (size > min && measureText(text, font, size) > maxWidth) size -= 0.5;
  return size;
}

/** Ajusta un texto a varias líneas: reduce el cuerpo y, si aún no cabe, corta con puntos suspensivos. */
function fitWrapped(text: string, font: FontKey, maxWidth: number, maxLines: number, startSize: number, minSize: number) {
  for (let size = startSize; size >= minSize; size -= 0.5) {
    const lines = wrapText(text, font, size, maxWidth);
    if (lines.length <= maxLines) return { size, lines };
  }
  const lines = wrapText(text, font, minSize, maxWidth);
  if (lines.length <= maxLines) return { size: minSize, lines };
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = truncateText(`${kept[maxLines - 1]} ${lines.slice(maxLines).join(" ")}`, font, minSize, maxWidth);
  return { size: minSize, lines: kept };
}

/* ---------- Lienzo PDF (origen arriba a la izquierda) ---------- */

const fmt = (value: number) => (Math.round(value * 1000) / 1000).toString();
const colorOp = (color: Rgb) => `${fmt(color[0] / 255)} ${fmt(color[1] / 255)} ${fmt(color[2] / 255)}`;
const py = (y: number) => PAGE_H - y;

function pdfLiteral(bytes: number[]) {
  let out = "(";
  for (const byte of bytes) {
    if (byte === 0x28 || byte === 0x29 || byte === 0x5C) out += `\\${String.fromCharCode(byte)}`;
    else if (byte >= 32 && byte <= 126) out += String.fromCharCode(byte);
    else out += `\\${byte.toString(8).padStart(3, "0")}`;
  }
  return `${out})`;
}

class Canvas {
  ops: string[] = [];

  rect(x: number, y: number, w: number, h: number, fill: Rgb, radius = 0) {
    if (radius <= 0) {
      this.ops.push(`${colorOp(fill)} rg ${fmt(x)} ${fmt(py(y + h))} ${fmt(w)} ${fmt(h)} re f`);
      return;
    }
    this.roundRectPath(x, y, w, h, radius);
    this.ops.push(`${colorOp(fill)} rg f`);
  }

  roundRectPath(x: number, y: number, w: number, h: number, radius: number) {
    const r = Math.min(radius, w / 2, h / 2);
    const k = 0.5522847498 * r;
    const top = py(y);
    const bottom = py(y + h);
    const left = x;
    const right = x + w;
    this.ops.push(
      `${fmt(left + r)} ${fmt(top)} m`,
      `${fmt(right - r)} ${fmt(top)} l`,
      `${fmt(right - r + k)} ${fmt(top)} ${fmt(right)} ${fmt(top - r + k)} ${fmt(right)} ${fmt(top - r)} c`,
      `${fmt(right)} ${fmt(bottom + r)} l`,
      `${fmt(right)} ${fmt(bottom + r - k)} ${fmt(right - r + k)} ${fmt(bottom)} ${fmt(right - r)} ${fmt(bottom)} c`,
      `${fmt(left + r)} ${fmt(bottom)} l`,
      `${fmt(left + r - k)} ${fmt(bottom)} ${fmt(left)} ${fmt(bottom + r - k)} ${fmt(left)} ${fmt(bottom + r)} c`,
      `${fmt(left)} ${fmt(top - r)} l`,
      `${fmt(left)} ${fmt(top - r + k)} ${fmt(left + r - k)} ${fmt(top)} ${fmt(left + r)} ${fmt(top)} c`,
      "h",
    );
  }

  roundRect(x: number, y: number, w: number, h: number, radius: number, options: { fill?: Rgb; stroke?: Rgb; lineWidth?: number }) {
    this.roundRectPath(x, y, w, h, radius);
    if (options.fill) this.ops.push(`${colorOp(options.fill)} rg`);
    if (options.stroke) this.ops.push(`${colorOp(options.stroke)} RG ${fmt(options.lineWidth ?? 1)} w`);
    if (options.fill && options.stroke) this.ops.push("B");
    else if (options.fill) this.ops.push("f");
    else if (options.stroke) this.ops.push("S");
  }

  line(x1: number, y1: number, x2: number, y2: number, color: Rgb, width = 1) {
    this.ops.push(`${colorOp(color)} RG ${fmt(width)} w ${fmt(x1)} ${fmt(py(y1))} m ${fmt(x2)} ${fmt(py(y2))} l S`);
  }

  circle(cx: number, cy: number, r: number, options: { fill?: Rgb; stroke?: Rgb; lineWidth?: number }) {
    const k = 0.5522847498 * r;
    const y = py(cy);
    this.ops.push(
      `${fmt(cx - r)} ${fmt(y)} m`,
      `${fmt(cx - r)} ${fmt(y + k)} ${fmt(cx - k)} ${fmt(y + r)} ${fmt(cx)} ${fmt(y + r)} c`,
      `${fmt(cx + k)} ${fmt(y + r)} ${fmt(cx + r)} ${fmt(y + k)} ${fmt(cx + r)} ${fmt(y)} c`,
      `${fmt(cx + r)} ${fmt(y - k)} ${fmt(cx + k)} ${fmt(y - r)} ${fmt(cx)} ${fmt(y - r)} c`,
      `${fmt(cx - k)} ${fmt(y - r)} ${fmt(cx - r)} ${fmt(y - k)} ${fmt(cx - r)} ${fmt(y)} c`,
      "h",
    );
    if (options.fill) this.ops.push(`${colorOp(options.fill)} rg`);
    if (options.stroke) this.ops.push(`${colorOp(options.stroke)} RG ${fmt(options.lineWidth ?? 1)} w`);
    if (options.fill && options.stroke) this.ops.push("B");
    else if (options.fill) this.ops.push("f");
    else if (options.stroke) this.ops.push("S");
  }

  star(cx: number, cy: number, outer: number, fill: Rgb) {
    const inner = outer * 0.44;
    const points: string[] = [];
    for (let index = 0; index < 10; index += 1) {
      const radius = index % 2 === 0 ? outer : inner;
      const angle = -Math.PI / 2 + (index * Math.PI) / 5;
      const x = cx + Math.cos(angle) * radius;
      const y = cy + Math.sin(angle) * radius;
      points.push(`${fmt(x)} ${fmt(py(y))} ${index === 0 ? "m" : "l"}`);
    }
    this.ops.push(`${colorOp(fill)} rg ${points.join(" ")} h f`);
  }

  text(
    value: string,
    x: number,
    baselineY: number,
    options: { font: FontKey; size: number; color: Rgb; align?: "left" | "center" | "right"; charSpace?: number },
  ) {
    if (!value) return;
    const { font, size, color, align = "left", charSpace = 0 } = options;
    const width = measureText(value, font, size, charSpace);
    let drawX = x;
    if (align === "center") drawX = x - width / 2;
    else if (align === "right") drawX = x - width;
    const literal = pdfLiteral(winAnsiBytes(value));
    this.ops.push(
      `BT /${FONT_REF[font]} ${fmt(size)} Tf ${fmt(charSpace)} Tc ${colorOp(color)} rg 1 0 0 1 ${fmt(drawX)} ${fmt(py(baselineY))} Tm ${literal} Tj ET`,
    );
  }
}

/* ---------- Paletas auxiliares ---------- */

const TAG_TONES: Record<RecapPdfTagTone, { bg: Rgb; text: Rgb }> = {
  gold: { bg: rgb("#F7EAC8"), text: rgb("#8C6214") },
  acid: { bg: rgb("#E9F6CF"), text: rgb("#486A12") },
  coral: { bg: COLORS.coralBg, text: rgb("#AE4734") },
  dropped: { bg: COLORS.droppedBg, text: COLORS.droppedDark },
  neutral: { bg: COLORS.neutralBg, text: COLORS.neutralText },
};

function statColor(tone: RecapPdfTone | undefined) {
  if (tone === "dropped") return COLORS.dropped;
  if (tone === "acid") return COLORS.acidDark;
  if (tone === "gold") return COLORS.goldDark;
  return COLORS.ink;
}

/* ---------- Composición del recap ---------- */

export function renderRecapPdf(data: RecapPdfData): Uint8Array {
  const pages: Canvas[] = [];
  let canvas = new Canvas();
  pages.push(canvas);
  let cursorY = 0;

  const startPage = () => {
    canvas = new Canvas();
    pages.push(canvas);
    // Cabecera discreta en páginas de continuación.
    canvas.rect(MARGIN, 29, 4, 10, COLORS.acidDark);
    const label = data.scope === "year" && data.year ? `RECAP ${data.year} · ALEJANDRÍA` : "RECAP TOTAL · ALEJANDRÍA";
    canvas.text(label, MARGIN + 12, 37.5, { font: "sansBold", size: 7.2, color: COLORS.subtle, charSpace: 1.2 });
    canvas.line(MARGIN, 48, PAGE_W - MARGIN, 48, COLORS.line, 0.6);
    cursorY = 64;
  };

  const ensure = (height: number) => {
    if (cursorY + height > BOTTOM_LIMIT) startPage();
  };

  /* ----- Fondo y cabecera de la primera página ----- */
  const drawPageBackground = (pageCanvas: Canvas) => {
    pageCanvas.rect(0, 0, PAGE_W, PAGE_H, COLORS.paper);
  };

  drawPageBackground(canvas);
  const headerH = 148;
  canvas.rect(0, 0, PAGE_W, headerH, COLORS.dark);
  if (data.scope === "year" && data.year) {
    canvas.text(String(data.year), PAGE_W - MARGIN + 8, headerH - 34, {
      font: "serifBold",
      size: 88,
      color: COLORS.darkGhost,
      align: "right",
    });
  } else {
    canvas.circle(PAGE_W - MARGIN - 44, 80, 36, { stroke: COLORS.darkGhostLine, lineWidth: 1.6 });
    canvas.circle(PAGE_W - MARGIN - 82, 80, 36, { stroke: COLORS.darkGhostLine, lineWidth: 1.6 });
  }
  canvas.rect(0, headerH - 3, PAGE_W, 3, COLORS.acid);
  canvas.rect(MARGIN, 32, 3, 96, COLORS.acid);
  canvas.text(data.eyebrow.toUpperCase(), MARGIN + 14, 41, {
    font: "sansBold",
    size: 8,
    color: COLORS.acid,
    charSpace: 1.6,
  });
  canvas.text(data.title, MARGIN + 14, 82, { font: "serifBold", size: 40, color: COLORS.onDark });
  canvas.text(truncateText(data.subtitle, "sans", 10.5, 340), MARGIN + 14, 103, {
    font: "sans",
    size: 10.5,
    color: COLORS.onDarkMuted,
  });
  canvas.text(`Generado el ${data.generatedOn}`, MARGIN + 14, 120, {
    font: "sans",
    size: 8,
    color: COLORS.onDarkSubtle,
  });

  /* ----- Tarjeta principal: libro del año / mejor valorado ----- */
  {
    const x = MARGIN;
    const y = 132;
    const w = CONTENT_W;
    const pad = 20;
    const hero = data.hero;
    if (hero.book) {
      const ratingBlockW = 88;
      const titleW = w - pad * 2 - ratingBlockW;
      const titleFit = fitWrapped(hero.book.title, "serifBold", titleW, 2, 21, 14);
      const titleLH = titleFit.size * 1.1;
      const titleFirst = y + 44;
      const authorBaseline = titleFirst + (titleFit.lines.length - 1) * titleLH + 17;
      const detailBaseline = authorBaseline + 12.5;
      const cardH = Math.max(102, detailBaseline - y + 12 + (hero.note ? 12 : 0));

      canvas.roundRect(x, y, w, cardH, 8, { fill: COLORS.goldBg, stroke: COLORS.goldLine, lineWidth: 1 });
      canvas.rect(x + 1, y + 11, 4, cardH - 22, COLORS.gold);
      canvas.text(hero.label.toUpperCase(), x + pad, y + 20, {
        font: "sansBold",
        size: 8,
        color: COLORS.goldDark,
        charSpace: 1.3,
      });
      titleFit.lines.forEach((line, index) => {
        canvas.text(line, x + pad, titleFirst + index * titleLH, {
          font: "serifBold",
          size: titleFit.size,
          color: COLORS.ink,
        });
      });
      canvas.text(truncateText(hero.book.author, "sans", 10, titleW), x + pad, authorBaseline, {
        font: "sans",
        size: 10,
        color: COLORS.muted,
      });
      if (hero.book.detail) {
        canvas.text(truncateText(hero.book.detail, "sans", 8.4, w - pad * 2), x + pad, detailBaseline, {
          font: "sans",
          size: 8.4,
          color: COLORS.subtle,
        });
      }
      if (hero.book.rating !== null) {
        const ratingX = x + w - pad - 62;
        const ratingY = y + 40;
        canvas.star(ratingX + 6, ratingY - 6, 5.5, COLORS.gold);
        const ratingText = String(hero.book.rating);
        canvas.text(ratingText, ratingX + 16, ratingY, { font: "serifBold", size: 23, color: COLORS.goldDark });
        const numberWidth = measureText(ratingText, "serifBold", 23);
        canvas.text("/ 10", ratingX + 18 + numberWidth, ratingY - 1, { font: "sans", size: 8, color: COLORS.goldDark });
        canvas.text("NOTA", ratingX + 16, ratingY + 12, { font: "sansBold", size: 6, color: COLORS.goldDark, charSpace: 0.9 });
      }
      if (hero.note) {
        canvas.text(truncateText(hero.note, "sans", 7.4, w - pad * 2), x + pad, y + cardH - 8, {
          font: "sans",
          size: 7.4,
          color: COLORS.muted,
        });
      }
      cursorY = y + cardH + 12;
    } else {
      const cardH = 96;
      canvas.roundRect(x, y, w, cardH, 8, { fill: COLORS.goldBg, stroke: COLORS.goldLine, lineWidth: 1 });
      canvas.rect(x + 1, y + 11, 4, cardH - 22, COLORS.gold);
      canvas.text(hero.label.toUpperCase(), x + pad, y + 20, {
        font: "sansBold",
        size: 8,
        color: COLORS.goldDark,
        charSpace: 1.3,
      });
      canvas.text(truncateText(hero.emptyNote, "serifBold", 17, w - pad * 2), x + pad, y + 47, {
        font: "serifBold",
        size: 17,
        color: COLORS.ink,
      });
      canvas.text("Aún no hay un libro destacado en este periodo.", x + pad, y + 67, {
        font: "sans",
        size: 8.5,
        color: COLORS.muted,
      });
      cursorY = y + cardH + 12;
    }
  }

  /* ----- Rejilla de cifras clave ----- */
  {
    const gap = 8;
    const cols = 4;
    const cardW = (CONTENT_W - gap * (cols - 1)) / cols;
    const cardH = 62;
    const rows = Math.ceil(data.stats.length / cols);
    const gridH = rows * cardH + Math.max(0, rows - 1) * gap;
    ensure(gridH);
    data.stats.forEach((stat, index) => {
      const col = index % cols;
      const row = Math.floor(index / cols);
      const x = MARGIN + col * (cardW + gap);
      const y = cursorY + row * (cardH + gap);
      drawStatCard(canvas, stat, x, y, cardW, cardH);
    });
    cursorY += gridH + 14;
  }

  /* ----- Libros destacados ----- */
  if (data.featured.length) {
    const sectionHeaderH = 26;
    const firstLayout = featuredRowLayout(data.featured[0], CONTENT_W);
    ensure(sectionHeaderH + firstLayout.height + 12);
    drawSectionHeader(canvas, "Libros destacados", `${data.featured.length} ${data.featured.length === 1 ? "destacado" : "destacados"}`, cursorY);
    cursorY += sectionHeaderH;
    data.featured.forEach((book, index) => {
      const layout = featuredRowLayout(book, CONTENT_W);
      ensure(layout.height + 5);
      drawFeaturedRow(canvas, book, index, MARGIN, cursorY, CONTENT_W, layout);
      cursorY += layout.height + 5;
    });
    cursorY += 3;
  }

  /* ----- Paneles: autor más leído + abandonados ----- */
  {
    const gap = 12;
    const panelW = (CONTENT_W - gap) / 2;
    const authorLayout = authorPanelLayout(data, panelW);
    const droppedLayout = droppedPanelLayout(data);
    const panelH = Math.max(authorLayout.height, droppedLayout.height, 106);
    ensure(panelH);
    const leftX = MARGIN;
    const rightX = MARGIN + panelW + gap;
    canvas.roundRect(leftX, cursorY, panelW, panelH, 8, { fill: COLORS.card, stroke: COLORS.line, lineWidth: 0.8 });
    canvas.rect(leftX + 13, cursorY + 12, 20, 2.5, COLORS.acidDark);
    canvas.roundRect(rightX, cursorY, panelW, panelH, 8, { fill: COLORS.card, stroke: COLORS.line, lineWidth: 0.8 });
    canvas.rect(rightX + 13, cursorY + 12, 20, 2.5, COLORS.dropped);
    drawAuthorPanel(canvas, data, leftX, cursorY, panelW, authorLayout);
    drawDroppedPanel(canvas, data, rightX, cursorY, panelW, droppedLayout);
    cursorY += panelH + 8;
  }

  /* ----- Nota al pie ----- */
  if (data.footnote) {
    const lines = wrapText(data.footnote, "sans", 7.4, CONTENT_W);
    const noteH = lines.length * 10;
    ensure(noteH);
    lines.forEach((line, index) => {
      canvas.text(line, MARGIN, cursorY + 8 + index * 10, { font: "sans", size: 7.4, color: COLORS.subtle });
    });
    cursorY += noteH;
  }

  // Asegura el fondo de las páginas creadas después de la primera.
  for (let index = 1; index < pages.length; index += 1) {
    const page = pages[index];
    page.ops.unshift(`${colorOp(COLORS.paper)} rg 0 0 ${fmt(PAGE_W)} ${fmt(PAGE_H)} re f`);
  }

  // Pie de página en todas.
  const totalPages = pages.length;
  pages.forEach((page, index) => {
    page.line(MARGIN, PAGE_H - 40, PAGE_W - MARGIN, PAGE_H - 40, COLORS.line, 0.6);
    const left = data.scope === "year" && data.year ? `Alejandría · Recap ${data.year}` : "Alejandría · Recap total";
    page.text(left, MARGIN, PAGE_H - 26, { font: "sansBold", size: 7, color: COLORS.subtle, charSpace: 0.6 });
    page.text(`Página ${index + 1} de ${totalPages}`, PAGE_W - MARGIN, PAGE_H - 26, {
      font: "sans",
      size: 7,
      color: COLORS.subtle,
      align: "right",
    });
  });

  return assemblePdf(pages, data);
}

function drawStatCard(canvas: Canvas, stat: RecapPdfStat, x: number, y: number, w: number, h: number) {
  canvas.roundRect(x, y, w, h, 6, { fill: COLORS.card, stroke: COLORS.line, lineWidth: 0.8 });
  const innerW = w - 20;
  canvas.text(truncateText(stat.label.toUpperCase(), "sansBold", 6.2, innerW, 0.5), x + 10, y + 15.5, {
    font: "sansBold",
    size: 6.2,
    color: COLORS.subtle,
    charSpace: 0.5,
  });
  const valueColor = statColor(stat.tone);
  const valueSize = fitFontSize(stat.value, "serifBold", 19.5, 11, innerW);
  canvas.text(stat.value, x + 10, y + 38, { font: "serifBold", size: valueSize, color: valueColor });
  canvas.text(truncateText(stat.note, "sans", 6.8, innerW), x + 10, y + 52.5, {
    font: "sans",
    size: 6.8,
    color: COLORS.muted,
  });
}

function drawSectionHeader(canvas: Canvas, title: string, meta: string | undefined, y: number) {
  canvas.rect(MARGIN, y + 1, 4, 12, COLORS.acidDark);
  canvas.text(title, MARGIN + 12, y + 12, { font: "serifBold", size: 15.5, color: COLORS.ink });
  if (meta) {
    canvas.text(meta.toUpperCase(), PAGE_W - MARGIN, y + 11.5, {
      font: "sansBold",
      size: 6.6,
      color: COLORS.subtle,
      align: "right",
      charSpace: 0.8,
    });
  }
  canvas.line(MARGIN, y + 19, PAGE_W - MARGIN, y + 19, COLORS.line, 0.7);
}

/* ---------- Filas de libros destacados ---------- */

function featuredRowLayout(book: RecapPdfFeaturedBook, width: number) {
  const padX = 12;
  const rankW = 22;
  const rightW = 104;
  const titleW = width - padX * 2 - rankW - rightW - 8;
  const titleFit = fitWrapped(book.title, "sansBold", titleW, 2, 10.2, 8.6);
  const lineH = titleFit.size * 1.2;
  const titleFirst = 14.5;
  const authorBaseline = titleFirst + (titleFit.lines.length - 1) * lineH + 12.5;
  const height = Math.max(43, authorBaseline + 9.5);
  return { titleFit, lineH, titleFirst, authorBaseline, height, titleW };
}

function drawFeaturedRow(
  canvas: Canvas,
  book: RecapPdfFeaturedBook,
  index: number,
  x: number,
  y: number,
  width: number,
  layout: ReturnType<typeof featuredRowLayout>,
) {
  canvas.roundRect(x, y, width, layout.height, 6, { fill: COLORS.card, stroke: COLORS.line, lineWidth: 0.8 });
  const padX = 12;
  const rankW = 22;
  // Número editorial discreto a la izquierda.
  canvas.text(String(index + 1).padStart(2, "0"), x + padX, y + 18, {
    font: "serifBold",
    size: 11,
    color: COLORS.subtle,
  });
  const titleX = x + padX + rankW;
  layout.titleFit.lines.forEach((line, index) => {
    canvas.text(line, titleX, y + layout.titleFirst + index * layout.lineH, {
      font: "sansBold",
      size: layout.titleFit.size,
      color: COLORS.ink,
    });
  });
  const author = book.pages ? `${book.author} · ${book.pages.toLocaleString("es")} págs.` : book.author;
  canvas.text(truncateText(author, "sans", 8.2, layout.titleW), titleX, y + layout.authorBaseline, {
    font: "sans",
    size: 8.2,
    color: COLORS.muted,
  });

  // Nota a la derecha.
  if (book.rating !== null) {
    const ratingText = `${book.rating}/10`;
    const textW = measureText(ratingText, "sansBold", 9.4);
    const totalW = 8 + 4 + textW;
    const startX = x + width - padX - totalW;
    canvas.star(startX + 4, y + 15.5, 3.8, COLORS.gold);
    canvas.text(ratingText, startX + 12, y + 19, { font: "sansBold", size: 9.4, color: COLORS.ink });
  } else {
    canvas.text("Sin nota", x + width - padX, y + 18.5, { font: "sans", size: 7.8, color: COLORS.subtle, align: "right" });
  }

  // Etiqueta.
  const tone = TAG_TONES[book.tagTone];
  const tagLabel = book.tag.toUpperCase();
  const tagW = measureText(tagLabel, "sansBold", 6, 0.45) + 12;
  const tagX = x + width - padX - tagW;
  const tagY = y + layout.height - 18;
  canvas.roundRect(tagX, tagY, tagW, 13, 6.5, { fill: tone.bg });
  canvas.text(tagLabel, tagX + 6, tagY + 8.6, {
    font: "sansBold",
    size: 6,
    color: tone.text,
    charSpace: 0.45,
  });
}

/* ---------- Paneles inferiores ---------- */

function authorPanelLayout(data: RecapPdfData, width: number) {
  const pad = 13;
  const innerW = width - pad * 2;
  const author = data.topAuthor;
  if (!author) {
    return {
      height: 104,
      nameFit: { size: 16, lines: ["—"] },
      nameLH: 18,
      countBaseline: 60,
      books: [] as string[],
      listFirst: 0,
      rest: 0,
      restBaseline: 0,
      footerBaseline: 78,
    };
  }
  const nameFit = fitWrapped(author.name, "serifBold", innerW - 2, 2, 17, 12.5);
  const nameLH = nameFit.size * 1.1;
  const nameFirstBaseline = 43;
  const countBaseline = nameFirstBaseline + (nameFit.lines.length - 1) * nameLH + 17;
  const books = author.books.slice(0, 3);
  const rest = Math.max(0, author.books.length - books.length);
  const listFirst = countBaseline + 16;
  const afterList = books.length ? listFirst + books.length * 12.5 : countBaseline + 1;
  const restBaseline = rest ? afterList : 0;
  const footerBaseline = books.length
    ? afterList + (rest ? 11 : 0) + 15
    : countBaseline + 17;
  return {
    height: footerBaseline + 9,
    nameFit,
    nameLH,
    countBaseline,
    books,
    listFirst,
    rest,
    restBaseline,
    footerBaseline,
  };
}

function drawAuthorPanel(
  canvas: Canvas,
  data: RecapPdfData,
  x: number,
  y: number,
  width: number,
  layout: ReturnType<typeof authorPanelLayout>,
) {
  const pad = 13;
  const innerW = width - pad * 2;
  canvas.text("AUTOR MÁS LEÍDO", x + pad, y + 24, {
    font: "sansBold",
    size: 6.8,
    color: COLORS.acidDark,
    charSpace: 1,
  });
  const author = data.topAuthor;
  if (!author) {
    canvas.text("—", x + pad, y + 48, { font: "serifBold", size: 20, color: COLORS.muted });
    canvas.text("Sin autores todavía en este periodo.", x + pad, y + 67, { font: "sans", size: 8.2, color: COLORS.muted });
    return;
  }
  layout.nameFit.lines.forEach((line, index) => {
    canvas.text(line, x + pad, y + 43 + index * layout.nameLH, {
      font: "serifBold",
      size: layout.nameFit.size,
      color: COLORS.ink,
    });
  });
  canvas.text(`${author.count} ${author.count === 1 ? "libro leído" : "libros leídos"}`, x + pad, y + layout.countBaseline, {
    font: "sansBold",
    size: 9,
    color: COLORS.acidDark,
  });
  layout.books.forEach((title, index) => {
    const lineY = y + layout.listFirst + index * 12.5;
    canvas.circle(x + pad + 3, lineY - 3, 1.4, { fill: COLORS.acidDark });
    canvas.text(truncateText(title, "sans", 8.2, innerW - 12), x + pad + 10, lineY, {
      font: "sans",
      size: 8.2,
      color: COLORS.ink,
    });
  });
  if (layout.rest > 0) {
    canvas.text(`y ${layout.rest} ${layout.rest === 1 ? "libro más" : "libros más"}`, x + pad + 10, y + layout.restBaseline, {
      font: "sansItalic",
      size: 7.6,
      color: COLORS.subtle,
    });
  }
  const period = data.scope === "year" && data.year ? ` en ${data.year}` : " en total";
  canvas.text(`${author.distinct} ${author.distinct === 1 ? "autor distinto" : "autores distintos"}${period}`, x + pad, y + layout.footerBaseline, {
    font: "sans",
    size: 7.4,
    color: COLORS.subtle,
  });
}

function droppedPanelLayout(data: RecapPdfData) {
  const books = data.dropped.books;
  if (!data.dropped.count || !books.length) return { height: 104, itemStart: 0, rest: 0 };
  const rest = Math.max(0, data.dropped.count - books.length);
  const itemStart = 58;
  const height = itemStart + books.length * 21 + (rest ? 13 : 0) + 9;
  return { height, itemStart, rest };
}

function drawDroppedPanel(
  canvas: Canvas,
  data: RecapPdfData,
  x: number,
  y: number,
  width: number,
  layout: ReturnType<typeof droppedPanelLayout>,
) {
  const pad = 13;
  const innerW = width - pad * 2;
  canvas.text("LIBROS ABANDONADOS", x + pad, y + 24, {
    font: "sansBold",
    size: 6.8,
    color: COLORS.dropped,
    charSpace: 1,
  });
  const { dropped, scope, year } = data;
  if (!dropped.count) {
    canvas.text("Ninguno", x + pad, y + 48, { font: "serifBold", size: 20, color: COLORS.muted });
    const message = scope === "year" && year
      ? `No abandonaste ningún libro en ${year}.`
      : "No has abandonado ningún libro.";
    canvas.text(message, x + pad, y + 67, { font: "sans", size: 8.2, color: COLORS.muted });
    canvas.text("0 págs. leídas de libros abandonados", x + pad, y + 83, { font: "sans", size: 7.4, color: COLORS.subtle });
    return;
  }
  const countText = String(dropped.count);
  canvas.text(countText, x + pad, y + 51, { font: "serifBold", size: 26, color: COLORS.dropped });
  const countW = measureText(countText, "serifBold", 26);
  canvas.text(dropped.count === 1 ? "libro abandonado" : "libros abandonados", x + pad + countW + 8, y + 41, {
    font: "sansBold",
    size: 8.2,
    color: COLORS.ink,
  });
  canvas.text(
    dropped.pages > 0 ? `${dropped.pages.toLocaleString("es")} págs. leídas` : "sin páginas registradas",
    x + pad + countW + 8,
    y + 52,
    { font: "sans", size: 7.8, color: COLORS.muted },
  );
  const itemStart = layout.itemStart || 58;
  const list = dropped.books;
  list.forEach((book, index) => {
    const itemY = y + itemStart + index * 21;
    const percent = `${book.progress} %`;
    const percentW = measureText(percent, "sansBold", 7.2);
    canvas.text(truncateText(book.title, "sans", 8.2, innerW - percentW - 8), x + pad, itemY + 7.5, {
      font: "sans",
      size: 8.2,
      color: COLORS.ink,
    });
    canvas.text(percent, x + width - pad, itemY + 7.5, {
      font: "sansBold",
      size: 7.2,
      color: COLORS.droppedDark,
      align: "right",
    });
    const trackW = innerW;
    const barW = Math.max(0, Math.min(1, book.progress / 100)) * trackW;
    canvas.roundRect(x + pad, itemY + 11.5, trackW, 2.8, 1.4, { fill: COLORS.droppedTrack });
    if (barW > 0) canvas.roundRect(x + pad, itemY + 11.5, Math.max(barW, 2), 2.8, 1.4, { fill: COLORS.dropped });
  });
  const rest = "rest" in layout ? layout.rest ?? 0 : 0;
  if (rest > 0) {
    const restY = y + itemStart + list.length * 21 + 8;
    canvas.text(`y ${rest} ${rest === 1 ? "libro más" : "libros más"}`, x + pad, restY, {
      font: "sansItalic",
      size: 7.6,
      color: COLORS.subtle,
    });
  }
}

/* ---------- Ensamblado del archivo PDF ---------- */

function assemblePdf(pages: Canvas[], data: RecapPdfData): Uint8Array {
  const total = pages.length;
  const firstFontId = 3 + total * 2;
  const infoId = firstFontId + FONT_ORDER.length;
  const objects: string[] = [];

  objects.push("<< /Type /Catalog /Pages 2 0 R >>");
  const kids = pages.map((_, index) => `${3 + index * 2} 0 R`).join(" ");
  objects.push(`<< /Type /Pages /Kids [${kids}] /Count ${total} >>`);

  pages.forEach((page, index) => {
    const content = page.ops.join("\n");
    const contentId = 4 + index * 2;
    const fonts = FONT_ORDER.map((font, fontIndex) => `/${FONT_REF[font]} ${firstFontId + fontIndex} 0 R`).join(" ");
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${fmt(PAGE_W)} ${fmt(PAGE_H)}] /Resources << /Font << ${fonts} >> >> /Contents ${contentId} 0 R >>`,
    );
    objects.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  });

  FONT_ORDER.forEach((font) => {
    objects.push(`<< /Type /Font /Subtype /Type1 /BaseFont /${FONT_BASE[font]} /Encoding /WinAnsiEncoding >>`);
  });

  const infoTitle = pdfLiteral(winAnsiBytes(`${data.title} · Alejandría`));
  const infoCreator = pdfLiteral(winAnsiBytes("Alejandría"));
  objects.push(`<< /Title ${infoTitle} /Creator ${infoCreator} /Producer ${infoCreator} >>`);

  let pdf = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
  const offsets: number[] = [0];
  objects.forEach((body, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let index = 1; index <= objects.length; index += 1) {
    pdf += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${infoId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  const bytes = new Uint8Array(pdf.length);
  for (let index = 0; index < pdf.length; index += 1) bytes[index] = pdf.charCodeAt(index) & 0xFF;
  return bytes;
}
