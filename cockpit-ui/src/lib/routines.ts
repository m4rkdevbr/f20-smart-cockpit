// Rotinas contextuais: briefing ao ligar o carro e diário de bordo ao desligar.
import type { Telemetry } from '../types'
import { api } from './api'
import { useCockpit, type Briefing } from './store'
import { speak } from './voice'

let tripStart: { ts: number; odo: number; fuel: number } | null = null
let maxCoolant = 0

export async function loadBriefing(announce: boolean) {
  api('/api/biometrics').then((bio) => useCockpit.getState().set({ bio: bio && Object.keys(bio).length ? bio : null })).catch(() => {})
  try {
    const b = await api<Briefing>('/api/briefing')
    useCockpit.getState().set({ briefing: b })
    if (announce && b.speech) setTimeout(() => speak(b.speech!), 2500)
  } catch { /* VPS offline: segue sem briefing */ }
}
// Atualiza briefing/biometria a cada 10 min (n8n pode ter publicado e-mails novos)
setInterval(() => loadBriefing(false), 10 * 60 * 1000)

// Computador de bordo (como o "Trip" do iDrive): tempo em movimento e velocidade média
let driveSecs = 0
let lastTs = 0
export function trackTrip(t: Telemetry) {
  if (t.coolant > maxCoolant) maxCoolant = t.coolant
  if (!tripStart && t.ignition) tripStart = { ts: Date.now(), odo: t.odo - t.trip, fuel: t.fuelL }
  if (lastTs && t.speed > 1) driveSecs += Math.min(2, (t.ts - lastTs) / 1000)
  lastTs = t.ts
}
export function tripStats(t: Telemetry) {
  const km = tripStart ? t.odo - tripStart.odo : t.trip
  const elapsedMin = tripStart ? (Date.now() - tripStart.ts) / 60000 : 0
  return { km, elapsedMin, avgSpeed: driveSecs > 30 ? km / (driveSecs / 3600) : 0, maxCoolant }
}

export function onIgnitionChange(on: boolean, t: Telemetry) {
  if (on) {
    tripStart = { ts: Date.now(), odo: t.odo, fuel: t.fuelL }
    maxCoolant = t.coolant
    driveSecs = 0
    api('/api/warmup', { body: {}, timeout: 8000 }).catch(() => {}) // carrega o modelo da IA enquanto o motor aquece
    loadBriefing(true)
    return
  }
  if (!tripStart) return
  const km = t.odo - tripStart.odo
  if (km < 0.2) return
  const s = useCockpit.getState()
  api('/api/trip', {
    body: {
      started_at: new Date(tripStart.ts).toISOString(),
      ended_at: new Date().toISOString(),
      distance_km: +km.toFixed(1),
      duration_min: +((Date.now() - tripStart.ts) / 60000).toFixed(0),
      fuel_used_l: +(tripStart.fuel - t.fuelL).toFixed(2),
      avg_consumption: +t.avgConsumption.toFixed(1),
      max_coolant: +maxCoolant.toFixed(0),
      dtcs: t.dtcs.map((d) => d.code),
      best_0_100: s.dyno.best0100,
      position: s.position,
    },
  }).catch(() => {})
  tripStart = null
}
