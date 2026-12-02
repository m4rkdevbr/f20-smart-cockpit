#!/usr/bin/env bash
# Instala o F20 Brain numa VPS compartilhada SEM tocar nos serviços e portas que já existem nela.
#
#   bash install_brain.sh check          # só diagnóstico (leitura): portas, proxy, docker, DNS
#   bash install_brain.sh install        # sobe brain + ollama reserva em /opt/f20-brain (porta local 127.0.0.1:8787)
#   bash install_brain.sh proxy-nginx    # cria um site NOVO no nginx para $DOMAIN + HTTPS (certbot)
#
# Configuração do SEU servidor: /opt/f20-brain/site.env (não vai para o Git). Exemplo:
#   DOMAIN=brain.seudominio.com  PROTECTED_PORTS="8080 9000"  DRIVER_NAME="Seu Nome"
#   HERMES_CONTAINER=hermes  HERMES_VAULT=/opt/hermes/obsidian-vault  HERMES_CONF_DIRS="/opt/hermes"
# Opcionais: BRAIN_PORT (8787) · FALLBACK_MODEL (qwen2.5:3b-instruct)
[ -f /opt/f20-brain/site.env ] && . /opt/f20-brain/site.env
set -euo pipefail
DOMAIN="${DOMAIN:-}"
BRAIN_PORT="${BRAIN_PORT:-8787}"
FALLBACK_MODEL="${FALLBACK_MODEL:-qwen2.5:3b-instruct}"
DIR=/opt/f20-brain
PROTECTED_PORTS="${PROTECTED_PORTS:-}"   # portas de outros serviços que nunca podem ser usadas

say() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
die() { printf '\033[1;31mERRO: %s\033[0m\n' "$*"; exit 1; }

check() {
  say "Sistema"; . /etc/os-release; echo "$PRETTY_NAME · $(nproc) vCPU · $(free -h | awk '/Mem/{print $2}') RAM · disco livre $(df -h / | awk 'NR==2{print $4}')"
  say "Quem escuta nas portas públicas 80/443"
  ss -ltnpH '( sport = :80 or sport = :443 )' || true
  say "Proxy reverso detectado"
  PROXY=none
  if systemctl is-active --quiet nginx 2>/dev/null; then PROXY=nginx-host; fi
  if systemctl is-active --quiet caddy 2>/dev/null; then PROXY=caddy-host; fi
  if command -v docker >/dev/null; then
    docker ps --format '{{.Names}} {{.Image}} {{.Ports}}' | grep -Ei 'traefik|caddy|nginx|proxy' && PROXY="${PROXY}+docker" || true
  fi
  echo "PROXY=$PROXY"
  say "Containers em execução (não serão alterados)"
  docker ps --format 'table {{.Names}}\t{{.Image}}\t{{.Ports}}' 2>/dev/null || echo "docker ausente"
  say "Porta $BRAIN_PORT livre?"
  if ss -ltnH "( sport = :$BRAIN_PORT )" | grep -q .; then echo "OCUPADA — use BRAIN_PORT=outra"; else echo "livre"; fi
  say "DNS de $DOMAIN"
  getent ahostsv4 "$DOMAIN" | head -1 || echo "não resolve ainda — crie o registro A → $(curl -s4 ifconfig.me || hostname -I)"
  say "Docker / compose"; docker -v 2>&1 || true; docker compose version 2>&1 || true
}

