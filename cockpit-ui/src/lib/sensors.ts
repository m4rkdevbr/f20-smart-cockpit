// Sensores do iPad: GPS (geofence de casa), acelerômetro (Força G + Modo Sentinela), câmera (foto do Sentinela).
import { api } from './api'
import { config } from './config'
import { useCockpit } from './store'
import { speak } from './voice'

let gOffset = { x: 0, y: 0 }
let lastG = { x: 0, y: 0 }
let nearHome = false
let lastSentry = 0

function haversine(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371e3, rad = Math.PI / 180
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

export function distanceToHome(): number | null {
  const p = useCockpit.getState().position
  if (!p || isNaN(config.homeLat)) return null
  return haversine(p, { lat: config.homeLat, lng: config.homeLng })
}

export function startGps() {
  if (!('geolocation' in navigator)) return
  navigator.geolocation.watchPosition(
    (pos) => {
      const s = useCockpit.getState()
      s.set({ position: { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy, heading: pos.coords.heading } })
      const d = distanceToHome()
      if (d === null) return
      if (!nearHome && d < 200) {
        nearHome = true
        s.setTab('home')
        s.pushAlert({ id: 'geo-home', level: 'info', title: 'Chegando em casa', message: 'Controles da casa abertos.' })
        speak('Chegando em casa. Quer abrir o portão?')
      } else if (nearHome && d > 350) nearHome = false
    },
    () => {},
    { enableHighAccuracy: true, maximumAge: 2000, timeout: 15000 },
  )
}

async function sentryCapture(g: number) {
  const s = useCockpit.getState()
  let image: string | null = null
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 1280 }, audio: false })
    const video = document.createElement('video')
    video.playsInline = true
    video.muted = true
    video.srcObject = stream
    await video.play()
    await new Promise((r) => setTimeout(r, 600))
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    canvas.getContext('2d')!.drawImage(video, 0, 0)
    image = canvas.toDataURL('image/jpeg', 0.7)
    stream.getTracks().forEach((t) => t.stop())
  } catch { /* sem permissão de câmera */ }
  api('/api/sentry/event', { body: { g: +g.toFixed(2), ts: new Date().toISOString(), position: s.position, image } }).catch(() => {})
  s.pushAlert({ id: 'sentry', level: 'crit', title: 'Sentinela', message: `Impacto de ${g.toFixed(1)} G detectado. Alerta enviado.` })
}

function onMotion(e: DeviceMotionEvent) {
  const a = e.acceleration
  if (!a || a.x == null || a.y == null) return
  const s = useCockpit.getState()
  // iPad em paisagem no painel: x do aparelho ≈ longitudinal, y ≈ lateral (ajuste com "calibrar")
  const gx = (a.y ?? 0) / 9.81 - gOffset.x
  const gy = (a.x ?? 0) / 9.81 - gOffset.y
  lastG = { x: gx, y: gy }
  s.set({ gforce: { x: s.gforce.x * 0.7 + gx * 0.3, y: s.gforce.y * 0.7 + gy * 0.3 } })

  const total = Math.sqrt((a.x ?? 0) ** 2 + (a.y ?? 0) ** 2 + (a.z ?? 0) ** 2) / 9.81
  if (s.sentry && !s.telemetry.ignition && total > 1.4 && Date.now() - lastSentry > 60000) {
    lastSentry = Date.now()
    sentryCapture(total)
  }
}

export function calibrateG() { gOffset = { x: gOffset.x + lastG.x, y: gOffset.y + lastG.y } }

/** Precisa ser chamado dentro de um toque do usuário (exigência do iOS 13+). */
export async function startMotion() {
  const DME: any = (window as any).DeviceMotionEvent
  if (!DME) return
  try { if (typeof DME.requestPermission === 'function') { const r = await DME.requestPermission(); if (r !== 'granted') return } } catch { return }
  window.addEventListener('devicemotion', onMotion)
}
