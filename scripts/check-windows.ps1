[CmdletBinding()]
param([switch]$HttpOnly)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$exe = Join-Path $root 'artifacts\windows\Fit.exe'
if (-not (Test-Path -LiteralPath $exe -PathType Leaf)) {
    throw 'Najpierw zbuduj Fit.exe.'
}

$availablePort = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
$availablePort.Start()
try { $port = $availablePort.LocalEndpoint.Port }
finally { $availablePort.Stop() }

$ipUrl = "http://127.0.0.1:$port/Fit/"
$localhostUrl = "http://localhost:$port/Fit/"
$process = Start-Process -FilePath $exe -ArgumentList '--serve-only', '--port', $port -WindowStyle Hidden -PassThru
try {
    $ready = $false
    for ($i = 0; $i -lt 20; $i++) {
        if ($process.HasExited) { throw "Fit.exe zakończył pracę z kodem $($process.ExitCode)." }
        try {
            $health = Invoke-WebRequest -Uri ($ipUrl + '__fit_desktop') -TimeoutSec 1
            if ($health.Content -eq 'FitDesktop-1') { $ready = $true; break }
        } catch { Start-Sleep -Milliseconds 150 }
    }
    if (-not $ready) { throw 'Lokalny serwer Fit nie odpowiada.' }

    foreach ($url in @($ipUrl, $localhostUrl)) {
        $page = Invoke-WebRequest -Uri $url -TimeoutSec 3
        if ($page.Content -notmatch '<title>Fit' -or $page.Headers['Cache-Control'] -notcontains 'no-store') {
            throw "Nieprawidłowa odpowiedź pod adresem $url."
        }
        $manifest = Invoke-RestMethod -Uri ($url + 'manifest.webmanifest') -TimeoutSec 3
        if ($manifest.name -ne 'Fit' -or $manifest.display -ne 'standalone') { throw 'Nieprawidłowy manifest.' }
        $worker = Invoke-WebRequest -Uri ($url + 'sw.js') -Method Head -TimeoutSec 3
        if ($worker.Headers['Content-Type'][0] -notlike 'application/javascript*') { throw 'Nieprawidłowy typ skryptu offline.' }
    }

    $missing = Invoke-WebRequest -Uri ($ipUrl + 'missing.txt') -SkipHttpErrorCheck -TimeoutSec 3
    $post = Invoke-WebRequest -Uri $ipUrl -Method Post -SkipHttpErrorCheck -TimeoutSec 3
    if ($missing.StatusCode -ne 404 -or $post.StatusCode -ne 405) { throw 'Serwer zwrócił nieprawidłowe statusy HTTP.' }
    Write-Output 'Fit.exe obsługuje podgląd, zasoby PWA i ograniczenia HTTP bez serwera Vite.'
    if ($HttpOnly) { return }

    $env:FIT_PREVIEW_PORT = [string]$port
    $env:FIT_BROWSER = 'msedge'
    Push-Location $root
    try {
        & npm run test:e2e -- --project desktop --workers 1
        if ($LASTEXITCODE -ne 0) { throw 'Testy przeglądarkowe Fit.exe zakończyły się błędem.' }
    } finally { Pop-Location }
} finally {
    if (-not $process.HasExited) { Stop-Process -Id $process.Id }
    $process.Dispose()
}
