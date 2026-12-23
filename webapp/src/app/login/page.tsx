"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function post(url: string, body: unknown) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    return { ok: res.ok && data.ok === true, error: data.error };
  }

  async function requestCode(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const r = await post("/api/auth/request", { email });
    setBusy(false);
    if (r.ok) setStep("code");
    else setError(r.error ?? "Er ging iets mis.");
  }

  async function verifyCode(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const r = await post("/api/auth/verify", { email, code });
    if (r.ok) {
      router.replace("/");
      router.refresh();
      return;
    }
    setBusy(false);
    setError(r.error ?? "Er ging iets mis.");
  }

  return (
    <main className="container narrow">
      <div className="card">
        <h1>EUVD Watchlist</h1>
        <p className="muted">Log in met je e-mailadres. Je ontvangt een code van 6 cijfers.</p>

        {error && <div className="msg error" role="alert">{error}</div>}

        {step === "email" ? (
          <form onSubmit={requestCode}>
            <div className="field">
              <label htmlFor="email">E-mailadres</label>
              <input id="email" type="email" autoComplete="email" required autoFocus
                value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <button className="primary wide" disabled={busy}>{busy ? "Bezig..." : "Stuur code"}</button>
          </form>
        ) : (
          <form onSubmit={verifyCode}>
            <div className="msg ok">
              Als <strong>{email}</strong> bekend is, is er een code verstuurd. Die is 10 minuten geldig.
            </div>
            <div className="field">
              <label htmlFor="code">Code</label>
              <input id="code" className="code" inputMode="numeric" autoComplete="one-time-code"
                pattern="\d{6}" maxLength={6} required autoFocus
                value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
            </div>
            <button className="primary wide" disabled={busy || code.length !== 6}>
              {busy ? "Bezig..." : "Inloggen"}
            </button>
            <p style={{ marginTop: 14, textAlign: "center" }}>
              <button type="button" className="link" onClick={() => { setStep("email"); setCode(""); setError(null); }}>
                Ander e-mailadres of nieuwe code
              </button>
            </p>
          </form>
        )}
      </div>
    </main>
  );
}
