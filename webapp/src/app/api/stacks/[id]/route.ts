import { NextResponse } from "next/server";
import { z } from "zod";
import { boardCall, denyUnlessAllowed, firstIssue } from "@/lib/api";

const idSchema = z.coerce.number().int().min(1);

const stackInput = z.object({
  name: z.string().trim().min(1, "Vul een naam in.").max(100),
  description: z.string().trim().max(500).default(""),
});

type Ctx = { params: Promise<{ id: string }> };

export async function PUT(req: Request, ctx: Ctx) {
  const denied = await denyUnlessAllowed(true);
  if (denied) return denied;
  const id = idSchema.safeParse((await ctx.params).id);
  if (!id.success) return NextResponse.json({ ok: false, error: "Ongeldig id." }, { status: 400 });

  const parsed = stackInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: firstIssue(parsed.error) }, { status: 400 });
  return boardCall({ action: "stack-update", id: id.data, ...parsed.data }, "Opslaan mislukt.");
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const denied = await denyUnlessAllowed(true);
  if (denied) return denied;
  const id = idSchema.safeParse((await ctx.params).id);
  if (!id.success) return NextResponse.json({ ok: false, error: "Ongeldig id." }, { status: 400 });
  return boardCall({ action: "stack-delete", id: id.data }, "Verwijderen mislukt.");
}
