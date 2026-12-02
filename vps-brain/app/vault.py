"""Acesso ao cofre do Obsidian (pasta de .md sincronizada na VPS via Syncthing/Git/Obsidian Sync→rclone)."""
from __future__ import annotations

import os
import re
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

VAULT = Path(os.getenv("VAULT_PATH", "./vault"))
DAILY_DIR = os.getenv("DAILY_DIR", "Daily")
CAR_DIR = os.getenv("CAR_DIR", "BMW F20")
TZ = ZoneInfo(os.getenv("TZ_NAME", "America/Sao_Paulo"))
TASK_RE = re.compile(r"^(\s*)- \[( |x|X)\] (.+)$")


def now() -> datetime:
    return datetime.now(TZ)


def _safe(rel: str) -> Path:
    p = (VAULT / rel).resolve()
    if VAULT.resolve() not in p.parents and p != VAULT.resolve():
        raise ValueError("caminho fora do cofre")
    return p


def daily_path() -> Path:
    p = _safe(f"{DAILY_DIR}/{now():%Y-%m-%d}.md")
    if not p.exists():
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(f"# {now():%Y-%m-%d}\n\n## Tarefas\n\n## Notas do carro\n", encoding="utf-8")
    return p


def read_daily() -> dict:
    p = daily_path()
    lines = p.read_text(encoding="utf-8").splitlines()
    tasks = []
    for i, line in enumerate(lines):
        m = TASK_RE.match(line)
        if m:
            tasks.append({"line": i, "text": m.group(3), "done": m.group(2).lower() == "x"})
    return {"date": f"{now():%Y-%m-%d}", "path": str(p.relative_to(VAULT)), "tasks": tasks, "preview": "\n".join(lines[:60])}


def toggle_task(line: int) -> bool:
    p = daily_path()
    lines = p.read_text(encoding="utf-8").splitlines()
    m = TASK_RE.match(lines[line]) if 0 <= line < len(lines) else None
    if not m:
        return False
    done = m.group(2).lower() == "x"
    lines[line] = f"{m.group(1)}- [{' ' if done else 'x'}] {m.group(3)}"
    p.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return True


def append_to_section(path: Path, section: str, text: str):
    content = path.read_text(encoding="utf-8") if path.exists() else ""
    header = f"## {section}"
    if header in content:
        idx = content.index(header) + len(header)
        nxt = content.find("\n## ", idx)
        insert_at = len(content) if nxt < 0 else nxt
        content = content[:insert_at].rstrip("\n") + "\n" + text + "\n" + content[insert_at:]
    else:
        content = content.rstrip("\n") + f"\n\n{header}\n{text}\n"
    path.write_text(content, encoding="utf-8")


def add_task(text: str):
    append_to_section(daily_path(), "Tarefas", f"- [ ] {text}")


def capture(text: str, position: dict | None = None):
    geo = f" 📍[{position['lat']:.5f},{position['lng']:.5f}](geo:{position['lat']},{position['lng']})" if position else ""
    append_to_section(daily_path(), "Notas do carro", f"- {now():%H:%M} 🚗 {text}{geo}")


def create_note(title: str, content: str, tags: list[str] | None = None, folder: str = "Inbox") -> str:
    slug = re.sub(r'[\\/:*?"<>|#^\[\]]', "", title).strip()[:80] or f"Nota {now():%H%M}"
    p = _safe(f"{folder}/{slug}.md")
    p.parent.mkdir(parents=True, exist_ok=True)
    front = "---\ncreated: {}\nsource: f20-cockpit\ntags: [{}]\n---\n\n".format(now().isoformat(timespec="minutes"), ", ".join(tags or ["carro"]))
    p.write_text(front + f"# {title}\n\n{content}\n", encoding="utf-8")
    append_to_section(daily_path(), "Notas do carro", f"- {now():%H:%M} [[{slug}]]")
    return str(p.relative_to(VAULT))


def append_logbook(row: dict):
    p = _safe(f"{CAR_DIR}/Diário de Bordo.md")
    p.parent.mkdir(parents=True, exist_ok=True)
    if not p.exists():
        p.write_text("# Diário de Bordo — BMW 116i F20\n\n| Data | Km | Min | L | L/100 | Máx °C | 0-100 | Falhas |\n|---|---|---|---|---|---|---|---|\n", encoding="utf-8")
    line = "| {d} | {distance_km} | {duration_min} | {fuel_used_l} | {avg_consumption} | {max_coolant} | {z} | {f} |\n".format(
        d=now().strftime("%d/%m %H:%M"), z=row.get("best_0_100") or "—", f=", ".join(row.get("dtcs") or []) or "—", **{k: row.get(k, "—") for k in ("distance_km", "duration_min", "fuel_used_l", "avg_consumption", "max_coolant")})
    with p.open("a", encoding="utf-8") as f:
        f.write(line)


def log_maintenance(text: str, km: int | None = None):
    p = _safe(f"{CAR_DIR}/Manutenção.md")
    p.parent.mkdir(parents=True, exist_ok=True)
    if not p.exists():
        p.write_text("# Manutenção — BMW 116i F20\n\n", encoding="utf-8")
    with p.open("a", encoding="utf-8") as f:
        f.write(f"- {now():%d/%m/%Y}{f' · {km} km' if km else ''} — {text}\n")


def search(query: str, k: int = 3, max_chars: int = 500) -> list[dict]:
    """Busca por palavras-chave (RAG leve). Troque por embeddings quando o cofre crescer."""
    words = [w for w in re.findall(r"\w{4,}", query.lower()) if w not in {"para", "como", "qual", "quais", "minha", "minhas", "sobre", "hoje", "quando"}]
    if not words or not VAULT.exists():
        return []
    scored = []
    for p in VAULT.rglob("*.md"):
        if any(part.startswith(".") for part in p.parts):
            continue
        try:
            txt = p.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue
        low = txt.lower()
        score = sum(low.count(w) for w in words) + 3 * sum(w in p.stem.lower() for w in words)
        if score:
            pos = min((low.find(w) for w in words if w in low), default=0)
            scored.append((score, p, txt[max(0, pos - 150): pos + max_chars]))
    scored.sort(key=lambda x: -x[0])
    return [{"note": str(p.relative_to(VAULT)), "snippet": s} for _, p, s in scored[:k]]
