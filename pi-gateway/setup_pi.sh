#!/usr/bin/env bash
# Gateway do carro: Raspberry Pi Zero 2 W (Raspberry Pi OS Lite 64-bit).
# Lê o OBD (Bluetooth clássico via rfcomm OU Wi-Fi), serve a UI em HTTPS e o WebSocket de telemetria.
# Rode no Pi:  bash ~/f20-cockpit/setup_pi.sh  [MAC_DO_ADAPTADOR_OBD]
set -euo pipefail
BASE="$HOME/f20-cockpit"
OBD_MAC="${1:-}"

echo "==> pacotes"
sudo apt-get update
sudo apt-get install -y python3-venv bluez rfcomm libnss3-tools curl

echo "==> venv"
python3 -m venv "$BASE/.venv"
"$BASE/.venv/bin/pip" install -q -r "$BASE/obd-daemon/requirements.txt"

PORT="socket://192.168.0.10:35000"
if [[ -n "$OBD_MAC" ]]; then
  echo "==> pareando adaptador Bluetooth $OBD_MAC (deixe a ignição ligada)"
  bluetoothctl --timeout 20 scan on >/dev/null || true
  bluetoothctl pair "$OBD_MAC" || true
  bluetoothctl trust "$OBD_MAC" || true
  sudo tee /etc/systemd/system/rfcomm-obd.service >/dev/null <<EOF
[Unit]
Description=rfcomm bind do adaptador OBD
After=bluetooth.service
[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/bin/rfcomm bind 0 $OBD_MAC 1
ExecStop=/usr/bin/rfcomm release 0
[Install]
WantedBy=multi-user.target
EOF
  sudo systemctl enable --now rfcomm-obd
  PORT="/dev/rfcomm0"
fi

echo "==> certificado HTTPS (mkcert)"
if ! command -v mkcert >/dev/null; then
  curl -sL -o /tmp/mkcert "https://dl.filippo.io/mkcert/latest?for=linux/arm64" && sudo install /tmp/mkcert /usr/local/bin/mkcert
fi
mkdir -p "$BASE/certs"
IP=$(hostname -I | awk '{print $1}')
[[ -f "$BASE/certs/cert.pem" ]] || mkcert -cert-file "$BASE/certs/cert.pem" -key-file "$BASE/certs/key.pem" f20.local "$IP" 192.168.43.10 localhost
echo "    Instale no iPad a CA: $(mkcert -CAROOT)/rootCA.pem  (veja docs/02_HARDWARE_E_REDE.md)"

echo "==> serviço systemd"
sudo tee /etc/systemd/system/f20-cockpit.service >/dev/null <<EOF
[Unit]
Description=F20 Cockpit daemon
After=network-online.target rfcomm-obd.service
[Service]
User=$USER
WorkingDirectory=$BASE/obd-daemon
Environment=OBD_SOURCE=elm
Environment=OBD_PORT=$PORT
Environment=STATIC_DIR=$BASE/ui
Environment=TLS_CERT=$BASE/certs/cert.pem
Environment=TLS_KEY=$BASE/certs/key.pem
ExecStart=$BASE/.venv/bin/python cockpit_daemon.py
Restart=always
RestartSec=3
[Install]
WantedBy=multi-user.target
EOF
sudo systemctl daemon-reload
sudo systemctl enable --now f20-cockpit
echo "Pronto: https://$IP:8443  (telemetria wss://$IP:8765)  ·  logs: journalctl -u f20-cockpit -f"
