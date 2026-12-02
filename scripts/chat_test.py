"""Testa a IA do cérebro com frases reais de motorista. Uso: python scripts/chat_test.py [URL]"""
import json
import sys
import time
import urllib.request

URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8001"
TEL = {"speed": 62, "rpm": 2400, "gear": "D", "coolant": 104, "oil_temp": 68, "fuel_pct": 23, "range_km": 180, "battery_v": 14.1, "dtcs": [], "ignition": True}
PHRASES = [
    "como está o motor?",
    "coloca o painel no modo esportivo e me leva para o trabalho",
    "anota no Obsidian: trocar o filtro de ar na próxima revisão",
    "toca um vídeo de review do BMW 116i",
]
for text in PHRASES:
    t0 = time.time()
    req = urllib.request.Request(URL + "/api/chat", data=json.dumps({"text": text, "telemetry": TEL, "ui": {"tab": "nav", "parked": False}}).encode(),
                                 headers={"Authorization": "Bearer dev-token", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=180) as r:
            out = json.loads(r.read())
        print(f"\n> {text}  ({time.time() - t0:.1f}s)\n  fala: {out['speech']}\n  ações: {json.dumps(out['actions'], ensure_ascii=False)}")
    except Exception as e:
        print(f"\n> {text}\n  ERRO: {e}")
with urllib.request.urlopen(urllib.request.Request(URL + "/health")) as r:
    print("\nprovedor usado:", json.loads(r.read())["last_llm"])
