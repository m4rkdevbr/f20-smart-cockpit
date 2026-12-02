"""F20 Brain — API do cérebro na VPS: IA conversacional com function calling, Obsidian, n8n, casa, biometria, sentinela."""
from __future__ import annotations

import asyncio
import base64
import json
import logging
import os
import sqlite3
import time
from pathlib import Path

import httpx
from fastapi import Depends, FastAPI, File, Header, HTTPException, Query, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from fastapi.responses import Response

from . import hermes, llm, vault

log = logging.getLogger("brain")
logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))

API_TOKEN = os.getenv("API_TOKEN", "dev-token")
DATA = Path(os.getenv("DATA_DIR", "./data"))
DATA.mkdir(parents=True, exist_ok=True)
DRIVER = os.getenv("DRIVER_NAME", "Motorista")
N8N_ALERT_WEBHOOK = os.getenv("N8N_ALERT_WEBHOOK", "")
HOME_WEBHOOK = os.getenv("HOME_WEBHOOK", "")
HOME_DEVICES = json.loads(os.getenv("HOME_DEVICES", '[{"id":"portao","name":"Portão da garagem","type":"gate","actions":["open","close"]},{"id":"fechadura","name":"Porta de entrada","type":"lock","actions":["unlock","lock"]},{"id":"luz_garagem","name":"Luz da garagem","type":"light","actions":["on","off"]}]'))
YOUTUBE_API_KEY = os.getenv("YOUTUBE_API_KEY", "")
INVIDIOUS_URL = os.getenv("INVIDIOUS_URL", "").rstrip("/")
STT_BASE_URL = os.getenv("STT_BASE_URL", "").rstrip("/")
STT_MODEL = os.getenv("STT_MODEL", "whisper-large-v3")
STT_API_KEY = os.getenv("STT_API_KEY", "")
WEATHER_LAT, WEATHER_LNG = os.getenv("WEATHER_LAT", "-15.79"), os.getenv("WEATHER_LNG", "-47.88")

