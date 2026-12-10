import { NextResponse } from "next/server";
import { parseBookChanges } from "@/lib/book-validation";
import { BOTY_DENIED_MESSAGES, canCrown, canUncrown, isBotyWindowOpen } from "@/lib/boty";
import { hasEditorSession } from "@/lib/editor-auth";
import { DEFAULT_TIMEZONE, describeChange, todayInZone } from "@/lib/reading-activity";
import { deleteBook, getBookState, getBotyState, logReadingActivity, updateBook } from "@/lib/supabase";

type Context = { params: Promise<{ id: string }> };

/** Regla del libro del año incumplida (se responde 403 con el motivo). */
class BotyDeniedError extends Error {}

/**
 * Libro del año: solo se concede, cambia o retira en diciembre, y solo a un libro leído ese mismo año.
 * (La pérdida automática de la insignia —libro ya no leído o de otro año— no pasa por aquí.)
 */
async function assertBotyAllowed(id: string, year: number | null) {
  const today = todayInZone(process.env.ALEJANDRIA_TIMEZONE || DEFAULT_TIMEZONE);
  const state = await getBotyState(id);
  if (!state) throw new Error("El libro no existe");
  if (year === null) {
    // Retirar: solo en diciembre y solo la del año en curso (los años anteriores quedan bloqueados).
    if (state.year && !canUncrown(state.year, today)) {
      throw new BotyDeniedError(isBotyWindowOpen(today) ? BOTY_DENIED_MESSAGES["locked-year"] : BOTY_DENIED_MESSAGES.closed);
    }
    return;
  }
  const verdict = canCrown({ status: state.status, finishedYear: state.finishedYear }, today);
  if (!verdict.ok) throw new BotyDeniedError(BOTY_DENIED_MESSAGES[verdict.reason]);
  if (verdict.year !== year) throw new BotyDeniedError(BOTY_DENIED_MESSAGES["other-year"]);
}

export async function PATCH(request: Request, { params }: Context) {
  if (!(await hasEditorSession())) return NextResponse.json({ error: "Edición bloqueada." }, { status: 401 });
  try {
    const { id } = await params;
    const changes = parseBookChanges(await request.json());
    if ("botyYear" in changes) await assertBotyAllowed(id, changes.botyYear ?? null);
    // Estado anterior, para saber qué avanzó (si falla, el guardado sigue adelante).
    const previous = await getBookState(id).catch(() => null);
    const book = await updateBook(id, changes);
    if (previous) {
      try {
        const change = describeChange(previous, changes);
        if (change) {
          const timeZone = process.env.ALEJANDRIA_TIMEZONE || DEFAULT_TIMEZONE;
          await logReadingActivity({ bookId: id, day: todayInZone(timeZone), ...change });
        }
      } catch (error) {
        // El historial es secundario: nunca debe impedir guardar el libro.
        console.error("No se pudo registrar la actividad de lectura:", error);
      }
    }
    return NextResponse.json(book);
  } catch (error) {
    if (error instanceof BotyDeniedError) return NextResponse.json({ error: error.message }, { status: 403 });
    const message = error instanceof Error ? error.message : "No se pudo actualizar";
    if (error instanceof SyntaxError || message.includes("válid") || message.includes("vacío")) {
      return NextResponse.json({ error: message }, { status: 400 });
    }
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: Context) {
  if (!(await hasEditorSession())) return NextResponse.json({ error: "Edición bloqueada." }, { status: 401 });
  try {
    const { id } = await params;
    await deleteBook(id);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo eliminar";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}