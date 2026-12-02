#!/usr/bin/env python3
"""F20 Cockpit daemon — telemetria OBD2 (real ou simulada) via WebSocket + servidor estático da UI.

Roda no Raspberry Pi do carro.

Variáveis de ambiente:
  OBD_SOURCE   sim | elm               (padrão: sim)
  OBD_PORT     porta do adaptador: /dev/rfcomm0 (Bluetooth no Pi), socket://192.168.0.10:35000 (Wi-Fi), COM5 (Windows)
  WS_PORT      porta do WebSocket      (padrão: 8765)
  HTTP_PORT    porta da UI estática    (padrão: 8443 com TLS, 8080 sem)
  STATIC_DIR   pasta do build da UI    (padrão: ../cockpit-ui/dist)
  TLS_CERT / TLS_KEY   certificado (mkcert) — necessário p/ microfone, GPS e sensores no iPad
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import ssl
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import websockets

from sim import Simulator

log = logging.getLogger("cockpit")
logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"), format="%(asctime)s %(levelname)s %(name)s: %(message)s")

HERE = Path(__file__).resolve().parent
SOURCE = os.getenv("OBD_SOURCE", "sim")
WS_PORT = int(os.getenv("WS_PORT", "8765"))
TLS_CERT, TLS_KEY = os.getenv("TLS_CERT"), os.getenv("TLS_KEY")
HTTP_PORT = int(os.getenv("HTTP_PORT", "8443" if TLS_CERT else "8080"))
STATIC_DIR = Path(os.getenv("STATIC_DIR", HERE.parent / "cockpit-ui" / "dist"))

CLIENTS: set = set()


def make_source():
    if SOURCE == "elm":
        from elm_source import ElmSource  # import tardio: python-obd só é necessário no modo real
        return ElmSource(os.getenv("OBD_PORT"))
    return Simulator()


def ssl_ctx() -> ssl.SSLContext | None:
    if not (TLS_CERT and TLS_KEY):
        return None
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(TLS_CERT, TLS_KEY)
    return ctx


async def handler(ws, source):
    CLIENTS.add(ws)
    log.info("cliente conectado (%d)", len(CLIENTS))
    try:
        async for raw in ws:
            try:
                cmd = json.loads(raw)
            except ValueError:
                continue
            result = await asyncio.to_thread(source.command, cmd)
            if result is not None:
                await ws.send(json.dumps({"type": "command_result", "cmd": cmd.get("cmd"), "data": result}))
    except websockets.ConnectionClosed:
        pass
    finally:
        CLIENTS.discard(ws)


async def broadcast_loop(source, hz: float = 5.0):
    while True:
        if CLIENTS:
            msg = json.dumps({"type": "telemetry", "data": source.snapshot()})
            websockets.broadcast(CLIENTS, msg)
            for ev in source.drain_events():
                websockets.broadcast(CLIENTS, json.dumps({"type": "event", "data": ev}))
        await asyncio.sleep(1 / hz)


class SpaHandler(SimpleHTTPRequestHandler):
    """Serve o build da UI; rotas desconhecidas caem no index.html."""
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".webmanifest": "application/manifest+json", ".js": "text/javascript", ".svg": "image/svg+xml"}

    def send_head(self):
        path = Path(self.translate_path(self.path))
        if not path.exists():
            self.path = "/index.html"
        return super().send_head()

    def end_headers(self):
        if self.path.endswith("index.html") or self.path == "/":
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *args):
        pass


def start_static_server():
    if not STATIC_DIR.exists():
        log.warning("STATIC_DIR %s não existe — servidor de UI desativado (rode `npm run build`)", STATIC_DIR)
        return
    httpd = ThreadingHTTPServer(("0.0.0.0", HTTP_PORT), partial(SpaHandler, directory=str(STATIC_DIR)))
    ctx = ssl_ctx()
    if ctx:
        httpd.socket = ctx.wrap_socket(httpd.socket, server_side=True)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    log.info("UI em %s://0.0.0.0:%d", "https" if ctx else "http", HTTP_PORT)


async def main():
    source = make_source()
    source.start()
    start_static_server()
    async with websockets.serve(lambda ws: handler(ws, source), "0.0.0.0", WS_PORT, ssl=ssl_ctx()):
        log.info("telemetria (%s) em %s://0.0.0.0:%d", SOURCE, "wss" if TLS_CERT else "ws", WS_PORT)
        await broadcast_loop(source)


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
