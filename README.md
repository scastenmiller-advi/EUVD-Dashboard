# EUVD Dashboard - webapp voor collega's

Een kleine webapp waarmee collega's zonder n8n-toegang eigen applicaties, hun stacks en de bijbehorende technologieën (vendor/producten) beheren.

```
Browser -> Next.js (Vercel) -> n8n webhooks (https://n8n-prod.advitronics.nl:8444/webhook) -> Data Table "EUVD Dashboard"
```

- `webapp/` - Next.js 15 (App Router), geen eigen database.
- `n8n/` - drie workflows om te importeren: `EUVD Auth API.json`, `EUVD Vendors API.json` en `EUVD Board API.json`, plus `n8n/tables/EUVD Dashboard.csv`.
- `dashboard/` - de oorspronkelijke workflow en tabel-export (*EUVD CVE*). De webapp gebruikt die tabel **niet**.

## Eén tabel: EUVD Dashboard
Alle gegevens van de webapp staan in één Data Table. De kolom `type` bepaalt wat een rij is. Elke workflow-node filtert op `type`, zodat een actie nooit een rij van een ander type raakt.

| `type` | gebruikte kolommen |
|---|---|
| `user` (toegestane gebruiker) | `email`, `name` |
| `code` (inlogcode, tijdelijk) | `email`, `codeHash`, `expiresAt`, `issuedAt`, `attempts` |
| `stack` | `name`, `description` |
| `app` (eigen applicatie) | `name`, `description`, `owner`, `status`, `stackId` |
| `tech` (technologie) | `vendor`, `products`, `name` (stack als vrije tekst in de watchlist), `stackId` (alleen voor het verborgen board) |

Kolomtypen: `stackId`, `expiresAt`, `issuedAt` en `attempts` zijn **number**, alle andere kolommen **string**. `stackId` 0 betekent: geen stack.

## Schermen
- **Watchlist** (standaard): technologieën met een vrij tekstveld Stack.
- **Applicaties** (verborgen op `/board`, zet `SHOW_BOARD` in `app-header.tsx` op `true`): een board met een kolom per stack. Per stack zie je de applicaties (naam, status, eigenaar, omschrijving) en de technologieën. Een stack met applicaties of technologieën kan niet verwijderd worden.

## Hoe de login werkt
1. Collega vult e-mailadres in. De app roept `euvd-auth` aan (`action: request`).
2. n8n zoekt een rij `type = user` met dat adres. Bestaat die, dan maakt n8n een 6-cijferige code, slaat alleen de SHA-256 hash op (10 min geldig, max. 1 aanvraag per minuut) en mailt de code. Het antwoord is **altijd** `{ok:true}`, zodat niet te zien is welke adressen bestaan.
3. Collega typt de code. De app roept `euvd-auth` aan (`action: verify`). n8n controleert (max. 5 pogingen) en verwijdert de code direct bij succes.
4. De app zet een ondertekend, httpOnly sessiecookie. Het verdwijnt bij sluiten van de browser en verloopt na 8 uur.

Het n8n-geheim staat alleen in Vercel/`.env`. De browser praat nooit direct met n8n.

## Eenmalige installatie

### 1. n8n
1. Importeer `n8n/tables/EUVD Dashboard.csv` als Data Table **EUVD Dashboard** en controleer dat `stackId`, `expiresAt`, `issuedAt` en `attempts` als *number* zijn herkend. De rij met `type = code` is een placeholder en mag daarna weg.
2. Maak een **Header Auth**-credential (Name = headernaam, bijv. `x-euvd-key`; Value = een lang willekeurig geheim).
3. Importeer de drie workflows. Het table-id staat al in de JSON. Controleer anders dat elke Data Table-node naar *EUVD Dashboard* wijst.
4. Koppel op alle drie de Webhook-nodes de Header Auth-credential, en in `Send code by email` je mail-credential (afzender standaard `noreply@advitronics.nl`; de node is de SMTP-variant).
5. Publiceer alle drie de workflows.
6. Voeg gebruikers toe als rij met `type = user`, `email` in **kleine letters** en eventueel `name`.

De Code-node `Prepare code` probeert eerst `crypto.getRandomValues`, dan `require("crypto")` en valt anders terug op `Math.random`. Dat laatste is niet cryptografisch sterk, maar acceptabel door de korte geldigheid, de 5 pogingen en de allowlist.

### 2. Vercel
Zet in het project (root directory `webapp`) deze environment variables:

| Naam | Waarde |
|---|---|
| `N8N_WEBHOOK_BASE_URL` | `https://n8n-prod.advitronics.nl:8444/webhook` (zonder `/euvd-auth` erachter) |
| `N8N_WEBHOOK_HEADER` | de headernaam uit de credential (standaard `x-euvd-key`; gebruik geen underscore, sommige proxies verwijderen die) |
| `N8N_WEBHOOK_SECRET` | het geheim (Value) uit de credential |
| `SESSION_SECRET` | minimaal 32 willekeurige tekens, bijv. `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |

### 3. Lokaal testen
```
cd webapp
cp .env.example .env     # vul de waarden in
npm install
npm run dev
```

## Beheer
- Gebruiker toevoegen of verwijderen: voeg een rij `type = user` toe of verwijder die in de Data Table (e-mail in kleine letters).
- Stacks, applicaties en technologieën beheer je in de app.

## Let op
- Valt n8n uit, dan kan niemand inloggen of iets beheren.
- Vercel heeft geen vast IP-adres, dus het Header Auth-geheim is de enige afscherming van de webhooks. Houd het geheim lang en roteer het bij twijfel (in n8n en Vercel tegelijk).
- De technologieën in dit dashboard worden **niet** automatisch op CVE's gecontroleerd door de bestaande workflow *EUVD CVE Interne IT*, want die leest de tabel *EUVD CVE*.
- De n8n-workflows zijn niet automatisch getest op een echte n8n-instantie. Test na het importeren eerst `request` en `verify` met bijvoorbeeld de app zelf.
