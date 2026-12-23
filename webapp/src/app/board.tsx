"use client";

import { useCallback, useEffect, useState } from "react";
import AppHeader from "./app-header";
import Modal from "./modal";
import { useApi } from "@/lib/use-api";
import { STATUSES, STATUS_LABEL, type App, type Stack, type Status, type Vendor } from "@/lib/types";

type Dialog =
  | { type: "stack"; item?: Stack }
  | { type: "app"; item?: App; stackId?: number }
  | { type: "tech"; stackId: number }
  | null;

export default function Board({ email }: { email: string }) {
  const api = useApi();
  const [stacks, setStacks] = useState<Stack[] | null>(null);
  const [apps, setApps] = useState<App[]>([]);
  const [techs, setTechs] = useState<Vendor[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);

  const load = useCallback(async () => {
    try {
      const [board, vendors] = await Promise.all([api("/api/board"), api("/api/vendors")]);
      setStacks(board.stacks ?? []);
      setApps(board.applications ?? []);
      setTechs(vendors.items ?? []);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
      setStacks((prev) => prev ?? []);
    }
  }, [api]);

  useEffect(() => { void load(); }, [load]);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      setDialog(null);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const send = (url: string, method: string, body?: unknown) =>
    api(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });

  function removeStack(s: Stack) {
    if (window.confirm(`Stack "${s.name}" verwijderen?`)) void run(() => send(`/api/stacks/${s.id}`, "DELETE"));
  }
  function removeApp(a: App) {
    if (window.confirm(`Applicatie "${a.name}" verwijderen?`)) void run(() => send(`/api/applications/${a.id}`, "DELETE"));
  }
  function removeTech(t: Vendor) {
    const name = [t.vendor, t.products].filter(Boolean).join(" - ");
    if (window.confirm(`"${name}" verwijderen? Dit haalt het ook uit de CVE-controle.`)) {
      void run(() => send(`/api/vendors/${t.id}`, "DELETE"));
    }
  }

  return (
    <>
      <AppHeader email={email} active="board" />

      {error && <div className="msg error" role="alert">{error}</div>}

      <div className="toolbar">
        <button className="primary" disabled={busy} onClick={() => setDialog({ type: "stack" })}>+ Stack</button>
        <button disabled={busy || !stacks?.length} title={stacks?.length ? "" : "Maak eerst een stack aan"}
          onClick={() => setDialog({ type: "app" })}>+ Applicatie</button>
      </div>

      {stacks === null && <p className="muted">Laden...</p>}
      {stacks?.length === 0 && (
        <div className="card empty-state">
          <h2>Nog geen stacks</h2>
          <p className="muted">Maak een stack aan (bijv. &quot;Windows + SQL Server&quot;) en voeg daaraan applicaties en technologieën toe.</p>
        </div>
      )}

      <div className="board">
        {stacks?.map((s) => {
          const sApps = apps.filter((a) => a.stackId === s.id);
          const sTechs = techs.filter((t) => t.stackId === s.id);
          return (
            <section className="column" key={s.id} aria-label={`Stack ${s.name}`}>
              <div className="column-head">
                <div>
                  <h2>{s.name}</h2>
                  {s.description && <p className="muted" style={{ margin: 0 }}>{s.description}</p>}
                </div>
                <div className="actions">
                  <button className="small" disabled={busy} onClick={() => setDialog({ type: "stack", item: s })}>Wijzig</button>
                  <button className="small danger" disabled={busy} onClick={() => removeStack(s)}>×</button>
                </div>
              </div>

              <h3>Applicaties ({sApps.length})</h3>
              {sApps.map((a) => (
                <article className="appcard" key={a.id}>
                  <div className="appcard-top">
                    <strong>{a.name}</strong>
                    <span className={`badge ${a.status}`}>{STATUS_LABEL[a.status]}</span>
                  </div>
                  {a.owner && <div className="meta">Eigenaar: {a.owner}</div>}
                  {a.description && <p>{a.description}</p>}
                  <div className="actions left">
                    <button className="small" disabled={busy} onClick={() => setDialog({ type: "app", item: a })}>Wijzig</button>
                    <button className="small danger" disabled={busy} onClick={() => removeApp(a)}>Verwijder</button>
                  </div>
                </article>
              ))}
              <button className="add" disabled={busy} onClick={() => setDialog({ type: "app", stackId: s.id })}>+ Applicatie</button>

              <h3>Technologieën ({sTechs.length})</h3>
              <ul className="chips">
                {sTechs.map((t) => (
                  <li key={t.id}>
                    <span>
                      {t.vendor || "(alle vendors)"}
                      {t.products && <em> · {t.products}</em>}
                    </span>
                    <button aria-label="Verwijderen" disabled={busy} onClick={() => removeTech(t)}>×</button>
                  </li>
                ))}
              </ul>
              <button className="add" disabled={busy} onClick={() => setDialog({ type: "tech", stackId: s.id })}>+ Technologie</button>
            </section>
          );
        })}
      </div>

      <Modal open={dialog?.type === "stack"} title={dialog?.type === "stack" && dialog.item ? "Stack wijzigen" : "Stack toevoegen"} onClose={() => setDialog(null)}>
        {dialog?.type === "stack" && (
          <StackForm initial={dialog.item} busy={busy} onCancel={() => setDialog(null)}
            onSubmit={(v) => run(() => dialog.item ? send(`/api/stacks/${dialog.item.id}`, "PUT", v) : send("/api/stacks", "POST", v))} />
        )}
      </Modal>

      <Modal open={dialog?.type === "app"} title={dialog?.type === "app" && dialog.item ? "Applicatie wijzigen" : "Applicatie toevoegen"} onClose={() => setDialog(null)}>
        {dialog?.type === "app" && stacks && (
          <AppForm initial={dialog.item} defaultStackId={dialog.stackId} stacks={stacks} busy={busy} onCancel={() => setDialog(null)}
            onSubmit={(v) => run(() => dialog.item ? send(`/api/applications/${dialog.item.id}`, "PUT", v) : send("/api/applications", "POST", v))} />
        )}
      </Modal>

      <Modal open={dialog?.type === "tech"} title="Technologie toevoegen" onClose={() => setDialog(null)}>
        {dialog?.type === "tech" && (
          <TechForm busy={busy} onCancel={() => setDialog(null)}
            onSubmit={(v) => run(() => send("/api/vendors", "POST", { ...v, stackId: dialog.stackId }))} />
        )}
      </Modal>
    </>
  );
}

