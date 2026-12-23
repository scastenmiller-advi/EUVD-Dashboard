import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import Board from "./board";

export const dynamic = "force-dynamic";

export default async function Home() {
  const session = await getSession();
  if (!session) redirect("/login");

  return (
    <main className="container wide">
      <Board email={session.email} />
    </main>
  );
}
