import { NextResponse } from "next/server";
import { z } from "zod";
import { boardCall, denyUnlessAllowed, firstIssue } from "@/lib/api";
import { STATUSES } from "@/lib/types";

const appInput = z.object({
  name: z.string().trim().min(1, "Vul een naam in.").max(100),
  description: z.string().trim().max(500).default(""),
  owner: z.string().trim().max(100).default(""),
  status: z.enum(STATUSES, { errorMap: () => ({ message: "Kies een geldige status." }) }),
  stackId: z.coerce.number().int().min(1, "Kies een stack."),
});

export async function POST(req: Request) {
  const denied = await denyUnlessAllowed(true);
  if (denied) return denied;

  const parsed = appInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: firstIssue(parsed.error) }, { status: 400 });
  return boardCall({ action: "app-create", ...parsed.data }, "Opslaan mislukt.");
}
