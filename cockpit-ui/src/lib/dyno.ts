// Dyno virtual: 0-100 km/h automático e estimativa de potência na roda a partir da aceleração.
import type { Telemetry } from '../types'
import { useCockpit } from './store'

const MASS = 1450 // kg (116i + motorista)
const CDA = 0.66 // Cd 0.30 × área 2.2 m²
const CRR = 0.012
let prev: { v: number; ts: number } | null = null
let smoothA = 0

export function updateDyno(t: Telemetry) {
  const st = useCockpit.getState()
  const d = { ...st.dyno }
  const v = t.speed / 3.6
  if (prev && t.ts > prev.ts) {
    const dt = (t.ts - prev.ts) / 1000
    const a = (v - prev.v) / dt
    smoothA = smoothA * 0.8 + a * 0.2
    const p = MASS * smoothA * v + 0.5 * 1.1 * CDA * v ** 3 + CRR * MASS * 9.81 * v
    d.curWhp = smoothA > 0.3 ? Math.max(0, p / 745.7) : 0
    // N13 116i = 136 cv no virabrequim (~115 whp). Acima de 160 é ruído (GPS/OBD/ladeira).
    if (d.curWhp > d.peakWhp && d.curWhp < 160) d.peakWhp = d.curWhp
  }
  // cronômetro 0-100
  if (!d.running && prev && prev.v < 0.3 && v >= 0.3) { d.running = true; d.t0 = t.ts }
  if (d.running && t.speed >= 100) {
    const secs = (t.ts - d.t0) / 1000
    d.running = false
    d.last0100 = secs
    if (!d.best0100 || secs < d.best0100) d.best0100 = secs
  }
  if (d.running && (t.speed < 1 || t.ts - d.t0 > 30000)) d.running = false
  prev = { v, ts: t.ts }
  st.set({ dyno: d })
}

export function resetDyno() {
  useCockpit.getState().set({ dyno: { running: false, t0: 0, last0100: null, best0100: null, peakWhp: 0, curWhp: 0 } })
}
