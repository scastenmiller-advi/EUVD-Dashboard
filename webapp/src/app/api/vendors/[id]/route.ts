import { NextResponse } from "next/server";
import { z } from "zod";
import { callN8n } from "@/lib/n8n";
import { getSession, isSameOrigin } from "@/lib/session";

const idSchema = z.coerce.number().int().min(1);

const updateInput = z
  .object({
    vendor: z.string().trim().max(200).default(""),
    products: z.string().trim().max(500).default(""),
    stack: z.string().trim().max(100).default(""), // vrije tekst
    stackId: z.coerce.number().int().min(0).default(0), // 0 = geen stack
  })
  .refine((v) => v.vendor || v.products, { message: "Vul een vendor of product in." });

type Ctx = { params: Promise<{ id: string }> };

async function guard(ctx: Ctx) {
  if (!(await getSession())) return { error: NextResponse.json({ ok: false }, { status: 401 }) };
  if (!(await isSameOrigin())) return { error: NextResponse.json({ ok: false }, { status: 403 }) };
  const id = idSchema.safeParse((await ctx.params).id);
  if (!id.success) return { error: NextResponse.json({ ok: false, error: "Ongeldig id." }, { status: 400 }) };
  return { id: id.data };
}

export async function PUT(req: Request, ctx: Ctx) {
  const g = await guard(ctx);
  if ("error" in g) return g.error;

  const parsed = updateInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: parsed.error.issues[0]?.message ?? "Ongeldige invoer." }, { status: 400 });
  }
  try {
    await callN8n("euvd-vendors", { action: "update", id: g.id, ...parsed.data });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("vendor update failed", err);
    return NextResponse.json({ ok: false, error: "Opslaan mislukt." }, { status: 502 });
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const g = await guard(ctx);
  if ("error" in g) return g.error;
  try {
    await callN8n("euvd-vendors", { action: "delete", id: g.id });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("vendor delete failed", err);
    return NextResponse.json({ ok: false, error: "Verwijderen mislukt." }, { status: 502 });
  }
}