install() {
  [[ " $PROTECTED_PORTS " == *" $BRAIN_PORT "* ]] && die "porta $BRAIN_PORT é protegida"
  ss -ltnH "( sport = :$BRAIN_PORT )" | grep -q . && die "porta $BRAIN_PORT ocupada (defina BRAIN_PORT)"
  command -v docker >/dev/null || die "Docker não encontrado. Instale com: curl -fsSL https://get.docker.com | sh"
  [[ -f "$DIR/docker-compose.vps.yml" ]] || die "arquivos não encontrados em $DIR (rode o deploy-vps.ps1 do Windows)"
  cd "$DIR"
  mkdir -p data vault/Daily
  say "Modelos no Ollama existente (127.0.0.1:11434) — só leitura"
  MODELS=$(curl -fsS http://127.0.0.1:11434/api/tags 2>/dev/null | grep -o '"name":"[^"]*"' | cut -d'"' -f4 || true)
  echo "${MODELS:-(nenhum ou Ollama inacessível)}"
  if echo "$MODELS" | grep -qx "$FALLBACK_MODEL"; then
    FB="$FALLBACK_MODEL"
  else
    FB=$(echo "$MODELS" | grep -Eiv 'embed|bge|nomic|minilm|rerank' | head -1 || true)
  fi
  if [[ -z "$FB" ]]; then
    FB="$FALLBACK_MODEL"
    echo "AVISO: nenhum modelo de chat disponível. Para o reserva funcionar: docker exec ollama ollama pull $FALLBACK_MODEL"
  else
    echo "Modelo reserva escolhido: $FB  (troque em $DIR/.env → LLM_FALLBACK_MODEL)"
  fi
  if [[ ! -f .env ]]; then
    say "Gerando .env (token novo)"
    TOKEN=$(openssl rand -hex 24)
    cat > .env <<EOF
API_TOKEN=$TOKEN
DRIVER_NAME=${DRIVER_NAME:-Motorista}
BRAIN_PORT=$BRAIN_PORT
VAULT_HOST_PATH=$DIR/vault
# Principal: Ollama do PC (GPU) via Tailscale — preencha com o nome/IP Tailscale do PC. Enquanto vazio, usa o reserva.
LLM_API=ollama
LLM_BASE_URL=http://pc-ainda-nao-configurado:11434
LLM_MODEL=gpt-oss:20b
LLM_CONNECT_TIMEOUT=3
# Reserva: Ollama que já existe na VPS (CPU), usado só como cliente
LLM_FALLBACK_API=ollama
LLM_FALLBACK_BASE_URL=http://127.0.0.1:11434
LLM_FALLBACK_MODEL=$FB
N8N_ALERT_WEBHOOK=
HOME_WEBHOOK=
YOUTUBE_API_KEY=
INVIDIOUS_URL=
STT_BASE_URL=
WEATHER_LAT=-15.79
WEATHER_LNG=-47.88
EOF
    chmod 600 .env
  fi
  say "Subindo containers (projeto isolado: f20-brain)"
  docker compose -f docker-compose.vps.yml up -d --build brain
  say "Saúde"
  sleep 4
  curl -fsS "http://127.0.0.1:$BRAIN_PORT/health" && echo
  say "Teste rápido da IA (a 1ª resposta pode demorar enquanto o modelo carrega na CPU)"
  TOKEN=$(grep '^API_TOKEN=' .env | cut -d= -f2)
  curl -sS -m 180 -X POST "http://127.0.0.1:$BRAIN_PORT/api/chat" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
    -d '{"text":"como está o motor?","telemetry":{"coolant":96,"oil_temp":90,"rpm":2100,"speed":60}}' && echo
  echo
  echo "Token da API (guarde; vai na configuração do iPad): $TOKEN"
  echo "Próximo passo depois do DNS: bash /opt/install_brain.sh proxy-nginx"
}

proxy_nginx() {
  [[ -n "$DOMAIN" ]] || die "defina DOMAIN em /opt/f20-brain/site.env (ex.: DOMAIN=brain.seudominio.com)"
  systemctl is-active --quiet nginx || die "nginx do host não está ativo. Rode 'check' e me mande a saída para eu gerar a config do seu proxy."
  getent ahostsv4 "$DOMAIN" >/dev/null || die "$DOMAIN ainda não resolve — crie o registro A primeiro"
  CONF=/etc/nginx/sites-available/$DOMAIN
  [[ -e "$CONF" ]] && die "$CONF já existe — não vou sobrescrever"
  say "Criando site NOVO $CONF (os sites existentes não são alterados)"
  cat > "$CONF" <<EOF
server {
    listen 80;
    server_name $DOMAIN;
    client_max_body_size 15m;
    location / {
        proxy_pass http://127.0.0.1:$BRAIN_PORT;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 120s;
    }
}
EOF
  ln -s "$CONF" "/etc/nginx/sites-enabled/$DOMAIN"
  if ! nginx -t; then rm -f "/etc/nginx/sites-enabled/$DOMAIN" "$CONF"; die "config inválida — revertido"; fi
  systemctl reload nginx
  command -v certbot >/dev/null || apt-get install -y certbot python3-certbot-nginx
  certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos --register-unsafely-without-email --redirect
  curl -fsS "https://$DOMAIN/health" && echo && echo "OK: https://$DOMAIN"
}

update() {
  cd "$DIR" && [[ -f .env ]] || die "$DIR/.env não existe — rode 'install' primeiro"
  grep -q '^LLM_TIMEOUT=' .env || echo 'LLM_TIMEOUT=170' >> .env
  grep -q '^LLM_FAST_MODEL=' .env || echo 'LLM_FAST_MODEL=qwen2.5:3b-instruct' >> .env
  curl -fsS http://127.0.0.1:11434/api/tags | grep -q '"qwen2.5:3b-instruct"' \
    && echo "Modelo rápido 3B presente" || echo "AVISO: 3B ausente — perguntas curtas vão para o 7B até baixar: docker exec ollama ollama pull qwen2.5:3b-instruct"
  say "Reconstruindo só o container do cérebro (.env e token preservados)"
  docker compose -f docker-compose.vps.yml up -d --build brain
  sleep 4
  curl -fsS "http://127.0.0.1:$BRAIN_PORT/health" && echo
  TOKEN=$(grep '^API_TOKEN=' .env | cut -d= -f2)
  curl -fsS -X POST "http://127.0.0.1:$BRAIN_PORT/api/warmup" -H "Authorization: Bearer $TOKEN" && echo " ← aquecimento da IA OK"
}

# Grava/atualiza CHAVE=valor no .env sem imprimir o valor
setenv() { local k="$1" v="$2"; touch .env; grep -v "^$k=" .env > .env.tmp || true; printf '%s=%s\n' "$k" "$v" >> .env.tmp; mv .env.tmp .env; chmod 600 .env; }

# Liga o cérebro ao OmniRoute (LLM + voz), ao Hermes Agent e ao cofre Obsidian do Hermes. Não altera nenhum container deles.
connect() {
  cd "$DIR" && [[ -f .env ]] || die "rode 'install' primeiro"
  local AUTH OKEY HKEY HMODEL BASE M code out t
  OKEY=$(docker exec "${HERMES_CONTAINER:-hermes}" printenv OMNIROUTE_API_KEY 2>/dev/null || true)
  HKEY=$(docker exec "${HERMES_CONTAINER:-hermes}" printenv API_SERVER_KEY 2>/dev/null || true)
  HMODEL=$(docker exec "${HERMES_CONTAINER:-hermes}" printenv HERMES_MODEL 2>/dev/null || true)
  [[ -n "$OKEY" ]] && echo "chave do OmniRoute: obtida do Hermes (não exibida)" || echo "AVISO: OMNIROUTE_API_KEY não encontrada no Hermes"

  say "OmniRoute: descobrindo o endereço da API"
  grep -rhoE 'https?://[A-Za-z0-9_.-]*:20128[^" ,]*' ${HERMES_CONF_DIRS:-} 2>/dev/null | sort -u | head -5 | sed 's/^/  (configurado no Hermes) /' || true
  BASE=""
  for b in http://127.0.0.1:20128/v1 http://127.0.0.1:20128/api/v1 http://127.0.0.1:20128/openai/v1 http://127.0.0.1:20128; do
    code=$(curl -s -o /dev/null -m 8 -w '%{http_code}' -H "Authorization: Bearer $OKEY" "$b/models")
    echo "  $b/models -> $code"
    [[ "$code" == "200" ]] && { BASE="$b"; break; }
  done
  [[ -z "$BASE" ]] && BASE=http://127.0.0.1:20128/v1
  say "Modelos disponíveis no OmniRoute (até 25)"
  curl -s -m 10 -H "Authorization: Bearer $OKEY" "$BASE/models" | grep -oE '"id" *: *"[^"]+"' | cut -d'"' -f4 | head -25 | sed 's/^/  - /' || true
  echo "  modelo do Hermes: ${HMODEL:-?}"

  M="${OMNI_MODEL:-$HMODEL}"
  say "Testando chat no OmniRoute com '$M'"
  out=$(curl -s -m 45 -w '\n%{http_code} %{time_total}' -H "Authorization: Bearer $OKEY" -H 'Content-Type: application/json' \
    -d "{\"model\":\"$M\",\"messages\":[{\"role\":\"user\",\"content\":\"Responda apenas: ok\"}],\"max_tokens\":8}" "$BASE/chat/completions")
  code=$(echo "$out" | tail -1 | cut -d' ' -f1); t=$(echo "$out" | tail -1 | cut -d' ' -f2)
  if [[ "$code" == "200" ]]; then
    echo "  OK em ${t}s"; setenv OMNI_BASE_URL "$BASE"; setenv OMNI_API_KEY "$OKEY"; setenv OMNI_MODEL "$M"
  else
    echo "  falhou (HTTP $code): $(echo "$out" | head -c 200)"; echo "  Escolha um modelo da lista e rode: OMNI_MODEL=<id> bash /opt/install_brain.sh connect"
  fi

  say "Voz neural via OmniRoute (/audio/speech)"
  setenv TTS_MODEL ""
  for tm in gpt-4o-mini-tts tts-1-hd tts-1; do
    code=$(curl -s -o /tmp/f20-tts.mp3 -m 20 -w '%{http_code}' -H "Authorization: Bearer $OKEY" -H 'Content-Type: application/json' \
      -d "{\"model\":\"$tm\",\"voice\":\"nova\",\"input\":\"Olá, tudo pronto para sair.\",\"response_format\":\"mp3\"}" "$BASE/audio/speech")
    if [[ "$code" == "200" && $(stat -c %s /tmp/f20-tts.mp3 2>/dev/null || echo 0) -gt 2000 ]]; then
      echo "  $tm: OK ($(stat -c %s /tmp/f20-tts.mp3) bytes)"; setenv TTS_MODEL "$tm"; setenv TTS_VOICE "${TTS_VOICE:-nova}"; break
    else echo "  $tm: HTTP $code"; fi
  done
  grep -q '^TTS_MODEL=.\+' .env || echo "  Nenhum modelo de voz no OmniRoute: o painel usa a voz Luciana do iPad (sem custo e sem atraso)."

  say "Hermes Agent (127.0.0.1:8642)"
  code=$(curl -s -o /tmp/f20-hm.json -m 8 -w '%{http_code}' -H "Authorization: Bearer $HKEY" http://127.0.0.1:8642/v1/models)
  echo "  /v1/models com chave -> $code"
  if [[ "$code" == "200" ]]; then
    setenv HERMES_URL http://127.0.0.1:8642; setenv HERMES_API_KEY "$HKEY"
    setenv HERMES_API_MODEL "$(grep -oE '"id" *: *"[^"]+"' /tmp/f20-hm.json | head -1 | cut -d'"' -f4)"
    echo "  conectado (modelo: $(grep '^HERMES_API_MODEL=' .env | cut -d= -f2))"
  fi

  say "Cofre Obsidian compartilhado com o Hermes"
  local V="${HERMES_VAULT:-}"
  if [[ -n "$V" && -d "$V" ]]; then
    echo "  pastas no cofre: $(ls -1 "$V" | head -15 | tr '\n' ' ')"
    cp -rn "$DIR/vault/." "$V/" 2>/dev/null || true   # traz as notas já criadas pelo carro, sem sobrescrever nada
    setenv VAULT_HOST_PATH "$V"
    setenv BRAIN_UID "$(stat -c %u "$V")"; setenv BRAIN_GID "$(stat -c %g "$V")"
    chown -R "$(stat -c %u "$V"):$(stat -c %g "$V")" "$DIR/data" "$V/Daily" "$V/Inbox" "$V/BMW F20" "$V/Hermes" 2>/dev/null || true
    echo "  cérebro agora usa $V (dono $(stat -c %U:%G "$V"))"
  else
    echo "  $V não existe — mantendo o cofre atual"
  fi

  say "Reiniciando só o container do cérebro"
  docker compose -f docker-compose.vps.yml up -d --build brain
  sleep 4
  curl -fsS "http://127.0.0.1:$BRAIN_PORT/health" && echo
}

# Grava a chave da YouTube Data API v3 no .env SEM mostrá-la (digitada no terminal) e testa a busca
youtube_key() {
  cd "$DIR" && [[ -f .env ]] || die "rode 'install' primeiro"
  if grep -q '^YOUTUBE_API_KEY=.\+' .env; then echo "Chave do YouTube já configurada (para trocar: bash $0 youtube-key --trocar)"; [[ "${2:-}" == "--trocar" ]] || return 0; fi
  read -rsp "Cole a chave da YouTube Data API v3 e tecle Enter (não aparece na tela; Enter vazio = pular): " YK; echo
  [[ -z "$YK" ]] && { echo "Pulado: o app continua com a busca direta."; return 0; }
  setenv YOUTUBE_API_KEY "$YK"
  docker compose -f docker-compose.vps.yml up -d brain >/dev/null && sleep 4
  TOKEN=$(grep '^API_TOKEN=' .env | cut -d= -f2)
  code=$(curl -s -o /tmp/f20-yt.json -w '%{http_code}' -H "Authorization: Bearer $TOKEN" "http://127.0.0.1:$BRAIN_PORT/api/youtube/search?q=bmw%20116i")
  [[ "$code" == "200" ]] && echo "YouTube OK: $(grep -o '"id"' /tmp/f20-yt.json | wc -l) resultados pela API oficial" || echo "AVISO: busca pela API falhou (HTTP $code) — confira se a YouTube Data API v3 está ativada para essa chave"
}

case "${1:-check}" in
  check) check ;;
  install) install ;;
  update) update ;;
  connect) connect ;;
  youtube-key) youtube_key "$@" ;;
  proxy-nginx) proxy_nginx ;;
  *) die "uso: $0 check|install|proxy-nginx" ;;
esac
