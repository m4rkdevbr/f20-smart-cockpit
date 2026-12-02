"""Fonte real: adaptador ELM327/vLinker via python-obd.

PIDs padrão (SAE J1979) funcionam em qualquer adaptador. Funções exclusivas BMW (nível eletrônico de óleo,
CBS, marcha real do câmbio, falhas de outras centrais) usam UDS em `bmw_uds.py` — EXPERIMENTAL, valide no carro.
"""
from __future__ import annotations

import logging
import threading
import time
from collections import deque

import obd

import bmw_uds
from sim import CBS, FINAL, RATIOS, TIRE_M

log = logging.getLogger("elm")
TANK_L = 52.0

FAST = ["SPEED", "RPM", "INTAKE_PRESSURE", "COMMANDED_EQUIV_RATIO", "TIMING_ADVANCE", "SHORT_FUEL_TRIM_1"]
SLOW = ["COOLANT_TEMP", "OIL_TEMP", "BAROMETRIC_PRESSURE", "FUEL_LEVEL", "CONTROL_MODULE_VOLTAGE", "AMBIANT_AIR_TEMP", "LONG_FUEL_TRIM_1"]


def mag(r, unit: str | None = None):
    if r is None or r.is_null() or r.value is None:
        return None
    v = r.value
    try:
        return float(v.to(unit).magnitude) if unit else float(v.magnitude)
    except AttributeError:
        return float(v)


