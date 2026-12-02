# Compila a UI e envia UI + daemon para o gateway do carro (Raspberry Pi), via SSH.
#   .\deploy.ps1 -Address 192.168.43.10            (usuário padrão: pi)
param(
  [Parameter(Mandatory)] [string]$Address,
  [string]$User = 'pi'
)
$ErrorActionPreference = 'Stop'
$root = Resolve-Path "$PSScriptRoot\..\.."
$remote = "/home/$User/f20-cockpit"

Write-Host "==> build da UI" -ForegroundColor Cyan
Push-Location "$root\cockpit-ui"; npm run build; Pop-Location

Write-Host "==> enviando para $User@${Address}:$remote" -ForegroundColor Cyan
ssh "$User@$Address" "mkdir -p $remote/ui $remote/obd-daemon"
scp -r "$root\cockpit-ui\dist\*" "$User@${Address}:$remote/ui/"
scp "$root\obd-daemon\*.py" "$root\obd-daemon\requirements.txt" "$User@${Address}:$remote/obd-daemon/"
scp "$root\pi-gateway\setup_pi.sh" "$User@${Address}:$remote/"

Write-Host "==> reiniciando serviço" -ForegroundColor Cyan
ssh "$User@$Address" "sudo systemctl restart f20-cockpit 2>/dev/null || echo 'Primeira vez? rode: bash $remote/setup_pi.sh'"
Write-Host "Feito." -ForegroundColor Green
