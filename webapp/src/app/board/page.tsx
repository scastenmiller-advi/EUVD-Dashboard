import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import Board from "../board";

export const dynamic = "force-dynamic";

// Tijdelijk verborgen: niet gelinkt in de navigatie (zie SHOW_BOARD in app-header.tsx).
export default async function BoardPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  return (
    <main className="container wide">
      <Board email={session.email} />
    </main>
  );
}
