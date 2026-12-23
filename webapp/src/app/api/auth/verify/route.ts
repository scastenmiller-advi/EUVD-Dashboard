import { NextResponse } from "next/server";
import { z } from "zod";
import { callN8n } from "@/lib/n8n";
import { createSession, isSameOrigin } from "@/lib/session";

const schema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  code: z.string().trim().regex(/^\d{6}$/),
});

export async function POST(req: Request) {
  if (!(await isSameOrigin())) return NextResponse.json({ ok: false }, { status: 403 });

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Vul de code van 6 cijfers in." }, { status: 400 });
  }

  let result: { ok?: boolean };
  try {
    result = await callN8n("euvd-auth", { action: "verify", ...parsed.data });
  } catch (err) {
    console.error("auth verify failed", err);
    return NextResponse.json({ ok: false, error: "De server is tijdelijk niet bereikbaar. Probeer het later opnieuw." }, { status: 502 });
  }

  if (result.ok !== true) {
    return NextResponse.json({ ok: false, error: "Deze code is onjuist of verlopen." }, { status: 401 });
  }

  await createSession(parsed.data.email);
  return NextResponse.json({ ok: true });
}
