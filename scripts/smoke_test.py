"""Teste ponta-a-ponta local: cérebro (HTTP) + daemon (WebSocket). Uso: python scripts/smoke_test.py"""
import asyncio
import json
import sys
import urllib.error
import urllib.request

BRAIN = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000"
WS = sys.argv[2] if len(sys.argv) > 2 else "ws://127.0.0.1:8765"
H = {"Authorization": "Bearer dev-token", "Content-Type": "application/json"}
ok = True


def call(path, body=None):
    req = urllib.request.Request(BRAIN + path, data=json.dumps(body).encode() if body is not None else None, headers=H, method="POST" if body is not None else "GET")
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()[:160]


def check(name, cond, info=""):
    global ok
    ok &= bool(cond)
    print(("PASS " if cond else "FAIL ") + name, info)


s, b = call("/health"); check("health", s == 200, b)
s, _ = call("/api/obsidian/capture", {"text": "Teste do cockpit: verificar ruído na roda dianteira"}); check("obsidian capture", s == 200)
s, b = call("/api/obsidian/daily"); check("obsidian daily", s == 200 and "date" in b, b.get("path") if isinstance(b, dict) else b)
s, _ = call("/api/biometrics/sync", {"sleep_score": 55, "resting_hr": 58}); check("biometria", s == 200)
s, b = call("/api/briefing"); check("briefing", s == 200 and "speech" in b, (b.get("speech", "") if isinstance(b, dict) else b)[:120])
s, _ = call("/api/trip", {"distance_km": 12.4, "duration_min": 21, "fuel_used_l": 1.1, "avg_consumption": 8.9, "max_coolant": 106, "dtcs": []}); check("diário de bordo", s == 200)
s, b = call("/api/home/devices"); check("casa: dispositivos", s == 200 and len(b["devices"]) > 0)
s, b = call("/api/push", {"speech": "teste de push"}); check("push n8n→carro", s == 200, b)
s, b = call("/api/chat", {"text": "como está o motor?", "telemetry": {"coolant": 104, "rpm": 2100}}); check("chat IA (precisa de LLM)", s in (200, 502), f"HTTP {s}: {str(b)[:140]}")


async def ws_test():
    import websockets
    try:
        conn = websockets.connect(WS, proxy=None)  # websockets>=15 usaria o proxy corporativo do sistema
    except TypeError:
        conn = websockets.connect(WS)
    async with conn as ws:
        msg = json.loads(await asyncio.wait_for(ws.recv(), 5))
        check("telemetria WS", msg["type"] == "telemetry", f"rpm={msg['data']['rpm']:.0f} coolant={msg['data']['coolant']:.0f}")
        await ws.send(json.dumps({"cmd": "scan_dtc"}))
        while True:
            m = json.loads(await asyncio.wait_for(ws.recv(), 5))
            if m["type"] == "command_result":
                check("scan DTC", isinstance(m["data"], list), m["data"][0]["code"] if m["data"] else "sem falhas")
                break

try:
    asyncio.run(ws_test())
except Exception as e:
    check("telemetria WS", False, repr(e))
sys.exit(0 if ok else 1)
