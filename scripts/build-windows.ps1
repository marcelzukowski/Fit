[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$output = Join-Path $root 'artifacts\windows'
$web = Join-Path $root 'dist'
$framework = Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319'
$compiler = Join-Path $framework 'csc.exe'
if (-not (Test-Path -LiteralPath $compiler -PathType Leaf)) {
    throw 'Do zbudowania Fit.exe jest potrzebny kompilator .NET Framework dostępny w Windows.'
}

Push-Location $root
try {
    & npm run build
    if ($LASTEXITCODE -ne 0) { throw 'Nie udało się przygotować wersji webowej Fit.' }
} finally {
    Pop-Location
}

New-Item -ItemType Directory -Path $output -Force | Out-Null
$work = Join-Path $output ([Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $work | Out-Null
$zip = Join-Path $work 'web.zip'
$iconPath = Join-Path $work 'fit.ico'
$built = Join-Path $work 'Fit.exe'

try {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::CreateFromDirectory($web, $zip)

    # ICO directory entry for the existing 192 × 192 PNG artwork.
    [byte[]]$png = [IO.File]::ReadAllBytes((Join-Path $web 'fit-192.png'))
    $icon = [IO.BinaryWriter]::new([IO.File]::Create($iconPath))
    try {
        $icon.Write([uint16]0)
        $icon.Write([uint16]1)
        $icon.Write([uint16]1)
        $icon.Write([byte[]]@(192, 192, 0, 0))
        $icon.Write([uint16]1)
        $icon.Write([uint16]32)
        $icon.Write([uint32]$png.Length)
        $icon.Write([uint32]22)
        $icon.Write($png)
    } finally {
        $icon.Dispose()
    }

    $compilerArgs = @(
        '/nologo', '/target:winexe', '/optimize+', '/codepage:65001',
        '/reference:System.Windows.Forms.dll', '/reference:System.Drawing.dll',
        '/reference:System.IO.Compression.dll', '/reference:System.Web.Extensions.dll',
        ('/out:' + $built), ('/win32icon:' + $iconPath), ('/resource:' + $zip + ',FitDesktop.Web.zip'),
        (Join-Path $root 'desktop\Program.cs'), (Join-Path $root 'desktop\LoopbackHost.cs')
    )
    & $compiler @compilerArgs
    if ($LASTEXITCODE -ne 0) { throw 'Kompilacja Fit.exe zakończyła się błędem.' }

    $destination = Join-Path $output 'Fit.exe'
    Copy-Item -LiteralPath $built -Destination $destination -Force
    Get-Item -LiteralPath $destination | Select-Object FullName, Length
} finally {
    foreach ($file in @($zip, $iconPath, $built)) {
        if (Test-Path -LiteralPath $file -PathType Leaf) { Remove-Item -LiteralPath $file }
    }
    Remove-Item -LiteralPath $work
}
