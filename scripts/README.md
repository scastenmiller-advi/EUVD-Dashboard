# EUVD → Teams CVE-melding

Dit script haalt dagelijks nieuwe CVE's op uit de ENISA EU Vulnerability Database
(EUVD) en post een lijst met URL's in een Teams-kanaal. Bedoeld voor de dagelijkse
ISO-controle op CVE's met score 7+, die nu handmatig gebeurt via
`https://euvd.enisa.europa.eu/search?fromScore=7&toScore=10`.

Volledig self-contained: geen cloud-dienst nodig, draait als geplande taak op een
Windows-machine (Taakplanner) op basis van een lokale PowerShell-run.

## Bestanden

| Bestand | Omschrijving |
|---|---|
| `Send-EuvdTeamsAlert.ps1` | Het script zelf. |
| `config.json` | Instellingen: score-range, vendors, webhook-URL. Zelf aan te passen. |
| `state.json` | Wordt automatisch aangemaakt/bijgewerkt. Onthoudt tijdstip van de laatste geslaagde run. **Niet handmatig aanpassen**, tenzij je bewust een periode opnieuw wil laten meesturen (verwijder het bestand dan; de eerstvolgende run pakt dan `lookbackHours` terug in de tijd). |
| `logs\euvd-teams-alert-YYYY-MM-DD.log` | Eén logbestand per dag, wordt automatisch aangemaakt. |

## 1. Teams-webhook aanmaken

In het gewenste Teams-kanaal:

1. Klik op de "..." naast de kanaalnaam → **Workflows**.
2. Zoek de sjabloon **"Post to a channel when a webhook request is received"** en voeg
   die toe aan het kanaal.
3. Rond de setup af; je krijgt een unieke webhook-URL. Kopieer deze.

   (Is deze sjabloon niet beschikbaar in jullie tenant, dan kan ook de klassieke
   "Incoming Webhook"-connector via "..." → **Connectors** gebruikt worden — die
   accepteert dezelfde `{"text": "..."}`-payload die dit script verstuurt.)

4. Plak de URL in `config.json` bij `teamsWebhookUrl`.

## 2. config.json instellen

```json
{
  "minScore": 7,
  "maxScore": 10,
  "vendors": [],
  "lookbackHours": 24,
  "postWhenEmpty": false,
  "teamsWebhookUrl": "https://....webhook.office.com/..."
}
```

- **minScore / maxScore** — CVSS base score-range, standaard 7-10 zoals de huidige
  ISO-controle.
- **vendors** — lege lijst (`[]`) = geen filter, alle vendors. Vul namen in zoals
  de EUVD-data ze gebruikt, bv. `["Microsoft", "Cisco", "Fortinet"]`. Bij twijfel
  over de exacte schrijfwijze: zoek even op https://euvd.enisa.europa.eu/search
  met de vendor-naam en kijk hoe die daar getoond wordt.
- **lookbackHours** — het standaardvenster dat bij elke run wordt gebruikt (bv.
  altijd de laatste 24 uur), onafhankelijk van hoe recent de vorige geslaagde run
  was. Alleen als `state.json` ouder is dan dit venster (bv. na een weekend, een
  gemiste run of als `state.json` nog niet bestaat) gaat het script verder terug
  tot het tijdstip van die laatste run, zodat er geen CVE's tussen twee runs door
  gemist worden.
- **postWhenEmpty** — `false` (standaard): geen Teams-bericht als er niks nieuws
  is. `true`: stuurt ook dan een kort berichtje, handig als bevestiging dat de
  taak nog draait.
- **logs** — `false` (standaard): geen bestandslogging van de normale voortgang
  (INFO/WARN) in `logs\`. `true`: schrijft per dag een logbestand weg met alle
  stappen (opgehaalde URL's, aantal gevonden CVE's). Console-output (`-Verbose`,
  foutmeldingen) werkt in beide gevallen gewoon, ook zichtbaar in de
  Taakplanner-taakgeschiedenis.

  **Fouten (ERROR) worden altijd naar `logs\euvd-teams-alert-<datum>.log`
  geschreven, onafhankelijk van deze instelling** — ook als het script faalt
  vóórdat config.json geladen is. Elke fout vermeldt in welke fase hij optreedt
  (config laden, EUVD-API ophalen, Teams-bericht versturen, state.json
  wegschrijven), de onderliggende .NET-foutmelding, en de PowerShell-versie /
  gebruikersaccount waarmee de run draaide — handig bij "het werkt hier wel maar
  niet op de server"-situaties. Als de scriptmap zelf niet beschrijfbaar is (bv.
  een service-account zonder schrijfrechten), valt het logbestand automatisch
  terug op `%TEMP%\EuvdTeamsAlert-logs\` zodat er altijd ergens een logbestand
  ontstaat.

Filter is gebaseerd op **publicatiedatum** in EUVD (nieuw toegevoegde CVE's), niet
op wijzigingsdatum. Een CVE die achteraf wordt geherscoord naar 7+ wordt dus niet
alsnog gemeld.

**Bekende ENISA API-bug (vendor-filter):** het script filtert bewust niet via het
`vendor`-queryparameter van de API. Getest op 2026-09-23: de combinatie van
`vendor=...` met een recente `fromDate` levert lege resultaten op, ook voor CVE's
die aantoonbaar bestaan (vermoedelijk indexeringsvertraging bij ENISA van enkele
dagen). Het script haalt daarom altijd alle CVE's op basis van score+datum op en
past het vendor-filter zelf toe op de opgehaalde data. Werkt hetzelfde voor de
eindgebruiker, kost alleen iets meer data-verkeer per run (verwaarloosbaar).

## 3. Testen

```powershell
cd C:\pad\naar\scripts
.\Send-EuvdTeamsAlert.ps1 -Verbose
```

Check daarna het kanaal en `logs\euvd-teams-alert-<datum>.log`. Bij een fout
stopt het script met exit code 1 en staat de reden in het logbestand (en in de
foutmelding in de console).

## Werking in het kort

1. Bepaalt de periode sinds de vorige geslaagde run (of `lookbackHours` terug bij
   de eerste run).
2. Haalt via `GET https://euvdservices.enisa.europa.eu/api/search` alle CVE's op
   met `fromScore`/`toScore`, gepagineerd, eventueel per vendor uit de lijst
   (de API ondersteunt maar één vendor per aanroep, dus bij meerdere vendors
   worden de resultaten samengevoegd en ontdubbeld op EUVD-ID).
3. Filtert client-side exact op publicatiedatum > vorige run.
4. Post één bericht met de lijst (`EUVD-ID`, score, vendor(s), URL naar
   `https://euvd.enisa.europa.eu/vulnerability/<EUVD-ID>`) naar het Teams-kanaal.
5. Schrijft het huidige tijdstip weg in `state.json` — maar alleen als het
   Teams-bericht ook echt is gelukt (of als er niets te melden was). Mislukt de
   Teams-post, dan blijft de periode openstaan en wordt bij de volgende run
   opnieuw geprobeerd (kans op een enkele dubbele melding, maar nooit dataverlies).
