import { NextResponse } from "next/server";
import { z } from "zod";
import { callN8n } from "@/lib/n8n";
import { isSameOrigin } from "@/lib/session";

const schema = z.object({ email: z.string().trim().toLowerCase().email().max(254) });

export async function POST(req: Request) {
  if (!(await isSameOrigin())) return NextResponse.json({ ok: false }, { status: 403 });

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Vul een geldig e-mailadres in." }, { status: 400 });
  }

  try {
    // n8n controleert de allowlist en mailt de code. Het antwoord is altijd neutraal.
    await callN8n("euvd-auth", { action: "request", email: parsed.data.email });
  } catch (err) {
    console.error("auth request failed", err);
    return NextResponse.json({ ok: false, error: "De server is tijdelijk niet bereikbaar. Probeer het later opnieuw." }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
