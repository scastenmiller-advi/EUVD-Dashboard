import "server-only";

const TIMEOUT_MS = 15_000;

function config() {
  const base = process.env.N8N_WEBHOOK_BASE_URL?.replace(/\/+$/, "");
  const secret = process.env.N8N_WEBHOOK_SECRET;
  if (!base || !secret) {
    throw new Error("N8N_WEBHOOK_BASE_URL en N8N_WEBHOOK_SECRET moeten ingesteld zijn");
  }
  // Naam van de header uit de Header Auth-credential in n8n (veld "Name")
  const header = process.env.N8N_WEBHOOK_HEADER?.trim() || "x-euvd-key";
  return { base, secret, header };
}

/**
 * Roept een n8n webhook aan. Wordt alleen server-side gebruikt, zodat het
 * geheim nooit naar de browser gaat.
 */
export async function callN8n<T>(webhook: "euvd-auth" | "euvd-vendors" | "euvd-board", body: unknown): Promise<T> {
  const { base, secret, header } = config();
  const url = `${base}/${webhook}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", [header]: secret },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    // de URL bevat geen geheimen (die zit in een header), dus veilig om te loggen
    throw new Error(`n8n ${url} antwoordde met status ${res.status}`);
  }
  return (await res.json()) as T;
}
