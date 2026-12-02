# F20 Smart Cockpit — BMW Série 1 (F20)

[English](README.md) · **Português**

Projeto de estudo: um iPad Air 2 antigo e um Raspberry Pi viram painel digital e copiloto de IA por voz para um BMW Série 1 (F20, 116i 2013), com telemetria OBD2 em tempo real, modelo 3D do carro e um "cérebro" com LLM auto-hospedado.

> Projeto pessoal de estudo, sem vínculo com a BMW. Segurança: acima de 5 km/h o vídeo é coberto e só o áudio continua.

![Painel](docs/screenshots/dashboard.jpg)

## O que ele faz

- Cluster digital (velocidade, RPM, consumo, turbo, temperaturas, marcha) em três temas.
- Saúde do veículo: óleo, bateria AGM, mistura ar-combustível, ponto e knock, revisões (CBS), leitura e limpeza de falhas.
- Dyno virtual, medidor de Força G e modelo 3D interativo (Three.js).
- Copiloto de IA por voz com **function calling**: o modelo devolve ações que o painel executa.
- Navegação, mídia, casa inteligente, briefing diário via n8n e modo sentinela.

## Arquitetura

| Módulo | Stack | Papel |
|---|---|---|
| `cockpit-ui/` | Vite, React 18, TypeScript, Tailwind 3, Zustand, Three.js, Leaflet, Capacitor | Painel (PWA e app Android com plugin OBD nativo) |
| `obd-daemon/` | Python, python-obd, websockets | Telemetria OBD2 e UDS BMW, simulador, servidor TLS da UI |
| `vps-brain/` | FastAPI, Docker, Caddy | Roteador de LLMs com fallback, function calling, Obsidian, n8n, push por WebSocket |
| `pi-gateway/` | Bash, systemd | Provisionamento do Raspberry Pi |

Decisões e limitações reais em [docs/00_ARQUITETURA.md](docs/00_ARQUITETURA.md).

## Rodar o simulador

```bash
cd cockpit-ui && npm install && npm run dev
```

Abra http://localhost:5173 e toque em "Toque para ligar".

## Autor

**Fábio Marques**, Full-Stack & AI Engineer · [LinkedIn](https://www.linkedin.com/in/m4rkdev/)
