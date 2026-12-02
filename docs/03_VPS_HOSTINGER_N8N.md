# Cérebro na VPS Hostinger + n8n

## O que é preciso para conectar
| Item | Onde conseguir |
|---|---|
| **IP da VPS** | hPanel → VPS → Visão geral |
| **Chave SSH** | já existe no PC: `C:\Users\<você>\.ssh\<sua_chave>.pub`. Cadastre-a em hPanel → VPS → Configurações → **Chaves SSH** (ou ela já está lá) |
| **Subdomínio** apontado para a VPS | DNS: registro **A** `brain` → IP da VPS (necessário para o HTTPS) |
| Portas 80 e 443 liberadas | hPanel → VPS → **Firewall** |
| Docker na VPS | `docker -v`. Se não tiver: `curl -fsSL https://get.docker.com \| sh` |
| Onde está a IA local | porta/URL e nome do modelo (`ollama list`), e se o n8n roda na mesma VPS |

Teste de acesso pelo Windows:
```powershell
ssh -i $HOME\.ssh\<sua_chave> root@IP_DA_VPS "hostname; docker -v; ollama list"
```
Para facilitar, adicione em `C:\Users\<você>\.ssh\config`:
```
Host f20-vps
    HostName IP_DA_VPS
    User root
    IdentityFile ~/.ssh/<sua_chave>
```

## Deploy
```bash
# no Windows
scp -r vps-brain f20-vps:/opt/
ssh f20-vps
cd /opt/vps-brain && cp .env.example .env && nano .env   # BRAIN_DOMAIN, API_TOKEN (openssl rand -hex 24), LLM_*, VAULT_HOST_PATH
docker compose up -d --build
curl https://brain.SEUDOMINIO/health
```
Se o Ollama roda no host (fora do Docker), ele precisa escutar em uma interface que o container alcance:
`OLLAMA_HOST=0.0.0.0` no serviço do Ollama + `LLM_BASE_URL=http://host.docker.internal:11434`.
**Não** abra a porta 11434 no firewall público.

## Obsidian na VPS
Opções para manter o cofre sincronizado entre o PC, o celular e a VPS:
- **Syncthing** (recomendado, gratuito, bidirecional), com a pasta montada em `VAULT_HOST_PATH`;
- repositório Git + plugin Obsidian Git (sincronização a cada X minutos).

## Fluxos n8n sugeridos (todos chamam a API com `Authorization: Bearer API_TOKEN`)
| Fluxo | Gatilho | Chamada |
|---|---|---|
| **Briefing matinal** | Cron 05:10 (treino) e 07:20 (trabalho) | Gmail (não lidos importantes) + Agenda + RSS → LLM resume → `POST /api/briefing {title, speech, items[]}` |
| **E-mail urgente** | Gmail trigger com filtro de remetentes VIP | `POST /api/push {"speech":"E-mail do cliente: …","actions":[{"action":"switch_tab","payload":{"target":"brain"}}]}` |
| **Casa** | Webhook `f20-casa` | recebe `{device, action}` → Home Assistant / eWeLink / Tuya |
| **Alerta Sentinela** | Webhook `f20-alerta` | recebe `{type:"sentry", g, image}` → Telegram/WhatsApp com a foto |
| **Biometria** | Cron 05:00 | Garmin/Health Connect/Mi Fit → `POST /api/biometrics/sync {sleep_score, resting_hr, hrv}` |

## Endpoints
`GET /health` · `POST /api/chat` · `POST /api/stt` · `GET /api/obsidian/daily` · `POST /api/obsidian/task-toggle` ·
`POST /api/obsidian/capture` · `GET|POST /api/briefing` · `POST /api/push` · `WS /ws/ui` · `POST /api/biometrics/sync` ·
`POST /api/trip` · `GET /api/home/devices` · `POST /api/home/action` · `POST /api/sentry/event` · `GET /api/youtube/search`
