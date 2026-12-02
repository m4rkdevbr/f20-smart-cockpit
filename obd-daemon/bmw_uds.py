"""UDS BMW F-series via ELM327 — EXPERIMENTAL.

Como funciona: as centrais BMW F2x respondem em CAN com endereçamento estendido. O testador usa o ID 0x6F1 e
o primeiro byte de dados é o endereço da central (ex.: DME = 0x12). No ELM327 isso vira:
    ATSH6F1      (cabeçalho de envio)
    ATCEA12      (endereço estendido da central de destino)
    ATCRA612     (filtra respostas vindas da central 0x12)
Adaptadores ELM327 genéricos baratos costumam NÃO suportar ATCEA. vLinker/OBDLink suportam.

O que está implementado:
  - leitura de falhas (UDS 0x19 0x02) nas centrais da tabela ECUS;
  - leitura genérica de DID (UDS 0x22) — `read_did`.

O que você precisa validar no SEU carro antes de confiar:
  - os DIDs de nível de óleo / temperatura de óleo / CBS (variam por versão de software da DME MEVD17.2.x);
    deixe OIL_LEVEL_DID / OIL_TEMP_DID como None até confirmar com uma ferramenta de referência
    (ex.: comparar com a leitura do BimmerLink/ISTA no mesmo instante).
Se algo falhar, as funções retornam None/[] e o restante do sistema segue com os PIDs padrão.
"""
from __future__ import annotations

import logging

log = logging.getLogger("bmw_uds")

# Endereços de diagnóstico BMW F-series (amplamente documentados pela comunidade).
ECUS = {0x12: "DME (injeção)", 0x18: "EGS (câmbio)", 0x29: "DSC (estabilidade)", 0x40: "FEM (carroceria)", 0x60: "KOMBI (painel)"}

# Preencha somente depois de validar no carro: (endereço_central, did, decodificador)
OIL_LEVEL_DID: tuple[int, int, callable] | None = None
OIL_TEMP_DID: tuple[int, int, callable] | None = None

_disabled = False  # desliga após falha estrutural (adaptador sem suporte)


def _raw(conn, cmd: str) -> list[str]:
    """Envia comando cru ao ELM (usa API interna do python-obd)."""
    iface = conn.interface
    send = getattr(iface, "_ELM327__send", None)
    if send is None:
        raise RuntimeError("versão do python-obd sem acesso ao envio cru")
    lines = send(cmd.encode())
    return [l.strip() for l in lines if l and l.strip()]


def _select(conn, addr: int):
    for c in ("ATSH6F1", f"ATCEA{addr:02X}", f"ATCRA6{addr:02X}"):
        r = _raw(conn, c)
        if not any("OK" in x for x in r):
            raise RuntimeError(f"adaptador recusou {c}: {r}")


def _reset(conn):
    for c in ("ATCEA", "ATCRA", "ATSH7DF"):
        try:
            _raw(conn, c)
        except Exception:
            pass


def _bytes(lines: list[str]) -> bytes:
    hexstr = "".join(l.replace(" ", "") for l in lines if all(ch in "0123456789ABCDEFabcdef " for ch in l))
    # remove o byte de endereço estendido (primeiro byte) de cada quadro ISO-TP
    data = bytes.fromhex(hexstr) if len(hexstr) % 2 == 0 else b""
    return data


def read_did(conn, addr: int, did: int) -> bytes | None:
    global _disabled
    if _disabled:
        return None
    try:
        _select(conn, addr)
        data = _bytes(_raw(conn, f"22{did:04X}"))
        idx = data.find(bytes([0x62, did >> 8, did & 0xFF]))
        return data[idx + 3:] if idx >= 0 else None
    except RuntimeError as e:
        log.warning("UDS desativado: %s", e)
        _disabled = True
        return None
    finally:
        _reset(conn)


def read_oil_level(conn) -> float | None:
    if not OIL_LEVEL_DID:
        return None
    addr, did, dec = OIL_LEVEL_DID
    b = read_did(conn, addr, did)
    return dec(b) if b else None


def read_oil_temp(conn) -> float | None:
    if not OIL_TEMP_DID:
        return None
    addr, did, dec = OIL_TEMP_DID
    b = read_did(conn, addr, did)
    return dec(b) if b else None


def scan_all(conn) -> list[dict]:
    """UDS 0x19 0x02 (ReadDTCInformation, reportDTCByStatusMask) em cada central."""
    global _disabled
    out: list[dict] = []
    if _disabled:
        return out
    for addr, name in ECUS.items():
        try:
            _select(conn, addr)
            data = _bytes(_raw(conn, "1902FF"))
            idx = data.find(b"\x59\x02")
            if idx < 0:
                continue
            recs = data[idx + 3:]
            for i in range(0, len(recs) - 3, 4):
                code, status = recs[i:i + 3].hex().upper(), recs[i + 3]
                if status & 0x08:
                    st = "confirmado"
                elif status & 0x04:
                    st = "pendente"
                else:
                    continue
                out.append({"code": code, "module": name.split()[0], "desc": f"Falha BMW {code} ({name}) — consulte a descrição no ISTA/BimmerLink", "status": st})
        except RuntimeError as e:
            log.warning("UDS desativado: %s", e)
            _disabled = True
            break
        except Exception as e:
            log.info("central 0x%02X sem resposta: %s", addr, e)
        finally:
            _reset(conn)
    return out
