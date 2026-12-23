"use client";

import { useCallback, useEffect, useState } from "react";
import AppHeader from "./app-header";
import { useApi } from "@/lib/use-api";
import type { Stack, Vendor } from "@/lib/types";

export default function VendorManager({ email }: { email: string }) {
  const api = useApi();
  const [items, setItems] = useState<Vendor[] | null>(null);
  const [stacks, setStacks] = useState<Stack[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [vendor, setVendor] = useState("");
  const [products, setProducts] = useState("");
  const [stackId, setStackId] = useState(0);

  const [editId, setEditId] = useState<number | null>(null);
  const [editVendor, setEditVendor] = useState("");
  const [editProducts, setEditProducts] = useState("");
  const [editStackId, setEditStackId] = useState(0);

  const stackName = (id: number) => stacks.find((s) => s.id === id)?.name;

  const load = useCallback(async () => {
    try {
      const [vendors, board] = await Promise.all([api("/api/vendors"), api("/api/board")]);
      setItems(vendors.items ?? []);
      setStacks(board.stacks ?? []);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
      setItems((prev) => prev ?? []);
    }
  }, [api]);

  useEffect(() => { void load(); }, [load]);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      await load();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const ok = await run(() => api("/api/vendors", { method: "POST", body: JSON.stringify({ vendor, products, stackId }) }));
    if (ok) { setVendor(""); setProducts(""); }
  }

  function startEdit(v: Vendor) {
    setEditId(v.id); setEditVendor(v.vendor); setEditProducts(v.products); setEditStackId(v.stackId);
  }

  async function save(id: number) {
    const ok = await run(() => api(`/api/vendors/${id}`, {
      method: "PUT",
      body: JSON.stringify({ vendor: editVendor, products: editProducts, stackId: editStackId }),
    }));
    if (ok) setEditId(null);
  }

  async function remove(v: Vendor) {
    const name = [v.vendor, v.products].filter(Boolean).join(" - ");
    if (!window.confirm(`"${name}" verwijderen uit de watchlist?`)) return;
    await run(() => api(`/api/vendors/${v.id}`, { method: "DELETE" }));
  }

  const stackSelect = (value: number, onChange: (n: number) => void, id: string) => (
    <select id={id} aria-label="Stack" value={value} onChange={(e) => onChange(Number(e.target.value))}>
      <option value={0}>(geen stack)</option>
      {stacks.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
    </select>
  );

  return (
    <>
      <AppHeader email={email} active="watchlist" />

      <section className="card">
        <h2>Zo werkt het filteren</h2>
        <p style={{ margin: "0 0 8px" }}>
          Elke regel is een filter. Je vult <strong>minimaal één</strong> van de velden Vendor en Producten in, en dat bepaalt wat er gemeld wordt:
        </p>
        <ul style={{ margin: "0 0 8px", paddingLeft: 20 }}>
          <li><strong>Alleen vendor</strong>: alle producten van die vendor, bijv. Vendor <em>Adobe</em>.</li>
          <li><strong>Alleen producten</strong>: die producten, bij elke vendor, bijv. Producten <em>nginx</em>.</li>
          <li><strong>Vendor én producten</strong>: alleen die producten van die vendor, bijv. Vendor <em>Microsoft</em> met Producten <em>Exchange</em>. Beide moeten dus kloppen (EN).</li>
        </ul>
        <p style={{ margin: "0 0 8px" }}>
          <strong>Meerdere waarden</strong> scheid je met een komma (of puntkomma), in beide velden. Bijvoorbeeld Producten <em>Acrobat, Photoshop</em>: een CVE wordt gemeld als het over <em>een van</em> die producten gaat (OF). Meerdere vendors werken hetzelfde.
        </p>
        <p className="muted" style={{ margin: 0 }}>
          Er wordt op hele woorden gematcht en hoofdletters maken niet uit: <em>HP</em> matcht niet op <em>PHP Group</em>. Meerdere regels samen vormen één watchlist: een CVE wordt gemeld zodra hij bij minstens één regel past.
        </p>
      </section>

      {error && <div className="msg error" role="alert">{error}</div>}

      <section className="card">
        <h2>Toevoegen</h2>
        <form onSubmit={add} className="row">
          <div className="grow">
            <label htmlFor="vendor">Vendor</label>
            <input id="vendor" maxLength={200} value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder="bijv. Adobe" />
          </div>
          <div className="grow">
            <label htmlFor="products">Producten (optioneel, komma-gescheiden)</label>
            <input id="products" maxLength={500} value={products} onChange={(e) => setProducts(e.target.value)} placeholder="bijv. Acrobat, Photoshop" />
          </div>
          <div>
            <label htmlFor="stack">Stack</label>
            {stackSelect(stackId, setStackId, "stack")}
          </div>
          <button className="primary" disabled={busy || !(vendor.trim() || products.trim())}>Toevoegen</button>
        </form>
      </section>

      <section className="card">
        <h2>Watchlist {items && `(${items.length})`}</h2>
        <table>
          <thead>
            <tr><th>Vendor</th><th>Producten</th><th>Stack</th><th /></tr>
          </thead>
          <tbody>
            {items === null && <tr><td className="empty" colSpan={4}>Laden...</td></tr>}
            {items?.length === 0 && <tr><td className="empty" colSpan={4}>Nog geen vendors of producten.</td></tr>}
            {items?.map((v) =>
              editId === v.id ? (
                <tr key={v.id}>
                  <td><input aria-label="Vendor" maxLength={200} value={editVendor} onChange={(e) => setEditVendor(e.target.value)} /></td>
                  <td><input aria-label="Producten" maxLength={500} value={editProducts} onChange={(e) => setEditProducts(e.target.value)} /></td>
                  <td>{stackSelect(editStackId, setEditStackId, `stack-${v.id}`)}</td>
                  <td className="actions">
                    <button className="primary" disabled={busy || !(editVendor.trim() || editProducts.trim())} onClick={() => save(v.id)}>Opslaan</button>
                    <button disabled={busy} onClick={() => setEditId(null)}>Annuleren</button>
                  </td>
                </tr>
              ) : (
                <tr key={v.id}>
                  <td>{v.vendor || <span className="muted">(alle vendors)</span>}</td>
                  <td>{v.products || <span className="muted">(alle producten)</span>}</td>
                  <td>{stackName(v.stackId) ?? <span className="muted">-</span>}</td>
                  <td className="actions">
                    <button disabled={busy} onClick={() => startEdit(v)}>Wijzigen</button>
                    <button className="danger" disabled={busy} onClick={() => remove(v)}>Verwijderen</button>
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </section>
    </>
  );
}
