import { NextResponse } from "next/server";
import { destroySession, isSameOrigin } from "@/lib/session";

export async function POST() {
  if (!(await isSameOrigin())) return NextResponse.json({ ok: false }, { status: 403 });
  await destroySession();
  return NextResponse.json({ ok: true });
}
