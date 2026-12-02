"""Cliente LLM: Ollama nativo ou qualquer API compatível com OpenAI (vLLM, LM Studio, llama.cpp, Groq...)."""
from __future__ import annotations

import json
import os
import re

import httpx

LLM_API = os.getenv("LLM_API", "ollama")  # ollama | openai
LLM_BASE_URL = os.getenv("LLM_BASE_URL", "http://localhost:11434").rstrip("/")
LLM_MODEL = os.getenv("LLM_MODEL", "qwen2.5:7b-instruct")
LLM_API_KEY = os.getenv("LLM_API_KEY", "")
LLM_TIMEOUT = float(os.getenv("LLM_TIMEOUT", "170"))  # CPU: modelo frio leva ~60 s só para carregar

ACTIONS_DOC = """
Ações que você pode devolver em "actions" (lista, pode ser vazia):
- {"action":"switch_tab","payload":{"target":"dash|nav|vehicle|media|apps|brain|home|ai"}}   (dash = tela de Início)
- {"action":"change_theme","payload":{"theme":"id7|mperf|classic"}}      (mperf = esportivo ///M)
- {"action":"navigate_to","payload":{"query":"endereço ou lugar"}}
- {"action":"play_youtube","payload":{"query":"termo de busca"}}         (com o carro em movimento só toca o áudio)
- {"action":"run_obd_diagnostic"}                                           (varre falhas nas centrais)
- {"action":"clear_dtc"}                                                    (só parado e se o motorista pedir explicitamente)
- {"action":"trigger_smarthome","payload":{"device":"id","action":"open|close|lock|unlock|on|off|toggle"}}
- {"action":"open_app","payload":{"scheme":"waze://|spotify://|googlechrome://|youtube://|whatsapp://"}}
- {"action":"create_obsidian_note","payload":{"title":"...","content":"markdown","tags":["..."]}}
- {"action":"add_task","payload":{"text":"..."}}
- {"action":"log_maintenance","payload":{"text":"...","km":123456}}
- {"action":"set_expanded","payload":{"value":true}}                       (tela cheia, só parado)
- {"action":"set_sentry","payload":{"value":true}}
- {"action":"ask_hermes","payload":{"task":"pedido completo e claro"}}   (delegar ao Hermes Agent da VPS)
  Use ask_hermes quando precisar de FERRAMENTAS que você não tem: pesquisar na internet, notícias de agora, preços,
  mandar mensagem no Telegram, criar/consultar algo no Notion, agendar/lembrar, tarefas longas de várias etapas.
  Nesses casos fale só algo curto como "Pedi ao Hermes, já te aviso." — a resposta dele chega depois, falada no carro.
"""


def system_prompt(driver: str, ctx: dict) -> str:
    return f"""Você é o F20, copiloto de IA embarcado na BMW 116i F20 2013 (motor N13 1.6 turbo, câmbio ZF 8HP) do {driver}.
Fale português do Brasil, natural e CURTO (1 a 3 frases): o motorista está dirigindo e vai OUVIR a resposta.
Você conhece mecânica BMW: o N13 tem termostato mapeado (≈108 °C em uso leve, ≈90-95 °C em carga), sem vareta de óleo (nível eletrônico),
bateria AGM registrada. Seja proativo com segurança, mas nunca alarmista sem dados.
Regras: nunca sugira vídeo com o carro em movimento; não incentive mexer no celular dirigindo; se não souber, diga.
Responda SEMPRE e SOMENTE um JSON: {{"speech": "texto falado", "actions": [ ... ]}}
{ACTIONS_DOC}
Dispositivos da casa disponíveis: {json.dumps(ctx.get('home_devices', []), ensure_ascii=False)}

ESTADO ATUAL:
- Data/hora: {ctx.get('now')}
- Telemetria do carro: {json.dumps(ctx.get('telemetry', {}), ensure_ascii=False)}
- Interface: {json.dumps(ctx.get('ui', {}), ensure_ascii=False)}
- Biometria (relógio): {json.dumps(ctx.get('biometrics'), ensure_ascii=False)}
- Tarefas de hoje (Obsidian): {json.dumps(ctx.get('tasks', []), ensure_ascii=False)}
- Trechos relevantes do Obsidian: {json.dumps(ctx.get('notes', []), ensure_ascii=False)}
- Último briefing: {json.dumps(ctx.get('briefing'), ensure_ascii=False)}
"""


DONT_KNOW = re.compile(r"\b(n[ãa]o sei|n[ãa]o tenho (certeza|informa)|n[ãa]o consigo|desculpe)", re.I)


def parse_reply(text: str) -> tuple[dict, bool]:
    """Retorna (resposta, válida). Inválida = não veio JSON, veio sem fala, ou o modelo disse que não sabe."""
    valid = True
    try:
        data = json.loads(text)
    except ValueError:
        m = re.search(r"\{.*\}", text, re.S)
        try:
            data = json.loads(m.group(0)) if m else {}
        except ValueError:
            data = {}
        if not data:
            return {"speech": text.strip()[:400], "actions": []}, False
    if not isinstance(data, dict):
        return {"speech": "", "actions": []}, False
    acts = data.get("actions") or []
    if isinstance(acts, dict):
        acts = [acts]
    speech = str(data.get("speech", "")).strip()
    acts = [a for a in acts if isinstance(a, dict) and "action" in a]
    if (not speech and not acts) or DONT_KNOW.search(speech):
        valid = False
    return {"speech": speech, "actions": acts}, valid