class ElmSource:
    def __init__(self, port: str | None):
        self.port = port
        self.conn: obd.OBD | None = None
        self.lock = threading.Lock()
        self.events: list[dict] = []
        self.supported: set[str] = set()
        self.volt_hist: deque = deque(maxlen=40)
        self.was_off = True
        self.stopped_since = time.time()
        self.dist = 0.0
        self.last_ts = time.time()
        self.t = {
            "ts": 0, "source": "elm", "ignition": False, "speed": 0.0, "rpm": 0.0, "gear": "P", "gearNum": 0, "cruise": False,
            "coolant": 0.0, "oilTemp": 0.0, "oilLevelPct": None, "boostBar": 0.0, "fuelPct": 0.0, "fuelL": 0.0, "rangeKm": 0.0,
            "battery": 0.0, "crank": None, "outsideTemp": 0.0, "odo": 0.0, "trip": 0.0, "instConsumption": 0.0, "avgConsumption": 7.5,
            "afr": 14.7, "stft": 0.0, "ltft": 0.0, "timingAdv": 0.0, "knockRetard": 0.0,
            "doors": {"fl": False, "fr": False, "rl": False, "rr": False, "trunk": False}, "lights": False, "dtcs": [], "cbs": CBS,
        }

    # ------------------------------------------------------------------ conexão
    def start(self):
        threading.Thread(target=self._loop, daemon=True).start()

    def _connect(self):
        log.info("conectando ao adaptador em %s", self.port or "auto")
        self.conn = obd.OBD(self.port, fast=False, timeout=2)
        if not self.conn.is_connected():
            raise ConnectionError(self.conn.status())
        self.supported = {c.name for c in self.conn.supported_commands}
        log.info("conectado: %s · %d PIDs suportados", self.conn.protocol_name(), len(self.supported))
        self.events.append({"id": "obd-on", "level": "info", "title": "OBD", "message": f"Adaptador conectado ({self.conn.protocol_name()})"})

    def _q(self, name: str):
        if name not in self.supported and not name.startswith("ELM"):
            return None
        return self.conn.query(obd.commands[name])

    def _loop(self):
        tick = 0
        while True:
            try:
                if not self.conn or not self.conn.is_connected():
                    self._connect()
                self._poll(slow=(tick % 10 == 0))
                tick += 1
            except Exception as e:  # adaptador desligado, carro desligado, Bluetooth caiu...
                log.warning("OBD indisponível: %s — nova tentativa em 5 s", e)
                with self.lock:
                    self.t["ignition"] = False
                    self.t["rpm"] = 0
                    self.t["speed"] = 0
                self.conn = None
                time.sleep(5)

    # ------------------------------------------------------------------ leitura
    def _poll(self, slow: bool):
        vals = {n: self._q(n) for n in FAST}
        if slow:
            vals.update({n: self._q(n) for n in SLOW})
        volt = mag(self.conn.query(obd.commands.ELM_VOLTAGE))
        now = time.time()
        with self.lock:
            t = self.t
            spd = mag(vals["SPEED"], "kph")
            rpm = mag(vals["RPM"])
            if spd is not None:
                dt = now - self.last_ts
                self.dist += spd / 3600 * dt
                t["speed"] = spd
            self.last_ts = now
            if rpm is not None:
                t["rpm"] = rpm
            if volt is not None:
                t["battery"] = volt
                self.volt_hist.append((now, volt))
            self._crank_and_ignition(now)
            self._gear()
            m = mag(vals["INTAKE_PRESSURE"], "kPa")
            if m is not None:
                baro = mag(vals.get("BAROMETRIC_PRESSURE"), "kPa") if slow else None
                self._baro = baro or getattr(self, "_baro", 89.0)  # Brasília ≈ 89 kPa
                t["boostBar"] = (m - self._baro) / 100
            lam = mag(vals["COMMANDED_EQUIV_RATIO"])
            if lam:
                t["afr"] = lam * 14.7
            for k, name in (("timingAdv", "TIMING_ADVANCE"), ("stft", "SHORT_FUEL_TRIM_1")):
                v = mag(vals[name])
                if v is not None:
                    t[k] = v
            if slow:
                for k, name, unit in (("coolant", "COOLANT_TEMP", "degC"), ("oilTemp", "OIL_TEMP", "degC"), ("outsideTemp", "AMBIANT_AIR_TEMP", "degC"), ("ltft", "LONG_FUEL_TRIM_1", None)):
                    v = mag(vals.get(name), unit)
                    if v is not None:
                        t[k] = v
                if "OIL_TEMP" not in self.supported:
                    t["oilTemp"] = bmw_uds.read_oil_temp(self.conn) or t["coolant"] - 5
                fuel = mag(vals.get("FUEL_LEVEL"))
                if fuel is not None:
                    t["fuelPct"] = fuel
                    t["fuelL"] = fuel / 100 * TANK_L
                    t["rangeKm"] = t["fuelL"] / max(5.0, t["avgConsumption"]) * 100
                oil = bmw_uds.read_oil_level(self.conn)
                if oil is not None:
                    t["oilLevelPct"] = oil
            t["trip"] = self.dist
            t["ts"] = int(now * 1000)

    def _gear(self):
        """O OBD padrão não informa a posição do câmbio: inferimos pela relação rpm/velocidade."""
        t = self.t
        if t["speed"] < 1:
            if time.time() - self.stopped_since > 5:
                t["gear"], t["gearNum"] = "P", 0
            return
        self.stopped_since = time.time()
        wheel = t["speed"] / 3.6 / TIRE_M * 60 * FINAL
        ratio = t["rpm"] / wheel if wheel else 0
        t["gear"] = "D"
        t["gearNum"] = min(range(len(RATIOS)), key=lambda i: abs(RATIOS[i] - ratio)) + 1

    def _crank_and_ignition(self, now: float):
        t = self.t
        running = t["rpm"] > 400
        if running and self.was_off:
            window = [v for ts, v in self.volt_hist if now - ts < 4]
            if window:
                min_v = min(window)
                health = max(0, min(100, int((min_v - 9.0) / (10.8 - 9.0) * 100)))
                t["crank"] = {"minV": min_v, "health": health, "ts": int(now * 1000)}
                log.info("partida: tensão mínima %.2f V → saúde %d%%", min_v, health)
        self.was_off = not running and t["battery"] < 13.0
        t["ignition"] = running or t["battery"] >= 12.9

    # ------------------------------------------------------------------ interface
    def snapshot(self) -> dict:
        with self.lock:
            return {**self.t, "doors": dict(self.t["doors"]), "dtcs": list(self.t["dtcs"])}

    def drain_events(self) -> list[dict]:
        ev, self.events = self.events, []
        return ev

    def command(self, cmd: dict):
        c = cmd.get("cmd")
        if not self.conn:
            return {"error": "adaptador desconectado"}
        if c == "scan_dtc":
            dtcs = [{"code": code, "module": "OBD", "desc": desc or "Descrição não disponível", "status": "confirmado"}
                    for code, desc in (self.conn.query(obd.commands.GET_DTC).value or [])]
            if "GET_CURRENT_DTC" in self.supported:
                dtcs += [{"code": code, "module": "OBD", "desc": desc or "", "status": "pendente"}
                         for code, desc in (self.conn.query(obd.commands.GET_CURRENT_DTC).value or [])]
            dtcs += bmw_uds.scan_all(self.conn)  # centrais BMW (experimental)
            with self.lock:
                self.t["dtcs"] = dtcs
            return dtcs
        if c == "clear_dtc":
            if self.t["speed"] > 0:
                return {"error": "só com o carro parado"}
            self.conn.query(obd.commands.CLEAR_DTC)
            with self.lock:
                self.t["dtcs"] = []
            return []
        return None
