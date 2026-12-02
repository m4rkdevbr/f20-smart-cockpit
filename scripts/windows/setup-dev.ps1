# Prepara tudo para desenvolver no Windows: dependências da UI e venvs Python do daemon e do cérebro.
$ErrorActionPreference = 'Stop'
$root = Resolve-Path "$PSScriptRoot\..\.."

Write-Host "==> UI (npm install)" -ForegroundColor Cyan
Push-Location "$root\cockpit-ui"; npm install --no-audit --no-fund; Pop-Location

foreach ($svc in 'obd-daemon', 'vps-brain') {
  Write-Host "==> $svc (venv)" -ForegroundColor Cyan
  Push-Location "$root\$svc"
  if (-not (Test-Path .venv)) { python -m venv .venv }
  .\.venv\Scripts\python.exe -m pip install -q --upgrade pip
  .\.venv\Scripts\python.exe -m pip install -q -r requirements.txt
  Pop-Location
}
if (-not (Test-Path "$root\vps-brain\vault\Daily")) {
  New-Item -ItemType Directory -Force "$root\vps-brain\vault\Daily" | Out-Null
}
Write-Host "Pronto. Rode scripts\windows\dev.ps1 para subir tudo." -ForegroundColor Green
