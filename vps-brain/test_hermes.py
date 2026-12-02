"""Teste da ponte Hermes sem rede: Hermes falso, cofre temporário, push capturado."""
import asyncio
import os
import tempfile

tmp = tempfile.mkdtemp()
os.environ.update({"VAULT_PATH": tmp, "HERMES_URL": "http://127.0.0.1:8642"})
from app import hermes  # noqa: E402
from pathlib import Path  # noqa: E402

ANSWER = ("O preço da gasolina comum em Brasília está em média **R$ 6,29** hoje, segundo a ANP.\n\n"
          "## Detalhes\n- Posto mais barato perto do centro: R$ 6,09\n- Fonte: [ANP](https://www.gov.br/anp)")
pushed = []


async def fake_ask(task, driver, telemetry=None):
    await asyncio.sleep(0.05)
    return ANSWER


async def push(msg):
    pushed.append(msg)
    return 1


async def main():
    hermes.ask = fake_ask
    await hermes.delegate("qual o preço da gasolina hoje em Brasília?", "Motorista", push)
    notes = list(Path(tmp, "Hermes").glob("*.md"))
    ok1 = len(notes) == 1 and "R$ 6,29" in notes[0].read_text(encoding="utf-8")
    sp = pushed[0]["speech"]
    ok2 = sp.startswith("Hermes:") and "**" not in sp and "Detalhes" not in sp
    ok3 = any(a["action"] == "refresh_brain" for a in pushed[0]["actions"])
    daily = list(Path(tmp, "Daily").glob("*.md"))[0].read_text(encoding="utf-8")
    ok4 = "[[Hermes" in daily

    async def boom(*a, **k):
        raise ConnectionError("hermes fora")
    hermes.ask = boom
    pushed.clear()
    await hermes.delegate("x", "Motorista", push)
    ok5 = "não conseguiu" in pushed[0]["speech"]
    for name, ok in [("nota salva em Hermes/", ok1), ("fala limpa (sem markdown, só o resumo)", ok2),
                     ("painel recarrega o Cérebro", ok3), ("link na Daily Note", ok4), ("falha avisada por voz", ok5)]:
        print(("PASS " if ok else "FAIL ") + name)
    print("fala:", sp)
    return all([ok1, ok2, ok3, ok4, ok5])

raise SystemExit(0 if asyncio.run(main()) else 1)
