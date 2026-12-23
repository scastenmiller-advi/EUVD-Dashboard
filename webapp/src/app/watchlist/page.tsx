import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import VendorManager from "../vendor-manager";

export const dynamic = "force-dynamic";

export default async function WatchlistPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  return (
    <main className="container">
      <VendorManager email={session.email} />
    </main>
  );
}
