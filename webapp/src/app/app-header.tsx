"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

// Zet op true om het tabblad "Applicaties" (/board) weer te tonen.
const SHOW_BOARD = false;

export default function AppHeader({ email, active }: { email: string; active: "board" | "watchlist" }) {
  const router = useRouter();

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  return (
    <>
      <header className="top">
        <div>
          <h1>EUVD Watchlist</h1>
          <p className="muted" style={{ margin: 0 }}>
            De leveranciers en producten die dagelijks op kwetsbaarheden (CVSS 7-10) worden gecontroleerd.
          </p>
        </div>
        <div className="who">
          {email}
          <br />
          <button className="link" onClick={logout}>Uitloggen</button>
        </div>
      </header>

      {SHOW_BOARD && (
        <nav className="tabs" aria-label="Weergave">
          <Link href="/board" className={active === "board" ? "active" : ""}>Applicaties</Link>
          <Link href="/watchlist" className={active === "watchlist" ? "active" : ""}>Watchlist</Link>
        </nav>
      )}
    </>
  );
}
