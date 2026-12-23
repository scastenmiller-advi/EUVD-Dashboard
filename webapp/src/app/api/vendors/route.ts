import { NextResponse } from "next/server";
import { z } from "zod";
import { callN8n } from "@/lib/n8n";
import { getSession, isSameOrigin } from "@/lib/session";
import type { Vendor } from "@/lib/types";

const vendorInput = z
  .object({
    vendor: z.string().trim().max(200).default(""),
    products: z.string().trim().max(500).default(""),
    stack: z.string().trim().max(100).default(""), // vrije tekst
    stackId: z.coerce.number().int().min(0).default(0), // 0 = geen stack
  })
  .refine((v) => v.vendor || v.products, { message: "Vul een vendor of product in." });

type VendorList = { ok: boolean; items: Vendor[] };

export async function GET() {
  if (!(await getSession())) return NextResponse.json({ ok: false }, { status: 401 });
  try {
    const data = await callN8n<VendorList>("euvd-vendors", { action: "list" });
    return NextResponse.json({ ok: true, items: data.items ?? [] });
  } catch (err) {
    console.error("vendors list failed", err);
    return NextResponse.json({ ok: false, error: "Ophalen mislukt." }, { status: 502 });
  }
}

export async function POST(req: Request) {
  if (!(await getSession())) return NextResponse.json({ ok: false }, { status: 401 });
  if (!(await isSameOrigin())) return NextResponse.json({ ok: false }, { status: 403 });

  const parsed = vendorInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: parsed.error.issues[0]?.message ?? "Ongeldige invoer." }, { status: 400 });
  }
  try {
    await callN8n("euvd-vendors", { action: "create", ...parsed.data });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("vendor create failed", err);
    return NextResponse.json({ ok: false, error: "Opslaan mislukt." }, { status: 502 });
  }
}
