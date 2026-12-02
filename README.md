<div align="center">

# F20 Smart Cockpit — BMW 1 Series (F20)

**A study project that turns an old iPad Air 2 and a Raspberry Pi into a digital instrument cluster and voice AI copilot for a BMW 1 Series (F20, 116i 2013), with live OBD2 telemetry, a 3D vehicle view and a self-hosted LLM "brain".**

[![CI](https://github.com/m4rkdevbr/f20-smart-cockpit/actions/workflows/ci.yml/badge.svg)](https://github.com/m4rkdevbr/f20-smart-cockpit/actions/workflows/ci.yml)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-3D-000000?logo=threedotjs)
![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-brain-009688?logo=fastapi&logoColor=white)
![Raspberry Pi](https://img.shields.io/badge/Raspberry%20Pi-gateway-A22846?logo=raspberrypi&logoColor=white)

[Screenshots](#screenshots) · [Architecture](#architecture) · [Engineering decisions](#engineering-decisions) · [Run the simulator](#run-the-simulator) · [Português](README.pt-BR.md)

</div>

![Dashboard](docs/screenshots/dashboard.jpg)

## Why

My car is a 2013 BMW 116i (F20, N13 engine) with a small screen and no modern infotainment. Instead of buying an aftermarket head unit, I used it as a lab to practice real-time frontend, hardware integration and applied AI under hard constraints: a 2 GB RAM iPad stuck on iPadOS 15, a Bluetooth OBD2 adapter, a car battery, and a 4G hotspot.

> Study and learning project. It is not affiliated with or endorsed by BMW. Safety first: video is covered above 5 km/h and only audio keeps playing.

## Screenshots

| Boot sequence | Vehicle health + 3D model | Voice AI copilot |
|---|---|---|
| ![Boot](docs/screenshots/boot.jpg) | ![Vehicle](docs/screenshots/vehicle.jpg) | ![AI](docs/screenshots/ai-copilot.jpg) |

## What it does

- **Digital cluster** with speed and RPM arcs, fuel, consumption, turbo pressure, engine and oil temperatures, gear and drive mode, in three themes.
- **Vehicle health**: oil level, AGM battery voltage and estimated health, air-fuel ratio and fuel trims, ignition timing and knock, service intervals (CBS), fault scan and clear.
- **Virtual dyno and G-force meter** from speed and device sensors (0–100 timing, wheel horsepower estimate).
- **Interactive 3D model** of the car (Three.js) with lights, doors and trunk states.
- **Voice AI copilot**: "how is the engine?", "take me to work", "sport mode", "write this in my notes", "open the gate". The model answers with **function calls** that the dashboard executes.
- **Navigation, media and smart home** panels, daily briefing (calendar, e-mail, weather) pushed from n8n when the car starts, and a sentinel mode.
- **iDrive-style controls**: arrow keys or a rotary knob navigate, Enter selects, Esc goes back, **V** talks to the AI.

## Architecture

```mermaid
flowchart TB
  subgraph Car["In the car"]
    OBD["OBD2 adapter<br/>ELM327 (Bluetooth / Wi-Fi)"]
    PI["Raspberry Pi Zero 2 W<br/>obd-daemon (Python)"]
    IPAD["iPad Air 2 · PWA in kiosk mode<br/>cockpit-ui (React + Three.js)"]
    OBD -- "rfcomm / TCP" --> PI
    PI -- "wss telemetry :8765" --> IPAD
    PI -- "https UI :8443" --> IPAD
  end
  subgraph Cloud["VPS (Docker + Caddy, Let's Encrypt)"]
    BRAIN["vps-brain · FastAPI<br/>LLM router + function calling"]
    LLM["Ollama / llama-server<br/>main · fast · reasoning models"]
    VAULT["Obsidian vault<br/>daily notes, logbook, maintenance"]
    N8N["n8n<br/>briefing, e-mail, home automation"]
    BRAIN <--> LLM
    BRAIN <--> VAULT
    N8N -- "/api/briefing" --> BRAIN
  end
  IPAD <-- "4G · /api/chat + /ws/ui push" --> BRAIN
```

| Module | Stack | Role |
|---|---|---|
| [`cockpit-ui/`](cockpit-ui) | Vite, React 18, TypeScript, Tailwind 3, Zustand, Three.js, Leaflet, Capacitor | The dashboard. Also ships as an Android app with a native OBD plugin (`ObdLinkPlugin.java`) and a TypeScript ELM327 driver |
| [`obd-daemon/`](obd-daemon) | Python, python-obd, websockets | Reads standard PIDs and BMW UDS diagnostics, streams telemetry, serves the UI over TLS, includes a realistic simulator |
| [`vps-brain/`](vps-brain) | FastAPI, Docker, Caddy | LLM router with fallbacks, function calling into the dashboard, Obsidian notes, n8n briefing, WebSocket push to the car |
| [`pi-gateway/`](pi-gateway) | Bash, systemd | One-shot provisioning of the Raspberry Pi |
| [`scripts/`](scripts) | PowerShell, Python | Dev setup on Windows, deploy to the Pi and the VPS, end-to-end smoke test |

## Engineering decisions

| First idea | Real constraint | Decision |
|---|---|---|
| Next.js running on the iPad | 2 GB RAM, no benefit from SSR in a kiosk | **Vite + React** static build served by the daemon |
| Tailwind CSS v4 | Needs Safari 16.4+, the iPad stops at iPadOS 15.8 | **Tailwind 3.4** with a `safari15` build target |
| Read Bluetooth OBD from the iPad | iOS exposes no classic Bluetooth (SPP) to web apps | Daemon on a **Raspberry Pi** (rfcomm) or a **Wi-Fi** adapter |
| Microphone, GPS, motion in Safari | Only available in a secure context | Local TLS (mkcert) on the Pi, Let's Encrypt on the VPS |
| One big LLM in the cloud | Latency and cost on 4G | **Router**: main model on a home GPU, small fast model for intents, fallback on the VPS; the panel degrades to offline mode |
| Invent BMW-specific addresses | Oil level, CBS and real gear live in BMW modules via UDS | UDS mechanism ready in `bmw_uds.py`; DIDs are validated on the car, never guessed |

Full notes in [docs/00_ARQUITETURA.md](docs/00_ARQUITETURA.md) (Portuguese).

## Run the simulator

No car needed. The UI runs with simulated telemetry:

```bash
cd cockpit-ui
npm install
npm run dev          # open http://localhost:5173, tap "Toque para ligar"
```

Full stack on Windows (UI + daemon + brain):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\windows\setup-dev.ps1
powershell -ExecutionPolicy Bypass -File scripts\windows\dev.ps1
obd-daemon\.venv\Scripts\python scripts\smoke_test.py
```

Hardware and VPS guides: [docs/02_HARDWARE_E_REDE.md](docs/02_HARDWARE_E_REDE.md) and [docs/03_VPS_HOSTINGER_N8N.md](docs/03_VPS_HOSTINGER_N8N.md).

## Status

| Part | State |
|---|---|
| Cockpit UI, simulator, voice, dyno, G-force, 3D model | Working in the simulator |
| OBD daemon, standard PIDs | Simulator tested, on-car validation in progress |
| BMW UDS diagnostics | Experimental |
| VPS brain (LLM router, notes, briefing, push) | Tested locally, CI on every push |
| Raspberry Pi gateway | Waiting for hardware |

## What I practiced

Real-time UI on old hardware, WebSocket telemetry, Three.js, offline-first PWA, a native Capacitor plugin, automotive diagnostics (OBD2, ELM327, UDS), LLM function calling and model routing, self-hosting with Docker and Caddy, and n8n automations.

## Author

**Fábio Marques**, Full-Stack & AI Engineer · [LinkedIn](https://www.linkedin.com/in/m4rkdev/) · [GitHub](https://github.com/m4rkdevbr)

MIT License.