app = FastAPI(title="F20 Brain", version="0.1.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

# ------------------------------------------------------------------ util
def auth(authorization: str = Header(default=""), token: str = Query(default="")):
    if (authorization.removeprefix("Bearer ").strip() or token) != API_TOKEN:
        raise HTTPException(401, "token inválido")


def db() -> sqlite3.Connection:
    c = sqlite3.connect(DATA / "brain.db")
    c.execute("create table if not exists messages(ts real, role text, content text)")
    c.execute("create table if not exists kv(k text primary key, v text)")
    return c


def kv_get(k: str, default=None):
    with db() as c:
        row = c.execute("select v from kv where k=?", (k,)).fetchone()
    return json.loads(row[0]) if row else default


def kv_set(k: str, v):
    with db() as c:
        c.execute("insert or replace into kv values(?,?)", (k, json.dumps(v, ensure_ascii=False)))


def history(n: int = 12) -> list[dict]:
    with db() as c:
        rows = c.execute("select role, content from messages where ts > ? order by ts desc limit ?", (time.time() - 6 * 3600, n)).fetchall()
    return [{"role": r, "content": t} for r, t in reversed(rows)]


def remember(role: str, content: str):
    with db() as c:
        c.execute("insert into messages values(?,?,?)", (time.time(), role, content))


async def notify_n8n(payload: dict):
    if not N8N_ALERT_WEBHOOK:
        return
    try:
        async with httpx.AsyncClient(timeout=10) as c:
            await c.post(N8N_ALERT_WEBHOOK, json=payload)
    except httpx.HTTPError as e:
        log.warning("n8n indisponível: %s", e)


# ------------------------------------------------------------------ push para o carro
class Hub:
    def __init__(self):
        self.clients: set[WebSocket] = set()

    async def send(self, msg: dict) -> int:
        dead = []
        for ws in self.clients:
            try:
                await ws.send_json(msg)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.clients.discard(ws)
        return len(self.clients)


hub = Hub()


@app.websocket("/ws/ui")
async def ws_ui(ws: WebSocket, token: str = ""):
    if token != API_TOKEN:
        await ws.close(code=4401)
        return
    await ws.accept()
    hub.clients.add(ws)
    try:
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        hub.clients.discard(ws)


class Push(BaseModel):
    speech: str | None = None
    actions: list[dict] = []


@app.post("/api/push", dependencies=[Depends(auth)])
async def push(p: Push):
    """n8n → carro: ex. {"speech":"E-mail urgente do cliente sobre o contrato.","actions":[{"action":"switch_tab","payload":{"target":"brain"}}]}"""
    return {"delivered_to": await hub.send(p.model_dump())}


# ------------------------------------------------------------------ IA
class ChatIn(BaseModel):
    text: str
    telemetry: dict = {}
    ui: dict = {}
    position: dict | None = None


SERVER_ACTIONS = {"create_obsidian_note", "add_task", "log_maintenance"}


def run_server_action(a: dict, telemetry: dict):
    p = a.get("payload") or {}
    if a["action"] == "create_obsidian_note":
        vault.create_note(p.get("title") or "Nota do carro", p.get("content", ""), p.get("tags"))
    elif a["action"] == "add_task" and p.get("text"):
        vault.add_task(p["text"])
    elif a["action"] == "log_maintenance" and p.get("text"):
        vault.log_maintenance(p["text"], p.get("km") or telemetry.get("odo"))


@app.post("/api/chat", dependencies=[Depends(auth)])
async def chat(body: ChatIn):
    try:
        daily = vault.read_daily()
        tasks = [t["text"] + (" ✓" if t["done"] else "") for t in daily["tasks"]][:20]
    except Exception:
        tasks = []
    ctx = {
        "now": vault.now().strftime("%A %d/%m/%Y %H:%M"),
        "telemetry": body.telemetry, "ui": body.ui, "tasks": tasks,
        "notes": vault.search(body.text), "biometrics": kv_get("biometrics"), "briefing": kv_get("briefing"),
        "home_devices": [{"id": d["id"], "name": d["name"], "actions": d["actions"]} for d in HOME_DEVICES],
    }
    messages = [{"role": "system", "content": llm.system_prompt(DRIVER, ctx)}, *history(), {"role": "user", "content": body.text}]
    try:
        reply = await llm.chat(messages, body.text)
    except Exception as e:
        log.exception("LLM falhou")
        raise HTTPException(502, f"LLM indisponível: {e}")
    for a in reply["actions"]:
        if a["action"] == "ask_hermes" and hermes.enabled:
            task = (a.get("payload") or {}).get("task") or body.text
            bg = asyncio.create_task(hermes.delegate(task, DRIVER, hub.send, body.telemetry))
            _warming.add(bg)
            bg.add_done_callback(_warming.discard)
            continue
        if a["action"] in SERVER_ACTIONS:
            try:
                run_server_action(a, body.telemetry)
            except Exception as e:
                log.warning("ação %s falhou: %s", a, e)
    remember("user", body.text)
    remember("assistant", json.dumps(reply, ensure_ascii=False))
    return reply


_warming: set = set()


@app.post("/api/warmup", dependencies=[Depends(auth)])
async def warmup():
    """Chamado pelo painel ao ligar o carro: carrega o modelo em segundo plano e responde na hora."""
    if not _warming:
        task = asyncio.create_task(llm.warmup())
        _warming.add(task)
        task.add_done_callback(_warming.discard)
    return {"ok": True, "warming": True}


class HermesIn(BaseModel):
    task: str
    telemetry: dict | None = None


@app.post("/api/hermes", dependencies=[Depends(auth)])
async def hermes_task(body: HermesIn):
    """Delegação direta ao Hermes (sem passar pela IA do carro). A resposta chega depois pelo push."""
    if not hermes.enabled:
        raise HTTPException(501, "HERMES_URL não configurado")
    bg = asyncio.create_task(hermes.delegate(body.task, DRIVER, hub.send, body.telemetry))
    _warming.add(bg)
    bg.add_done_callback(_warming.discard)
    return {"ok": True, "queued": True}


# ------------------------------------------------------------------ Voz neural (via OmniRoute, formato OpenAI /v1/audio/speech)
TTS_MODEL = os.getenv("TTS_MODEL", "")
TTS_VOICE = os.getenv("TTS_VOICE", "nova")
TTS_BASE = (os.getenv("TTS_BASE_URL") or os.getenv("OMNI_BASE_URL", "")).rstrip("/")
TTS_KEY = os.getenv("TTS_API_KEY") or os.getenv("OMNI_API_KEY", "")
TTS_INSTRUCTIONS = os.getenv("TTS_INSTRUCTIONS", "Fale em português do Brasil, com voz feminina calorosa, natural e calma, como uma copiloto.")


class TtsIn(BaseModel):
    text: str


@app.post("/api/tts", dependencies=[Depends(auth)])
async def tts(body: TtsIn):
    if not (TTS_MODEL and TTS_BASE):
        raise HTTPException(501, "TTS não configurado (TTS_MODEL)")
    url = f"{TTS_BASE}/audio/speech" if TTS_BASE.endswith("/v1") else f"{TTS_BASE}/v1/audio/speech"
    payload = {"model": TTS_MODEL, "voice": TTS_VOICE, "input": body.text[:1200], "response_format": "mp3"}
    if "gpt-4o" in TTS_MODEL:
        payload["instructions"] = TTS_INSTRUCTIONS
    headers = {"Authorization": f"Bearer {TTS_KEY}"} if TTS_KEY else {}
    async with httpx.AsyncClient(timeout=httpx.Timeout(20, connect=3)) as c:
        r = await c.post(url, headers=headers, json=payload)
    if r.status_code >= 400:
        raise HTTPException(502, f"TTS falhou: {r.status_code}")
    return Response(content=r.content, media_type=r.headers.get("content-type", "audio/mpeg"))


@app.post("/api/stt", dependencies=[Depends(auth)])
async def stt(file: UploadFile = File(...)):
    """Fallback de voz: repassa o áudio para um servidor Whisper compatível com OpenAI."""
    if not STT_BASE_URL:
        raise HTTPException(501, "STT_BASE_URL não configurado")
    headers = {"Authorization": f"Bearer {STT_API_KEY}"} if STT_API_KEY else {}
    async with httpx.AsyncClient(timeout=60) as c:
        r = await c.post(f"{STT_BASE_URL}/v1/audio/transcriptions", headers=headers, data={"model": STT_MODEL, "language": "pt"},
                         files={"file": (file.filename, await file.read(), file.content_type or "audio/mp4")})
    r.raise_for_status()
    return {"text": r.json().get("text", "")}


# ------------------------------------------------------------------ Obsidian
class LineIn(BaseModel):
    line: int


class CaptureIn(BaseModel):
    text: str
    position: dict | None = None


@app.get("/api/obsidian/daily", dependencies=[Depends(auth)])
def obsidian_daily():
    return vault.read_daily()


@app.post("/api/obsidian/task-toggle", dependencies=[Depends(auth)])
def obsidian_toggle(body: LineIn):
    if not vault.toggle_task(body.line):
        raise HTTPException(404, "linha não é tarefa")
    return {"ok": True}


@app.post("/api/obsidian/capture", dependencies=[Depends(auth)])
def obsidian_capture(body: CaptureIn):
    vault.capture(body.text, body.position)
    return {"ok": True}


# ------------------------------------------------------------------ Briefing (n8n escreve, carro lê)
class BriefingIn(BaseModel):
    title: str | None = None
    speech: str | None = None
    items: list[dict] = []


@app.post("/api/briefing", dependencies=[Depends(auth)])
async def briefing_set(b: BriefingIn):
    data = {**b.model_dump(), "ts": vault.now().isoformat()}
    kv_set("briefing", data)
    return {"ok": True}


async def weather() -> str | None:
    try:
        async with httpx.AsyncClient(timeout=6) as c:
            r = await c.get("https://api.open-meteo.com/v1/forecast", params={"latitude": WEATHER_LAT, "longitude": WEATHER_LNG, "current": "temperature_2m,precipitation", "daily": "temperature_2m_max,precipitation_probability_max", "timezone": "America/Sao_Paulo", "forecast_days": 1})
        j = r.json()
        return f"{j['current']['temperature_2m']:.0f} graus agora, máxima de {j['daily']['temperature_2m_max'][0]:.0f}, {j['daily']['precipitation_probability_max'][0]}% de chance de chuva"
    except Exception:
        return None


@app.get("/api/briefing", dependencies=[Depends(auth)])
async def briefing_get():
    b = kv_get("briefing")
    if b and b.get("ts", "")[:10] == f"{vault.now():%Y-%m-%d}":
        return b
    # Fallback gerado aqui: tarefas + clima + biometria
    hour = vault.now().hour
    greet = "Bom dia" if hour < 12 else "Boa tarde" if hour < 18 else "Boa noite"
    items, parts = [], [f"{greet}, {DRIVER}."]
    w = await weather()
    if w:
        items.append({"type": "clima", "title": w})
        parts.append(f"Tempo: {w}.")
    bio = kv_get("biometrics")
    if bio and bio.get("sleep_score") is not None:
        s = bio["sleep_score"]
        items.append({"type": "saúde", "title": f"Sono: {s}/100", "summary": "Dirija com atenção extra hoje." if s < 60 else None})
        if s < 60:
            parts.append("Seu sono foi curto, vou ficar de olho em sinais de cansaço.")
    try:
        pend = [t["text"] for t in vault.read_daily()["tasks"] if not t["done"]]
    except Exception:
        pend = []
    for t in pend[:5]:
        items.append({"type": "tarefa", "title": t})
    if pend:
        parts.append(f"Você tem {len(pend)} tarefas abertas hoje. A primeira é: {pend[0]}.")
    return {"title": f"{greet} · {vault.now():%d/%m}", "speech": " ".join(parts), "items": items, "ts": vault.now().isoformat()}


# ------------------------------------------------------------------ Biometria
@app.post("/api/biometrics/sync", dependencies=[Depends(auth)])
def biometrics_sync(data: dict):
    """Ex.: {"sleep_score":72,"sleep_hours":6.1,"resting_hr":54,"hrv":61,"body_battery":40} (via n8n / Health Connect / Garmin)."""
    kv_set("biometrics", {**data, "ts": vault.now().isoformat()})
    return {"ok": True}


@app.get("/api/biometrics", dependencies=[Depends(auth)])
def biometrics_get():
    return kv_get("biometrics", {})


# ------------------------------------------------------------------ Viagem / diário de bordo
@app.post("/api/trip", dependencies=[Depends(auth)])
async def trip(data: dict):
    vault.append_logbook(data)
    with (DATA / "trips.jsonl").open("a", encoding="utf-8") as f:
        f.write(json.dumps(data, ensure_ascii=False) + "\n")
    return {"ok": True}


# ------------------------------------------------------------------ Casa
@app.get("/api/home/devices", dependencies=[Depends(auth)])
def home_devices():
    return {"devices": HOME_DEVICES}


class HomeAction(BaseModel):
    device: str
    action: str


@app.post("/api/home/action", dependencies=[Depends(auth)])
async def home_action(a: HomeAction):
    if not any(d["id"] == a.device and a.action in d["actions"] for d in HOME_DEVICES):
        raise HTTPException(400, "dispositivo/ação desconhecido")
    if not HOME_WEBHOOK:
        raise HTTPException(501, "HOME_WEBHOOK não configurado (n8n ou Home Assistant)")
    async with httpx.AsyncClient(timeout=10) as c:
        r = await c.post(HOME_WEBHOOK, json=a.model_dump())
    r.raise_for_status()
    return {"ok": True}


# ------------------------------------------------------------------ Sentinela
class SentryIn(BaseModel):
    g: float
    ts: str
    position: dict | None = None
    image: str | None = None


@app.post("/api/sentry/event", dependencies=[Depends(auth)])
async def sentry(e: SentryIn):
    folder = DATA / "sentry"
    folder.mkdir(exist_ok=True)
    img_path = None
    if e.image and e.image.startswith("data:image"):
        img_path = folder / f"{int(time.time())}.jpg"
        img_path.write_bytes(base64.b64decode(e.image.split(",", 1)[1]))
    await notify_n8n({"type": "sentry", "g": e.g, "ts": e.ts, "position": e.position, "image_file": img_path.name if img_path else None, "image": e.image})
    return {"ok": True}


# ------------------------------------------------------------------ YouTube
@app.get("/api/youtube/search", dependencies=[Depends(auth)])
async def youtube_search(q: str):
    async with httpx.AsyncClient(timeout=10) as c:
        if YOUTUBE_API_KEY:
            r = await c.get("https://www.googleapis.com/youtube/v3/search", params={"part": "snippet", "q": q, "type": "video", "maxResults": 12, "regionCode": "BR", "relevanceLanguage": "pt", "videoEmbeddable": "true", "key": YOUTUBE_API_KEY})
            r.raise_for_status()
            return {"results": [{"id": i["id"]["videoId"], "title": i["snippet"]["title"], "channel": i["snippet"]["channelTitle"], "thumb": i["snippet"]["thumbnails"]["medium"]["url"]} for i in r.json().get("items", [])]}
        if INVIDIOUS_URL:
            r = await c.get(f"{INVIDIOUS_URL}/api/v1/search", params={"q": q, "type": "video", "region": "BR"})
            r.raise_for_status()
            return {"results": [{"id": v["videoId"], "title": v["title"], "channel": v.get("author", ""), "thumb": f"https://i.ytimg.com/vi/{v['videoId']}/mqdefault.jpg"} for v in r.json()[:12]]}
    raise HTTPException(501, "Configure YOUTUBE_API_KEY ou INVIDIOUS_URL")


@app.get("/health")
async def health():
    h = _health_base()
    h["hermes"] = await hermes.health()
    h["tts"] = {"enabled": bool(TTS_MODEL and TTS_BASE), "model": TTS_MODEL or None, "voice": TTS_VOICE if TTS_MODEL else None}
    return h


def _health_base():
    return {"ok": True, "llm": [f"{p['name']}={p['api']}:{p['model']}@{p['base']}" for p in llm.PROVIDERS], "last_llm": llm.last_provider,
            "routing": "principal (PC) → rapido (3B, perguntas curtas) → raciocinio (7B, complexas e escalada)",
            "vault": str(vault.VAULT), "vault_exists": vault.VAULT.exists()}
