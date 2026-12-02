# F20 Smart Cockpit — Arquitetura

```
            ┌──────────────── VPS Hostinger (HTTPS via Caddy) ────────────────┐
            │  vps-brain (FastAPI)  ── LLM local (Ollama/llama-server)          │
            │     ├─ /api/chat  → function calling (ações JSON p/ o painel)     │
            │     ├─ Obsidian vault (Daily, Diário de Bordo, Manutenção)        │
            │     ├─ /api/briefing ← n8n (e-mails, agenda, notícias)            │
            │     ├─ /api/push → WebSocket /ws/ui → o carro fala                 │
            │     └─ casa (n8n/Home Assistant), biometria, sentinela, YouTube   │
            └───────────────▲─────────────────────────────────────────────────┘
                            │ 4G (hotspot do celular)
   ┌────────── carro ───────┴──────────────────────────────────────────┐
   │ iPad Air 2 (PWA em tela cheia, Acesso Guiado)                      │
   │   cockpit-ui: cluster ID7 / ///M / clássico + 7 módulos + voz      │
   │        ▲ wss://…:8765 (telemetria)    ▲ https://…:8443 (UI)        │
   │ Raspberry Pi Zero 2 W                                               │
   │   obd-daemon: python-obd + UDS BMW + simulador                     │
   │        ▲ Bluetooth clássico (rfcomm) ou Wi-Fi                      │
   │ Adaptador OBD2 (vLinker / OBDLink / Vgate iCar Pro)                │
   └────────────────────────────────────────────────────────────────────┘
```

## Decisões de engenharia (e o que foi corrigido do plano original)

| Plano original | Problema real | Decisão |
|---|---|---|
| Next.js 14 rodando dentro do iPad | 2 GB de RAM, Node pesado no iOS, nada que o SSR traga para um kiosk | **Vite + React 18**, build estático servido pelo daemon |
| Tailwind CSS v4 | exige Safari 16.4+; o iPad Air 2 para no iPadOS 15.8 → **tela quebrada** | **Tailwind 3.4**, build com alvo `safari15` |
| python-obd lendo Bluetooth no iPad | iOS não expõe Bluetooth clássico (SPP) a apps; o Safari não tem Web Bluetooth | daemon roda no **Raspberry Pi** (BT via rfcomm) **ou** adaptador **Wi-Fi** (`socket://192.168.0.10:35000`) |
| Depender de modificações no sistema do iPad | frágil, quebra a cada reinício e dificulta manutenção | tudo roda como **PWA padrão + Raspberry Pi**, sem alterar o iOS |
| YouTube no painel | assistir vídeo dirigindo: CTB art. 252 + risco | acima de 5 km/h o vídeo é coberto e só o **áudio** continua |
| Nível de óleo, CBS, marcha real (dados BMW) | ficam nas centrais BMW, só via UDS, e cada DME tem DIDs próprios | mecanismo UDS pronto em `bmw_uds.py`, **DIDs a validar no carro** (não inventamos endereços) |
| Microfone, GPS e acelerômetro no Safari | só funcionam em **HTTPS** (contexto seguro) | daemon com TLS (mkcert) + VPS com Let's Encrypt via Caddy |

## Riscos físicos
- **Bateria do iPad sob sol de Brasília**: bateria de lítio velha + calor + carga contínua = risco de **estufar**. Use para-sol, não deixe o iPad no painel estacionado ao sol e considere um carregador com corte (o Pi pode cortar a energia por relé quando a ignição desliga).
- **Modo Sentinela** precisa do iPad ligado com a tela acesa → consome a bateria do carro. Use com timer.

## Módulos e estado (v0.1)
| Módulo | Pasta | Estado |
|---|---|---|
| Cluster 3 temas, 7 módulos, voz, botão iDrive, guardião N13, dyno, Força G, sentinela, geofence | `cockpit-ui/` | ✅ funcionando (testado no simulador) |
| Telemetria OBD padrão + simulador + servidor da UI | `obd-daemon/` | ✅ simulador testado · 🟡 modo real a testar no carro |
| UDS BMW (falhas de DME/EGS/DSC/FEM/KOMBI) | `obd-daemon/bmw_uds.py` | 🟡 experimental |
| Cérebro: IA + Obsidian + briefing + push + casa + biometria + sentinela + YouTube | `vps-brain/` | ✅ testado localmente · ⏳ deploy na VPS |
| Gateway Pi | `pi-gateway/` | ⏳ aguardando hardware |
