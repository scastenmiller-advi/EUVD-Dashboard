<#
.SYNOPSIS
    Haalt nieuwe CVE's op uit de ENISA EU Vulnerability Database (EUVD) en post
    een lijst met URL's in een Teams-kanaal via een incoming webhook.

.DESCRIPTION
    Bedoeld om dagelijks op werkdagen te draaien via Taakplanner (bv. ma-vrij 06:00).
    Onthoudt in state.json het tijdstip van de laatst geslaagde run, zodat elke run
    alleen de CVE's meldt die sinds de vorige run zijn gepubliceerd. Zo ontstaan er
    geen gaten (bv. na een weekend of een gemiste run) en geen dubbele meldingen.

    Filtert op CVSS-score (minScore/maxScore in config.json) en optioneel op een
    lijst van vendors. De vendor-filtering gebeurt client-side (na ophalen op
    score+datum), omdat de EUVD-API foutieve (lege) resultaten geeft wanneer het
    vendor-filter en een recente datum tegelijk worden meegegeven zie de comment
    bij Get-EuvdVulnerabilities.

.PARAMETER ConfigPath
    Pad naar het JSON-configuratiebestand. Standaard: config.json naast dit script.

.PARAMETER StatePath
    Pad naar het JSON-statusbestand met het tijdstip van de laatste geslaagde run.
    Standaard: state.json naast dit script. Wordt automatisch aangemaakt.

.EXAMPLE
    .\Send-EuvdTeamsAlert.ps1
    Draait met config.json / state.json naast het script.

.EXAMPLE
    .\Send-EuvdTeamsAlert.ps1 -ConfigPath C:\euvd\config.json -Verbose
    Draait met een config op een ander pad en toont verbose-logging.
#>
[CmdletBinding()]
param(
    [string]$ConfigPath = (Join-Path $PSScriptRoot 'config.json'),
    [string]$StatePath  = (Join-Path $PSScriptRoot 'state.json'),
    # Debug: sla de Teams-webhook over en schrijf de gevonden CVE-links naar een
    # HTML-bestand in plaats daarvan. Handig om te testen zonder het kanaal te spammen.
    [switch]$DebugHtml,
    [string]$DebugHtmlDir = (Join-Path (Split-Path $PSScriptRoot -Parent) 'test')
)

$ErrorActionPreference = 'Stop'
try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
} catch {
    # Oudere .NET/PowerShell zonder Tls12-support in [SecurityProtocolType]; ga door
    # met de standaardinstelling in plaats van de run hierop te laten crashen.
}

$ApiBaseUrl = 'https://euvdservices.enisa.europa.eu'
$PageSize   = 100
$MaxPages   = 20   # veiligheidsgrens: max 2000 records per vendor per run
$EnUsCulture = [System.Globalization.CultureInfo]::GetCultureInfo('en-US')

$LogDir  = Join-Path $PSScriptRoot 'logs'
$LogFile = Join-Path $LogDir ("euvd-teams-alert-{0}.log" -f (Get-Date -Format 'yyyy-MM-dd'))
# Fallback als $LogDir niet aangemaakt/geschreven kan worden (bv. het service-account
# waarmee de geplande taak op de server draait heeft geen schrijfrechten op de
# scriptmap). Zonder deze fallback verdwijnt een foutmelding op een headless server
# spoorloos - er is dan geen interactieve console om ze te zien.
$FallbackLogDir  = Join-Path $env:TEMP 'EuvdTeamsAlert-logs'
$FallbackLogFile = Join-Path $FallbackLogDir ("euvd-teams-alert-{0}.log" -f (Get-Date -Format 'yyyy-MM-dd'))

# Pas na het laden van config.json bekend (zie Hoofdlogica); tot die tijd alleen
# bestandslogging voor ERROR (zie Write-Log hieronder), zodat een fout die optreedt
# vóór of tijdens het laden van config.json (verkeerd pad, ongeldige JSON, ontbrekende
# webhook-URL) ook terug te vinden is in een logbestand.
$script:LoggingEnabled = $false