function FormButtons({ busy, disabled, onCancel }: { busy: boolean; disabled?: boolean; onCancel: () => void }) {
  return (
    <div className="actions" style={{ marginTop: 16 }}>
      <button type="button" onClick={onCancel} disabled={busy}>Annuleren</button>
      <button className="primary" disabled={busy || disabled}>{busy ? "Bezig..." : "Opslaan"}</button>
    </div>
  );
}

function StackForm({ initial, busy, onSubmit, onCancel }: {
  initial?: Stack; busy: boolean; onCancel: () => void;
  onSubmit: (v: { name: string; description: string }) => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSubmit({ name, description }); }}>
      <div className="field">
        <label htmlFor="s-name">Naam</label>
        <input id="s-name" maxLength={100} required autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="bijv. Windows + SQL Server" />
      </div>
      <div className="field">
        <label htmlFor="s-desc">Omschrijving</label>
        <textarea id="s-desc" maxLength={500} rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      <FormButtons busy={busy} disabled={!name.trim()} onCancel={onCancel} />
    </form>
  );
}

function AppForm({ initial, defaultStackId, stacks, busy, onSubmit, onCancel }: {
  initial?: App; defaultStackId?: number; stacks: Stack[]; busy: boolean; onCancel: () => void;
  onSubmit: (v: { name: string; description: string; owner: string; status: Status; stackId: number }) => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [owner, setOwner] = useState(initial?.owner ?? "");
  const [status, setStatus] = useState<Status>(initial?.status ?? "productie");
  const [stackId, setStackId] = useState<number>(initial?.stackId ?? defaultStackId ?? stacks[0]?.id ?? 0);
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSubmit({ name, description, owner, status, stackId }); }}>
      <div className="field">
        <label htmlFor="a-name">Naam</label>
        <input id="a-name" maxLength={100} required autoFocus value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="row">
        <div className="field grow">
          <label htmlFor="a-stack">Stack</label>
          <select id="a-stack" value={stackId} onChange={(e) => setStackId(Number(e.target.value))}>
            {stacks.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <div className="field grow">
          <label htmlFor="a-status">Status</label>
          <select id="a-status" value={status} onChange={(e) => setStatus(e.target.value as Status)}>
            {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor="a-owner">Eigenaar / team</label>
        <input id="a-owner" maxLength={100} value={owner} onChange={(e) => setOwner(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="a-desc">Omschrijving</label>
        <textarea id="a-desc" maxLength={500} rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      <FormButtons busy={busy} disabled={!name.trim() || !stackId} onCancel={onCancel} />
    </form>
  );
}

function TechForm({ busy, onSubmit, onCancel }: {
  busy: boolean; onCancel: () => void; onSubmit: (v: { vendor: string; products: string }) => void;
}) {
  const [vendor, setVendor] = useState("");
  const [products, setProducts] = useState("");
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSubmit({ vendor, products }); }}>
      <p className="muted">Deze technologie wordt ook dagelijks op nieuwe kwetsbaarheden gecontroleerd.</p>
      <div className="field">
        <label htmlFor="t-vendor">Vendor</label>
        <input id="t-vendor" maxLength={200} autoFocus value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder="bijv. Microsoft" />
      </div>
      <div className="field">
        <label htmlFor="t-products">Producten (optioneel, komma-gescheiden)</label>
        <input id="t-products" maxLength={500} value={products} onChange={(e) => setProducts(e.target.value)} placeholder="bijv. SQL Server, IIS" />
      </div>
      <FormButtons busy={busy} disabled={!(vendor.trim() || products.trim())} onCancel={onCancel} />
    </form>
  );
}
