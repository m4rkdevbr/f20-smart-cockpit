"""Ponte com o Hermes Agent (Nous Research) que roda na mesma VPS (API compatível com OpenAI em 127.0.0.1:8642).

O carro delega ao Hermes o que precisa de ferramentas: pesquisa na web, Telegram, Notion, agenda, tarefas longas.
O pedido roda em segundo plano; quando o Hermes termina, o resultado é falado no painel (push /ws/ui)
e guardado no Obsidian compartilhado (pasta Hermes/).
"""
from __future__ import annotations

import logging
import os
import re
import time
from typing import Awaitable, Callable

import httpx

from . import vault
from .llm import openai_url

log = logging.getLogger("hermes")
HERMES_URL = os.getenv("HERMES_URL", "").rstrip("/")
HERMES_KEY = os.getenv("HERMES_API_KEY", "")
HERMES_MODEL = os.getenv("HERMES_API_MODEL", "hermes-agent")
HERMES_TIMEOUT = float(os.getenv("HERMES_TIMEOUT", "300"))
enabled = bool(HERMES_URL)

CONTEXT = ("Pedido feito pelo motorista ({driver}) a partir do painel da BMW 116i F20, enquanto dirige. "
           "Execute a tarefa usando suas ferramentas. Responda em português do Brasil, começando por um resumo "
           "de no máximo 2 frases que possa ser lido em voz alta; detalhes depois, em Markdown.")


def _speakable(text: str, limit: int = 380) -> str:
    """Primeiro parágrafo, sem Markdown, cortado em frase — para a voz do carro."""
    first = re.split(r"\n\s*\n", text.strip(), maxsplit=1)[0]
    clean = re.sub(r"[#*_`>\[\]]|\(https?://[^)]+\)", "", first)
    clean = re.sub(r"\s+", " ", clean).strip()
    if len(clean) <= limit:
        return clean
    cut = clean[:limit]
    return cut[: cut.rfind(".") + 1] or cut + "…"


async def health() -> dict:
    if not enabled:
        return {"enabled": False}
    try:
        async with httpx.AsyncClient(timeout=5) as c:
            r = await c.get(f"{HERMES_URL}/health")
        return {"enabled": True, "ok": r.status_code == 200}
    except httpx.HTTPError as e:
        return {"enabled": True, "ok": False, "error": str(e)}


async def ask(task: str, driver: str, telemetry: dict | None = None) -> str:
    messages = [
        {"role": "system", "content": CONTEXT.format(driver=driver)},
        {"role": "user", "content": task + (f"\n\n(Estado do carro: {telemetry})" if telemetry else "")},
    ]
    headers = {"Authorization": f"Bearer {HERMES_KEY}"} if HERMES_KEY else {}
    async with httpx.AsyncClient(timeout=httpx.Timeout(HERMES_TIMEOUT, connect=5)) as c:
        r = await c.post(openai_url(HERMES_URL), headers=headers, json={"model": HERMES_MODEL, "messages": messages, "stream": False})
        r.raise_for_status()
        return r.json()["choices"][0]["message"]["content"]


async def delegate(task: str, driver: str, push: Callable[[dict], Awaitable[int]], telemetry: dict | None = None):
    """Roda em segundo plano: pergunta ao Hermes, salva no Obsidian e fala o resumo no carro."""
    t0 = time.time()
    try:
        answer = await ask(task, driver, telemetry)
    except Exception as e:
        log.warning("Hermes falhou: %s", e)
        await push({"speech": "O Hermes não conseguiu concluir o pedido agora.",
                    "actions": [{"action": "show_alert", "payload": {"level": "warn", "title": "Hermes", "message": str(e)[:160]}}]})
        return
    secs = time.time() - t0
    title = f"Hermes {vault.now():%Y-%m-%d %H%M} - {task[:50]}"
    try:
        vault.create_note(title, f"**Pedido:** {task}\n\n**Resposta do Hermes** ({secs:.0f} s):\n\n{answer}", ["hermes", "carro"], folder="Hermes")
    except Exception as e:
        log.warning("não salvou no Obsidian: %s", e)
    await push({
        "speech": "Hermes: " + _speakable(answer),
        "actions": [
            {"action": "show_alert", "payload": {"level": "info", "title": "Hermes respondeu", "message": _speakable(answer, 160)}},
            {"action": "refresh_brain"},
        ],
    })