# ───────────────────────── Provedores ─────────────────────────
# principal : Ollama do PC com GPU (gpt-oss:20b) via Tailscale — quando o PC está ligado.
# rapido    : qwen2.5:3b na CPU da VPS — perguntas curtas e comandos (~4-6 s).
# raciocinio: qwen2.5:7b na CPU da VPS — diagnóstico, "por quê", comparações (~10-15 s).
def _prov(name, api, base, model, key="", connect=5.0):
    return {"name": name, "api": api, "base": (base or "").rstrip("/"), "model": model, "key": key, "connect": connect}


PRINCIPAL = _prov("principal", LLM_API, LLM_BASE_URL, LLM_MODEL, LLM_API_KEY, float(os.getenv("LLM_CONNECT_TIMEOUT", "3")))
# OmniRoute (gateway de modelos na própria VPS, o mesmo que o Hermes usa): modelos de nuvem rápidos, API compatível com OpenAI
OMNI = _prov("omni", "openai", os.getenv("OMNI_BASE_URL", ""), os.getenv("OMNI_MODEL", ""), os.getenv("OMNI_API_KEY", ""), 3.0) \
    if os.getenv("OMNI_BASE_URL") and os.getenv("OMNI_MODEL") else None
_VPS_BASE = os.getenv("LLM_FALLBACK_BASE_URL", "")
_VPS_API = os.getenv("LLM_FALLBACK_API", "ollama")
RAPIDO = _prov("rapido", _VPS_API, _VPS_BASE, os.getenv("LLM_FAST_MODEL", "qwen2.5:3b-instruct")) if _VPS_BASE and os.getenv("LLM_FAST_MODEL", "x") else None
RACIOCINIO = _prov("raciocinio", _VPS_API, _VPS_BASE, os.getenv("LLM_FALLBACK_MODEL", "qwen2.5:7b-instruct-q4_K_M")) if _VPS_BASE else None
OMNI_TIMEOUT = float(os.getenv("OMNI_TIMEOUT", "35"))
PROVIDERS = [p for p in (OMNI, PRINCIPAL, RAPIDO, RACIOCINIO) if p]  # exposto no /health
last_provider: str | None = None

# Roteamento por regra (classificar com IA custaria segundos a mais na CPU)
COMPLEX = re.compile(r"\b(por ?qu[eê]|porque|diagn[oó]stic|c[oó]digo|dtc|falha|erro|compar|explica|analis|causa|motivo|devo|recomend|resum|planej|diferen[çc]a|hist[oó]ric)", re.I)


def is_simple(text: str) -> bool:
    return len(text.split()) <= 12 and not COMPLEX.search(text) and text.count("?") <= 1


def route(text: str) -> list[dict]:
    """Ordem: OmniRoute (nuvem, rápido) → PC com GPU → na CPU da VPS, 3B para o simples e 7B para o resto/escalada."""
    order = [OMNI] if OMNI else []
    order.append(PRINCIPAL)
    if is_simple(text) and RAPIDO:
        order.append(RAPIDO)
    if RACIOCINIO:
        order.append(RACIOCINIO)
    return order


def openai_url(base: str) -> str:
    """Aceita base com ou sem /v1 (ex.: http://127.0.0.1:20128 ou http://127.0.0.1:20128/v1)."""
    return f"{base}/chat/completions" if base.rstrip("/").endswith("/v1") else f"{base}/v1/chat/completions"


async def _call(p: dict, messages: list[dict]) -> str:
    timeout = httpx.Timeout(OMNI_TIMEOUT if p is OMNI else LLM_TIMEOUT, connect=p["connect"])
    async with httpx.AsyncClient(timeout=timeout) as c:
        if p["api"] == "ollama":
            r = await c.post(f"{p['base']}/api/chat", json={"model": p["model"], "messages": messages, "stream": False, "format": "json", "options": {"temperature": 0.4}, "keep_alive": "30m"})
            r.raise_for_status()
            return r.json()["message"]["content"]
        headers = {"Authorization": f"Bearer {p['key']}"} if p["key"] else {}
        body = {"model": p["model"], "messages": messages, "temperature": 0.4, "response_format": {"type": "json_object"}}
        r = await c.post(openai_url(p["base"]), headers=headers, json=body)
        if r.status_code in (400, 422):  # nem todo modelo/provedor aceita response_format: tenta sem
            body.pop("response_format")
            r = await c.post(openai_url(p["base"]), headers=headers, json=body)
        r.raise_for_status()
        return r.json()["choices"][0]["message"]["content"]


async def warmup() -> list[str]:
    """Carrega na memória o PC (se ligado) ou, na VPS, o 3B e depois o 7B (keep_alive 30 min)."""
    done = []
    if OMNI:
        return ["omni (nuvem: não precisa aquecer)"]
    for p in PROVIDERS:
        if p["api"] != "ollama":
            continue
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(180, connect=p["connect"])) as c:
                r = await c.post(f"{p['base']}/api/generate", json={"model": p["model"], "keep_alive": "30m"})
                r.raise_for_status()
            done.append(f"{p['name']}:{p['model']}")
            if p is PRINCIPAL:
                break  # PC com GPU respondeu: não precisa ocupar a RAM da VPS
        except Exception:
            continue
    return done


async def chat(messages: list[dict], text: str = "") -> dict:
    global last_provider
    errors, fallback_reply = [], None
    for p in route(text):
        try:
            content = await _call(p, messages)
        except Exception as e:  # PC desligado, modelo ausente (404), timeout...
            errors.append(f"{p['name']}: {e}")
            continue
        reply, valid = parse_reply(content)
        if valid or p is RACIOCINIO:
            last_provider = f"{p['name']}:{p['model']}"
            return reply
        fallback_reply = reply  # 3B respondeu mal: escala para o próximo
        errors.append(f"{p['name']}: resposta inválida, escalando")
    if fallback_reply:
        return fallback_reply
    raise RuntimeError(" | ".join(errors))
