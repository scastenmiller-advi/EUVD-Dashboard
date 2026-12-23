import { denyUnlessAllowed, boardCall } from "@/lib/api";

export async function GET() {
  const denied = await denyUnlessAllowed(false);
  if (denied) return denied;
  return boardCall({ action: "list" }, "Ophalen mislukt.");
}
