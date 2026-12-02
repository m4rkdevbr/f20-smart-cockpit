# Sobe o stack completo localmente, cada serviço em uma janela:
#   cérebro (http://localhost:8000) · daemon OBD simulado (ws://localhost:8765) · UI (http://localhost:5173)
# Para testar no iPad na mesma rede Wi-Fi: http://IP-DO-PC:5173/?vps=http://IP-DO-PC:8000&telemetry=ws://IP-DO-PC:8765
$root = Resolve-Path "$PSScriptRoot\..\.."
$brainEnv = "`$env:VAULT_PATH='$root\vps-brain\vault'; `$env:DATA_DIR='$root\vps-brain\data'; `$env:API_TOKEN='dev-token'"
Start-Process powershell -ArgumentList '-NoExit', '-Command', "cd '$root\vps-brain'; $brainEnv; .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000"
Start-Process powershell -ArgumentList '-NoExit', '-Command', "cd '$root\obd-daemon'; `$env:OBD_SOURCE='sim'; .\.venv\Scripts\python.exe cockpit_daemon.py"
Start-Process powershell -ArgumentList '-NoExit', '-Command', "cd '$root\cockpit-ui'; npm run dev"
$ip = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notmatch '^(127|169)' } | Select-Object -First 1).IPAddress
Write-Host "UI:     http://localhost:5173" -ForegroundColor Green
Write-Host "iPad:   http://${ip}:5173/?vps=http://${ip}:8000&telemetry=ws://${ip}:8765" -ForegroundColor Green
