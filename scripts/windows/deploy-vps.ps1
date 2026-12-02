# Envia o cérebro para a VPS Hostinger e roda o instalador.
#   .\deploy-vps.ps1 -Step check     (padrão: só diagnóstico, nada é alterado)
#   .\deploy-vps.ps1 -Step install
#   .\deploy-vps.ps1 -Step proxy-nginx
# Requer uma rede que permita SSH na porta 22 (redes corporativas costumam bloquear — use outra rede ou o hotspot do celular).
param(
  [ValidateSet('check', 'install', 'proxy-nginx')] [string]$Step = 'check',
  [Parameter(Mandatory)] [string]$VpsHost,   # IP ou hostname da sua VPS
  [string]$Key = "$env:USERPROFILE\.ssh\id_ed25519"
)
$ErrorActionPreference = 'Stop'
$root = Resolve-Path "$PSScriptRoot\..\.."
$ssh = @('-i', $Key, '-o', 'ConnectTimeout=15', '-o', 'StrictHostKeyChecking=accept-new')
$target = "root@$VpsHost"

Write-Host "==> testando SSH" -ForegroundColor Cyan
ssh @ssh -o BatchMode=yes $target "echo conectado: `$(hostname)"
if ($LASTEXITCODE -ne 0) { throw "SSH falhou. Rede bloqueando a porta 22? Chave cadastrada no hPanel?" }

if ($Step -ne 'check') {
  Write-Host "==> empacotando e enviando vps-brain para /opt/f20-brain" -ForegroundColor Cyan
  $tar = Join-Path $env:TEMP 'f20-brain.tgz'
  tar -czf $tar -C "$root\vps-brain" --exclude=.venv --exclude=data --exclude=vault --exclude=__pycache__ --exclude=.env .
  ssh @ssh $target "mkdir -p /opt/f20-brain"
  scp @ssh $tar "${target}:/opt/f20-brain/bundle.tgz"
  ssh @ssh $target "cd /opt/f20-brain && tar -xzf bundle.tgz && rm bundle.tgz"
}
scp @ssh "$root\scripts\vps\install_brain.sh" "${target}:/opt/install_brain.sh"
ssh @ssh $target "bash /opt/install_brain.sh $Step"
