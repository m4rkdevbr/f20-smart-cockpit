"""Simulador realista BMW 116i F20 (N13 + ZF 8HP). Mesmo formato de dados da fonte real."""
from __future__ import annotations

import random
import threading
import time

RATIOS = [4.714, 3.143, 2.106, 1.667, 1.285, 1.0, 0.839, 0.667]
FINAL = 3.15
TIRE_M = 1.95
CYCLE = [(0, 6, "P"), (0, 2, "D"), (52, 16, "D"), (0, 6, "D"), (105, 18, "D"), (70, 12, "D"), (0, 8, "D"), (0, 10, "P")]
CBS = [
    {"item": "Óleo do motor", "km": 8200, "status": "ok"},
    {"item": "Pastilhas dianteiras", "km": 21800, "status": "ok"},
    {"item": "Pastilhas traseiras", "km": 4100, "status": "due"},
    {"item": "Fluido de freio", "months": 3, "status": "due"},
    {"item": "Inspeção veicular", "months": 10, "status": "ok"},
]


def noise(a: float) -> float:
    return (random.random() - 0.5) * a


class Simulator:
    def __init__(self):
        self.lock = threading.Lock()
        self.events: list[dict] = []
        self.dist = 0.0
        self.fuel_used = 0.0
        self.step_i = 0
        self.step_t = 0.0
        self.t = {
            "ts": 0, "source": "sim", "ignition": True, "speed": 0.0, "rpm": 0.0, "gear": "P", "gearNum": 0, "cruise": False,
            "coolant": 28.0, "oilTemp": 26.0, "oilLevelPct": 82, "boostBar": 0.0, "fuelPct": 64.0, "fuelL": 33.3, "rangeKm": 450.0,
            "battery": 14.2, "crank": {"minV": 10.4, "health": 86, "ts": int(time.time() * 1000)}, "outsideTemp": 24, "odo": 148230.0,
            "trip": 0.0, "instConsumption": 0.0, "avgConsumption": 7.4, "afr": 14.7, "stft": 0.0, "ltft": 2.3, "timingAdv": 10.0,
            "knockRetard": 0.0, "doors": {"fl": False, "fr": False, "rl": False, "rr": False, "trunk": False}, "lights": True,
            "dtcs": [], "cbs": CBS,
        }

    def start(self):
        threading.Thread(target=self._loop, daemon=True).start()

    def _gear(self, speed: float, accel: bool) -> int:
        if speed < 2:
            return 1
        wheel = speed / 3.6 / TIRE_M * 60 * FINAL
        thr = 2300 if accel else 1300
        g = 1
        for i, r in enumerate(RATIOS):
            if wheel * r >= thr:
                g = i + 1
        return g

    def _loop(self):
        last = time.time()
        while True:
            time.sleep(0.1)
            now = time.time()
            self._step(now - last)
            last = now

    def _step(self, dt: float):
        with self.lock:
            t = self.t
            target, dur, gear = CYCLE[self.step_i]
            self.step_t += dt
            if self.step_t > dur and abs(t["speed"] - target) < 2:
                self.step_i = (self.step_i + 1) % len(CYCLE)
                self.step_t = 0
            accel = target > t["speed"] + 1
            braking = target < t["speed"] - 1
            dv = 9.5 * dt if accel else -13 * dt if braking else (target - t["speed"]) * dt
            t["speed"] = max(0.0, t["speed"] + dv)
            if target == 0 and t["speed"] < 0.8:
                t["speed"] = 0.0
            t["gear"] = gear
            t["gearNum"] = self._gear(t["speed"], accel) if gear == "D" else 0
            wheel = t["speed"] / 3.6 / TIRE_M * 60 * FINAL
            idle = 950 if t["coolant"] < 50 else 720
            t["rpm"] = max(idle, wheel * RATIOS[t["gearNum"] - 1]) if t["speed"] > 2 and t["gearNum"] else idle + noise(30)
            t["boostBar"] = min(1.05, t["rpm"] / 3200 * 0.95) + noise(0.04) if accel else -0.35 + noise(0.05)
            ct = 98 if accel and t["speed"] > 60 else 106
            t["coolant"] += (ct - t["coolant"]) * min(1, dt * 0.025)
            t["oilTemp"] += (t["coolant"] - 4 - t["oilTemp"]) * min(1, dt * 0.012)
            lph = 9 + t["rpm"] / 900 if accel else 3.2 if t["speed"] > 2 else 0.7
            self.fuel_used += lph / 3600 * dt
            self.dist += t["speed"] / 3600 * dt
            t["trip"] = self.dist
            t["odo"] = 148230 + self.dist
            t["instConsumption"] = lph / t["speed"] * 100 if t["speed"] > 5 else 0
            t["avgConsumption"] = self.fuel_used / self.dist * 100 if self.dist > 2 else 7.4
            t["fuelL"] = max(0.0, 33.3 - self.fuel_used)
            t["fuelPct"] = t["fuelL"] / 52 * 100
            t["rangeKm"] = t["fuelL"] / min(14, max(5, t["avgConsumption"])) * 100
            t["battery"] = 14.2 + noise(0.1)
            t["afr"] = 12.9 + noise(0.3) if accel else 14.7 + noise(0.25)
            t["stft"] = noise(4)
            t["ltft"] = 2.3 + noise(0.2)
            t["timingAdv"] = 8 + noise(3) if accel else 22 + noise(4)
            t["knockRetard"] = 1.5 if accel and random.random() < 0.02 else 0.0
            t["cruise"] = t["speed"] > 90 and not accel and not braking
            t["ts"] = int(time.time() * 1000)

    def snapshot(self) -> dict:
        with self.lock:
            return {**self.t, "doors": dict(self.t["doors"]), "dtcs": list(self.t["dtcs"])}

    def drain_events(self) -> list[dict]:
        ev, self.events = self.events, []
        return ev

    def command(self, cmd: dict):
        c = cmd.get("cmd")
        with self.lock:
            if c == "scan_dtc":
                self.t["dtcs"] = [{"code": "SIM-29F1", "module": "DME", "desc": "[SIMULADO] Mistura pobre banco 1 — verificar vácuo", "status": "pendente"}]
                return self.t["dtcs"]
            if c == "clear_dtc":
                if self.t["speed"] > 0:
                    return {"error": "só com o carro parado"}
                self.t["dtcs"] = []
                return []
        return None
