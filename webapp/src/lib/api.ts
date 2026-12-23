import "server-only";
import { NextResponse } from "next/server";
import { callN8n } from "./n8n";
import { getSession, isSameOrigin } from "./session";

/** Geeft een foutantwoord terug als er geen sessie is (of bij schrijven: geen geldige origin). */
export async function denyUnlessAllowed(write: boolean): Promise<NextResponse | null> {
  if (!(await getSession())) return NextResponse.json({ ok: false }, { status: 401 });
  if (write && !(await isSameOrigin())) return NextResponse.json({ ok: false }, { status: 403 });
  return null;
}

type BoardReply = { ok?: boolean; error?: string; apps?: number; techs?: number; [k: string]: unknown };

/** Roept de board-webhook aan en vertaalt het antwoord naar een HTTP-response. */
export async function boardCall(body: Record<string, unknown>, failMessage: string): Promise<NextResponse> {
  try {
    const data = await callN8n<BoardReply>("euvd-board", body);
    if (data.ok === true) return NextResponse.json(data);
    if (data.error === "in_use") {
      return NextResponse.json(
        {
          ok: false,
          error: `Deze stack heeft nog ${data.apps ?? 0} applicatie(s) en ${data.techs ?? 0} technologie(en). Verplaats of verwijder die eerst.`,
        },
        { status: 409 },
      );
    }
    return NextResponse.json({ ok: false, error: failMessage }, { status: 400 });
  } catch (err) {
    console.error("board call failed", body.action, err);
    return NextResponse.json({ ok: false, error: failMessage }, { status: 502 });
  }
}

export function firstIssue(error: { issues: { message: string }[] }): string {
  return error.issues[0]?.message ?? "Ongeldige invoer.";
}