function Write-Log {
    param(
        [Parameter(Mandatory)] [string]$Message,
        [ValidateSet('INFO', 'WARN', 'ERROR')] [string]$Level = 'INFO'
    )
    # ERROR wordt altijd naar bestand geschreven, ook als logs=false in config.json
    # (of als config.json nog niet geladen is) - anders is een mislukte run op een
    # server zonder interactieve sessie niet te herleiden.
    if ($script:LoggingEnabled -or $Level -eq 'ERROR') {
        $line = '{0:yyyy-MM-dd HH:mm:ss} [{1}] {2}' -f (Get-Date), $Level, $Message
        try {
            if (-not (Test-Path $LogDir)) {
                New-Item -ItemType Directory -Path $LogDir -Force | Out-Null
            }
            Add-Content -Path $LogFile -Value $line -ErrorAction Stop
        } catch {
            $writeError = $_
            try {
                if (-not (Test-Path $FallbackLogDir)) {
                    New-Item -ItemType Directory -Path $FallbackLogDir -Force | Out-Null
                }
                Add-Content -Path $FallbackLogFile -Value $line -ErrorAction Stop
                Add-Content -Path $FallbackLogFile -Value ('{0:yyyy-MM-dd HH:mm:ss} [WARN] Kon niet schrijven naar {1} ({2}); deze fallbacklocatie wordt gebruikt.' -f (Get-Date), $LogFile, $writeError.Exception.Message) -ErrorAction Stop
            } catch {
                # Zelfs de fallback in %TEMP% lukt niet; er is dan niets meer te loggen
                # naar bestand. De foutmelding gaat via Write-Error/Write-Warning verder
                # hieronder alsnog naar de foutstream/console.
            }
        }
    }
    switch ($Level) {
        # -ErrorAction Continue overschrijft hier bewust de globale 'Stop'-instelling:
        # anders wordt deze Write-Error zelf een terminating exception, en wordt de
        # expliciete 'exit 1' in de catch van de Hoofdlogica nooit bereikt.
        'ERROR' { Write-Error $Message -ErrorAction Continue }
        'WARN'  { Write-Warning $Message }
        default { Write-Verbose $Message }
    }
}

function Get-ErrorDetail {
    param([Parameter(Mandatory)] $ErrorRecord)

    $parts = New-Object System.Collections.Generic.List[string]
    $ex = $ErrorRecord.Exception
    $parts.Add("Type: $($ex.GetType().FullName)")
    $parts.Add("Bericht: $($ex.Message)")

    $inner = $ex.InnerException
    while ($inner) {
        $parts.Add("Onderliggende fout: [$($inner.GetType().Name)] $($inner.Message)")
        $inner = $inner.InnerException
    }

    if ($ErrorRecord.InvocationInfo -and $ErrorRecord.InvocationInfo.ScriptLineNumber) {
        $parts.Add("Regel $($ErrorRecord.InvocationInfo.ScriptLineNumber): $($ErrorRecord.InvocationInfo.Line.Trim())")
    }

    return ($parts -join ' | ')
}

function Get-EuvdConfig {
    param([Parameter(Mandatory)] [string]$Path)

    if (-not (Test-Path $Path)) {
        throw "Configbestand niet gevonden: $Path"
    }
    $cfg = Get-Content -Path $Path -Raw | ConvertFrom-Json

    if (-not $cfg.teamsWebhookUrl -or $cfg.teamsWebhookUrl -match 'REPLACE-WITH-YOUR-TEAMS-WEBHOOK-URL') {
        throw "teamsWebhookUrl is nog niet ingesteld in $Path. Vul de webhook-URL van het Teams-kanaal in."
    }
    if (-not $cfg.PSObject.Properties.Match('minScore').Count) { $cfg | Add-Member -NotePropertyName minScore -NotePropertyValue 7 }
    if (-not $cfg.PSObject.Properties.Match('maxScore').Count) { $cfg | Add-Member -NotePropertyName maxScore -NotePropertyValue 10 }
    if (-not $cfg.PSObject.Properties.Match('vendors').Count) { $cfg | Add-Member -NotePropertyName vendors -NotePropertyValue @() }
    if (-not $cfg.PSObject.Properties.Match('lookbackHours').Count) { $cfg | Add-Member -NotePropertyName lookbackHours -NotePropertyValue 24 }
    if (-not $cfg.PSObject.Properties.Match('postWhenEmpty').Count) { $cfg | Add-Member -NotePropertyName postWhenEmpty -NotePropertyValue $false }
    if (-not $cfg.PSObject.Properties.Match('logs').Count) { $cfg | Add-Member -NotePropertyName logs -NotePropertyValue $false }

    return $cfg
}

