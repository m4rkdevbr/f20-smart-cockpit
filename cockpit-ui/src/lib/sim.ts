// Simulador realista BMW 116i F20 (N13 1.6 turbo + ZF 8HP). Usado quando o daemon OBD não está acessível.
import type { Cbs, Dtc, Gear, Telemetry } from '../types'

const RATIOS = [4.714, 3.143, 2.106, 1.667, 1.285, 1.0, 0.839, 0.667]
const FINAL = 3.15
const TIRE_M = 1.95 // circunferência 205/55 R16

const BASE_CBS: Cbs[] = [
  { item: 'Óleo do motor', km: 8200, status: 'ok' },
  { item: 'Pastilhas dianteiras', km: 21800, status: 'ok' },
  { item: 'Pastilhas traseiras', km: 4100, status: 'due' },
  { item: 'Fluido de freio', months: 3, status: 'due' },
  { item: 'Inspeção veicular', months: 10, status: 'ok' },
]

export function initialTelemetry(): Telemetry {
  return {
    ts: Date.now(), source: 'browser-sim', ignition: false,
    speed: 0, rpm: 0, gear: 'P', gearNum: 0, cruise: false,
    coolant: 28, oilTemp: 26, oilLevelPct: 82, boostBar: 0,
    fuelPct: 64, fuelL: 33.3, rangeKm: 470, battery: 12.6, crank: null,
    outsideTemp: 24, odo: 148230, trip: 0, instConsumption: 0, avgConsumption: 7.4,
    afr: 14.7, stft: 0, ltft: 2.3, timingAdv: 10, knockRetard: 0,
    doors: { fl: false, fr: false, rl: false, rr: false, trunk: false }, lights: true,
    dtcs: [], cbs: BASE_CBS,
  }
}

// Ciclo de condução: [velocidade alvo km/h, duração s, marcha]
const CYCLE: [number, number, Gear][] = [
  [0, 6, 'P'], [0, 2, 'D'], [52, 16, 'D'], [0, 6, 'D'], [105, 18, 'D'], [70, 12, 'D'], [0, 8, 'D'], [0, 10, 'P'],
]

const approach = (v: number, target: number, rate: number) => v + (target - v) * Math.min(1, rate)
const noise = (a: number) => (Math.random() - 0.5) * a

export function createSim() {
  const t = initialTelemetry()
  let step = 0
  let stepT = 0
  let started = false
  let distKm = 0
  let fuelUsedL = 0

  function pickGear(speed: number, accel: boolean): number {
    if (speed < 2) return 1
    const wheelRpm = (speed / 3.6 / TIRE_M) * 60 * FINAL
    const threshold = accel ? 2300 : 1300
    let g = 1
    for (let i = 0; i < RATIOS.length; i++) if (wheelRpm * RATIOS[i] >= threshold) g = i + 1
    return g
  }

  return {
    step(dt: number): Telemetry {
      if (!started) {
        started = true
        t.ignition = true
        t.crank = { minV: 10.4 + noise(0.4), health: 86, ts: Date.now() }
      }
      const [target, dur, gear] = CYCLE[step]
      stepT += dt
      if (stepT > dur && Math.abs(t.speed - target) < 2) { step = (step + 1) % CYCLE.length; stepT = 0 }

      const accel = target > t.speed + 1
      const braking = target < t.speed - 1
      const dv = accel ? 9.5 * dt : braking ? -13 * dt : (target - t.speed) * dt
      t.speed = Math.max(0, t.speed + dv)
      if (target === 0 && t.speed < 0.8) t.speed = 0
      t.gear = gear
      t.gearNum = t.gear === 'D' ? pickGear(t.speed, accel) : 0

      const wheelRpm = (t.speed / 3.6 / TIRE_M) * 60 * FINAL
      const idle = t.coolant < 50 ? 950 : 720
      t.rpm = t.speed > 2 && t.gearNum > 0 ? Math.max(idle, wheelRpm * RATIOS[t.gearNum - 1]) : idle + noise(30)
      t.boostBar = accel ? Math.min(1.05, (t.rpm / 3200) * 0.95) + noise(0.04) : Math.max(-0.4, -0.35 + noise(0.05))

      // Aquecimento: termostato mapeado do N13 (≈108 °C ECO, cai para ~95 °C em carga)
      const coolantTarget = accel && t.speed > 60 ? 98 : 106
      t.coolant = approach(t.coolant, coolantTarget, dt * 0.025)
      t.oilTemp = approach(t.oilTemp, t.coolant - 4, dt * 0.012)

      // Consumo
      const lph = accel ? 9 + t.rpm / 900 : t.speed > 2 ? 3.2 : 0.7
      fuelUsedL += (lph / 3600) * dt
      distKm += (t.speed / 3600) * dt
      t.trip = distKm
      t.odo = 148230 + distKm
      t.instConsumption = t.speed > 5 ? (lph / t.speed) * 100 : 0
      t.avgConsumption = distKm > 2 ? (fuelUsedL / distKm) * 100 : 7.4
      t.fuelL = Math.max(0, 33.3 - fuelUsedL)
      t.fuelPct = (t.fuelL / 52) * 100
      t.rangeKm = (t.fuelL / Math.min(14, Math.max(5, t.avgConsumption))) * 100

      t.battery = 14.2 + noise(0.1)
      t.afr = accel ? 12.9 + noise(0.3) : 14.7 + noise(0.25)
      t.stft = noise(4)
      t.ltft = 2.3 + noise(0.2)
      t.timingAdv = accel ? 8 + noise(3) : 22 + noise(4)
      t.knockRetard = accel && Math.random() < 0.02 ? 1.5 : 0
      t.cruise = t.speed > 90 && !accel && !braking
      t.outsideTemp = 24
      t.ts = Date.now()
      return { ...t, doors: { ...t.doors }, dtcs: [...t.dtcs], cbs: [...t.cbs] }
    },
    command(cmd: { cmd: string }): Dtc[] | null {
      if (cmd.cmd === 'scan_dtc') {
        t.dtcs = [
          { code: 'SIM-29F1', module: 'DME', desc: '[SIMULADO] Mistura pobre banco 1 — verificar vazamento de vácuo', status: 'pendente' },
        ]
        return t.dtcs
      }
      if (cmd.cmd === 'clear_dtc') { t.dtcs = []; return [] }
      return null
    },
  }
}
