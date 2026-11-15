# Start the shared backend and frontend; no API key is required for labelled demo mode.
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

# Read only this literal assignment from the existing key file; do not execute it.
if (-not $env:DATA_GOV_IN_KEY) {
    $keyFile = Join-Path (Split-Path -Parent $PSScriptRoot) 'set-keys.ps1'
    if (Test-Path -LiteralPath $keyFile) {
        $text = Get-Content -LiteralPath $keyFile -Raw
        $match = [regex]::Match($text, '(?im)^\s*\$env:DATA_GOV_IN_KEY\s*=\s*([''"])([^''"\r\n]+)\1\s*$')
        if ($match.Success) { $env:DATA_GOV_IN_KEY = $match.Groups[2].Value }
        $text = $null
    }
}

$candidates = @($env:MANDI_PYTHON, (Join-Path $PSScriptRoot '.venv\Scripts\python.exe'), (Join-Path $PSScriptRoot '.runtime\python.exe'))
$pythonPath = $candidates | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1
if (-not $pythonPath) {
    $command = Get-Command python -ErrorAction SilentlyContinue
    if ($command) { $pythonPath = $command.Source }
}
if (-not $pythonPath) { throw 'Python is unavailable. Follow the setup instructions in OPERATIONS.md.' }
Write-Host 'Mandi Saathi: http://127.0.0.1:8765/ — close this window or press Ctrl+C to stop.'
& $pythonPath server.py
exit $LASTEXITCODE
