import { NextResponse } from "next/server";
import { z } from "zod";
import { boardCall, denyUnlessAllowed, firstIssue } from "@/lib/api";

const stackInput = z.object({
  name: z.string().trim().min(1, "Vul een naam in.").max(100),
  description: z.string().trim().max(500).default(""),
});

export async function POST(req: Request) {
  const denied = await denyUnlessAllowed(true);
  if (denied) return denied;

  const parsed = stackInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: firstIssue(parsed.error) }, { status: 400 });
  return boardCall({ action: "stack-create", ...parsed.data }, "Opslaan mislukt.");
}
