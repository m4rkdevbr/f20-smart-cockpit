"""Testes do roteador de modelos (sem rede). Rode: .venv\\Scripts\\python test_router.py"""
import asyncio
import os

os.environ.update({"LLM_BASE_URL": "http://pc:11434", "LLM_MODEL": "gpt-oss:20b", "LLM_FALLBACK_BASE_URL": "http://vps:11434",
                   "LLM_FALLBACK_MODEL": "qwen2.5:7b", "LLM_FAST_MODEL": "qwen2.5:3b-instruct"})
from app import llm  # noqa: E402

calls: list[str] = []


def fake(behaviour: dict):
    async def _call(p, messages):
        calls.append(p["name"])
        b = behaviour.get(p["name"], "down")
        if b == "down":
            raise ConnectionError("offline")
        return b
    return _call


OK = '{"speech":"Motor a 92 graus, tudo normal.","actions":[]}'
NAO_SEI = '{"speech":"Desculpe, não sei responder isso.","actions":[]}'
LIXO = 'Claro! O motor está ótimo'
results = []


def check(name, cond):
    results.append(cond)
    print(("PASS " if cond else "FAIL ") + name, calls)


async def run(text, behaviour):
    calls.clear()
    llm._call = fake(behaviour)
    return await llm.chat([], text)


async def main():
    check("simples → 3B", llm.is_simple("como está o motor?"))
    check("diagnóstico → complexa", not llm.is_simple("por que o motor está esquentando tanto hoje?"))
    check("código de falha → complexa", not llm.is_simple("o que significa o código 29F1"))
    check("frase longa → complexa", not llm.is_simple("me fala a temperatura do motor do óleo da água e se a bateria está boa agora mesmo"))

    r = await run("como está o motor?", {"rapido": OK, "raciocinio": OK})
    check("PC desligado + simples: usa 3B", calls == ["principal", "rapido"] and r["speech"].startswith("Motor"))

    r = await run("como está o motor?", {"rapido": NAO_SEI, "raciocinio": OK})
    check("3B diz 'não sei': escala p/ 7B", calls == ["principal", "rapido", "raciocinio"] and "92" in r["speech"])

    r = await run("como está o motor?", {"rapido": LIXO, "raciocinio": OK})
    check("3B devolve não-JSON: escala p/ 7B", calls[-1] == "raciocinio" and llm.last_provider.startswith("raciocinio"))

    r = await run("por que a mistura está pobre?", {"rapido": OK, "raciocinio": OK})
    check("complexa vai direto ao 7B (pula 3B)", calls == ["principal", "raciocinio"])

    r = await run("como está o motor?", {"principal": OK, "rapido": OK, "raciocinio": OK})
    check("PC ligado: GPU responde e VPS nem é chamada", calls == ["principal"])

    r = await run("como está o motor?", {"rapido": OK})
    check("7B fora mas 3B ok", calls == ["principal", "rapido"])

    try:
        await run("oi", {})
        check("tudo fora: erro", False)
    except RuntimeError:
        check("tudo fora: erro (painel cai no modo offline)", True)

asyncio.run(main())
raise SystemExit(0 if all(results) else 1)