function Get-LastRunUtc {
    param([Parameter(Mandatory)] [string]$Path, [Parameter(Mandatory)] [datetime]$FallbackUtc)

    if (Test-Path $Path) {
        try {
            $state = Get-Content -Path $Path -Raw | ConvertFrom-Json
            if ($state.lastRunUtc) {
                return [datetime]::Parse($state.lastRunUtc, $EnUsCulture, [System.Globalization.DateTimeStyles]::AdjustToUniversal -bor [System.Globalization.DateTimeStyles]::AssumeUniversal)
            }
        } catch {
            Write-Log "Kon state.json niet lezen, val terug op lookbackHours ($($_.Exception.Message))" -Level WARN
        }
    }
    return $FallbackUtc
}

function Set-LastRunUtc {
    param([Parameter(Mandatory)] [string]$Path, [Parameter(Mandatory)] [datetime]$Utc)

    @{ lastRunUtc = $Utc.ToString('o') } | ConvertTo-Json | Set-Content -Path $Path -Encoding UTF8
}

function Get-EuvdVulnerabilities {
    param(
        [Parameter(Mandatory)] [double]$MinScore,
        [Parameter(Mandatory)] [double]$MaxScore,
        [Parameter(Mandatory)] [string]$FromDate,
        [Parameter(Mandatory)] [string]$ToDate
    )
    # Let op: filtert bewust NIET op vendor via de API. De EUVD-API geeft foutieve
    # (lege) resultaten wanneer vendor + een recente fromDate gecombineerd worden
    # (vermoedelijk indexeringsvertraging server-side, geverifieerd op 2026-09-23:
    # bekende CVE's van < ~5 dagen oud werden niet gevonden met vendor-filter, wel
    # zonder). Vendor-filtering gebeurt daarom client-side in Test-VendorMatch.

    $results = @{}
    $page = 0
    do {
        $uri = '{0}/api/search?fromScore={1}&toScore={2}&fromDate={3}&toDate={4}&page={5}&size={6}' -f `
            $ApiBaseUrl, $MinScore, $MaxScore, $FromDate, $ToDate, $page, $PageSize

        Write-Log "Ophalen: $uri"
        $response = Invoke-RestMethod -Uri $uri -Method Get -ErrorAction Stop

        foreach ($item in $response.items) {
            $results[$item.id] = $item
        }

        $total = [int]$response.total
        $page++
    } while (($page * $PageSize) -lt $total -and $page -lt $MaxPages)

    return $results.Values
}

function Test-VendorMatch {
    param(
        [Parameter(Mandatory)] $Item,
        [string[]]$Vendors = @()
    )
    if ($Vendors.Count -eq 0) { return $true }

    $itemVendors = @($Item.enisaIdProduct | ForEach-Object { $_.product.vendor.name } | Where-Object { $_ })
    foreach ($v in $Vendors) {
        if ($itemVendors -icontains $v) { return $true }
    }
    return $false
}

function Format-TeamsMessage {
    param(
        [Parameter(Mandatory)] [array]$Items,
        [Parameter(Mandatory)] [datetime]$SinceUtc,
        [Parameter(Mandatory)] $Config
    )

    $sorted = $Items | Sort-Object { $_.ParsedDate } -Descending

    $scopeText = if ($Config.vendors -and $Config.vendors.Count -gt 0) {
        'Vendors: ' + ($Config.vendors -join ', ')
    } else {
        'Alle vendors'
    }

    $lines = New-Object System.Collections.Generic.List[string]
    $lines.Add("**$($sorted.Count) nieuwe CVE('s) met score $($Config.minScore)-$($Config.maxScore)** sinds $($SinceUtc.ToLocalTime().ToString('yyyy-MM-dd HH:mm'))")
    $lines.Add("*$scopeText*")

    foreach ($item in $sorted) {
        $vendorNames = @($item.enisaIdProduct | ForEach-Object { $_.product.vendor.name } | Where-Object { $_ } | Select-Object -Unique)
        $vendorText = if ($vendorNames.Count -gt 0) { $vendorNames -join ', ' } else { 'onbekend' }
        $url = "https://euvd.enisa.europa.eu/vulnerability/$($item.id)"
        $lines.Add("- [$($item.id)] score $($item.baseScore) - $vendorText - [$url]($url)")
    }

    # Dubbele newline: Adaptive Card TextBlock behandelt een enkele "\n" als spatie,
    # pas "\n\n" geeft een paragraaf-/regelafbreking.
    return ($lines -join "`n`n")
}

function New-AdaptiveCardPayload {
    param([Parameter(Mandatory)] [string]$Text)

    return [ordered]@{
        type        = 'message'
        attachments = @(
            [ordered]@{
                contentType = 'application/vnd.microsoft.card.adaptive'
                content     = [ordered]@{
                    '$schema' = 'http://adaptivecards.io/schemas/adaptive-card.json'
                    type      = 'AdaptiveCard'
                    version   = '1.4'
                    body      = @(
                        [ordered]@{
                            type = 'TextBlock'
                            text = $Text
                            wrap = $true
                        }
                    )
                }
            }
        )
    }
}

function New-DebugHtmlReport {
    param(
        [Parameter(Mandatory)] [AllowEmptyCollection()] [array]$Items,
        [Parameter(Mandatory)] [datetime]$SinceUtc,
        [Parameter(Mandatory)] $Config,
        [Parameter(Mandatory)] [string]$OutDir
    )

    if (-not (Test-Path $OutDir)) {
        New-Item -ItemType Directory -Path $OutDir -Force | Out-Null
    }

    $sorted = $Items | Sort-Object { $_.ParsedDate } -Descending

    $rows = foreach ($item in $sorted) {
        $vendorNames = @($item.enisaIdProduct | ForEach-Object { $_.product.vendor.name } | Where-Object { $_ } | Select-Object -Unique)
        $vendorText = if ($vendorNames.Count -gt 0) { $vendorNames -join ', ' } else { 'onbekend' }
        $url = "https://euvd.enisa.europa.eu/vulnerability/$($item.id)"
        $encodedUrl = [System.Net.WebUtility]::HtmlEncode($url)
        $encodedId = [System.Net.WebUtility]::HtmlEncode([string]$item.id)
        $encodedVendor = [System.Net.WebUtility]::HtmlEncode($vendorText)
        "<tr><td>$encodedId</td><td>$($item.baseScore)</td><td>$encodedVendor</td><td><a href=`"$encodedUrl`" target=`"_blank`">$encodedUrl</a></td></tr>"
    }
    $rowsHtml = if ($rows) { $rows -join "`n" } else { '<tr><td colspan="4">Geen nieuwe CVE''s.</td></tr>' }

    $scopeText = if ($Config.vendors -and $Config.vendors.Count -gt 0) {
        'Vendors: ' + [System.Net.WebUtility]::HtmlEncode(($Config.vendors -join ', '))
    } else {
        'Alle vendors'
    }

    $html = @"
<!DOCTYPE html>
<html lang="nl">
<head>
<meta charset="utf-8">
<title>EUVD debug - nieuwe CVE-links</title>
<style>
  body { font-family: sans-serif; margin: 2rem; }
  table { border-collapse: collapse; width: 100%; }
  th, td { border: 1px solid #ccc; padding: 0.4rem 0.6rem; text-align: left; }
  th { background: #f0f0f0; }
  tr:nth-child(even) { background: #fafafa; }
</style>
</head>
<body>
<h1>EUVD debug - nieuwe CVE-links</h1>
<p>$($sorted.Count) nieuwe CVE('s) met score $($Config.minScore)-$($Config.maxScore) sinds $($SinceUtc.ToLocalTime().ToString('yyyy-MM-dd HH:mm'))</p>
<p><em>$scopeText</em></p>
<table>
<thead><tr><th>EUVD-ID</th><th>Score</th><th>Vendor(s)</th><th>Link</th></tr></thead>
<tbody>
$rowsHtml
</tbody>
</table>
</body>
</html>
"@

    $outFile = Join-Path $OutDir ("euvd-debug-{0}.html" -f (Get-Date -Format 'yyyy-MM-dd_HH-mm-ss'))
    Set-Content -Path $outFile -Value $html -Encoding UTF8
    return $outFile
}

function Send-TeamsWebhook {
    param(
        [Parameter(Mandatory)] [string]$WebhookUrl,
        [Parameter(Mandatory)] [string]$Text
    )

    $payload = New-AdaptiveCardPayload -Text $Text | ConvertTo-Json -Depth 10
    Invoke-RestMethod -Uri $WebhookUrl -Method Post -ContentType 'application/json; charset=utf-8' -Body $payload | Out-Null
}

# --- Hoofdlogica -------------------------------------------------------

try {
    try {
        $config = Get-EuvdConfig -Path $ConfigPath
    } catch {
        throw [System.Exception]::new("Laden van configuratie ($ConfigPath) mislukt", $_.Exception)
    }
    $script:LoggingEnabled = [bool]$config.logs
    $nowUtc = (Get-Date).ToUniversalTime()
    # lookbackHours is het standaardvenster bij elke run (bv. altijd de laatste 24u),
    # onafhankelijk van hoe recent de vorige geslaagde run was. Alleen als state.json
    # ouder is dan dat venster (bv. na een gemiste run/langere downtime) gaan we verder
    # terug dan lookbackHours, zodat er geen CVE's tussen twee runs door glippen.
    $lookbackUtc = $nowUtc.AddHours(-[double]$config.lookbackHours)
    $lastRunUtc = Get-LastRunUtc -Path $StatePath -FallbackUtc $lookbackUtc
    $sinceUtc = if ($lastRunUtc -lt $lookbackUtc) { $lastRunUtc } else { $lookbackUtc }

    Write-Log "Run gestart. Laatste run (UTC): $($lastRunUtc.ToString('o')) | Sinds (UTC): $($sinceUtc.ToString('o')) | Nu (UTC): $($nowUtc.ToString('o'))"

    # Ruime marge in de API-datumfilter (dag-granulariteit); exacte afkap gebeurt hieronder per item.
    $fromDateStr = $sinceUtc.AddDays(-1).ToString('yyyy-MM-dd')
    $toDateStr   = $nowUtc.AddDays(1).ToString('yyyy-MM-dd')

    $vendorList = [string[]]@(@($config.vendors) | Where-Object { $_ })

    try {
        $all = Get-EuvdVulnerabilities -MinScore $config.minScore -MaxScore $config.maxScore -FromDate $fromDateStr -ToDate $toDateStr
    } catch {
        throw [System.Exception]::new("Ophalen van CVE's bij de EUVD-API ($ApiBaseUrl) mislukt - controleer netwerktoegang/proxy/firewall vanaf deze server naar euvdservices.enisa.europa.eu", $_.Exception)
    }

    $newItems = New-Object System.Collections.Generic.List[object]
    foreach ($item in $all) {
        try {
            $parsed = [datetime]::Parse($item.datePublished, $EnUsCulture, [System.Globalization.DateTimeStyles]::AssumeUniversal -bor [System.Globalization.DateTimeStyles]::AdjustToUniversal)
        } catch {
            Write-Log "Kon datePublished niet parsen voor $($item.id): '$($item.datePublished)'" -Level WARN
            continue
        }
        if ($parsed -gt $sinceUtc -and $parsed -le $nowUtc -and (Test-VendorMatch -Item $item -Vendors $vendorList)) {
            $item | Add-Member -NotePropertyName ParsedDate -NotePropertyValue $parsed -Force
            $newItems.Add($item)
        }
    }

    Write-Log "Gevonden: $($newItems.Count) nieuwe CVE('s) sinds vorige run."

    if ($DebugHtml) {
        $reportPath = New-DebugHtmlReport -Items $newItems -SinceUtc $sinceUtc -Config $config -OutDir $DebugHtmlDir
        Write-Log "DebugHtml actief: webhook overgeslagen, rapport geschreven naar $reportPath"
        Write-Host "Debug-rapport geschreven naar: $reportPath"
    } elseif ($newItems.Count -eq 0 -and -not $config.postWhenEmpty) {
        Write-Log 'Geen nieuwe CVEs en postWhenEmpty=false: geen Teams-bericht verstuurd.'
    } else {
        $text = if ($newItems.Count -eq 0) {
            "Geen nieuwe CVE's met score $($config.minScore)-$($config.maxScore) sinds $($sinceUtc.ToLocalTime().ToString('yyyy-MM-dd HH:mm'))."
        } else {
            Format-TeamsMessage -Items $newItems -SinceUtc $sinceUtc -Config $config
        }
        try {
            Send-TeamsWebhook -WebhookUrl $config.teamsWebhookUrl -Text $text
        } catch {
            throw [System.Exception]::new('Versturen van Teams-bericht mislukt - controleer of de webhook-URL in config.json nog geldig is en of deze server uitgaand https-verkeer naar Teams/Power Automate toestaat', $_.Exception)
        }
        Write-Log 'Bericht verstuurd naar Teams.'
    }

    if (-not $DebugHtml) {
        try {
            Set-LastRunUtc -Path $StatePath -Utc $nowUtc
        } catch {
            throw [System.Exception]::new("Wegschrijven van state.json ($StatePath) mislukt - controleer schrijfrechten voor het account waarmee deze taak draait", $_.Exception)
        }
    }
    Write-Log 'Run succesvol afgerond.'
    exit 0
} catch {
    $detail = Get-ErrorDetail -ErrorRecord $_
    $envInfo = "PowerShell $($PSVersionTable.PSVersion) op $($env:COMPUTERNAME) als $($env:USERDOMAIN)\$($env:USERNAME)"
    Write-Log "Run mislukt. $envInfo | $detail" -Level ERROR
    exit 1
}
