import { create } from 'zustand'
import type { AiState, Alert, ChatMsg, Tab, Telemetry, Theme } from '../types'
import { initialTelemetry } from './sim'

export interface Dyno { running: boolean; t0: number; last0100: number | null; best0100: number | null; peakWhp: number; curWhp: number }
export interface Briefing { title?: string; speech?: string; items: { type: string; title: string; summary?: string }[]; ts?: string }

interface CockpitState {
  telemetry: Telemetry
  obdLink: boolean
  vpsLink: boolean
  theme: Theme
  tab: Tab
  expanded: boolean
  alerts: Alert[]
  ai: AiState
  chat: ChatMsg[]
  youtube: { query?: string; videoId?: string; nonce: number }
  navTarget: { query: string; nonce: number } | null
  position: { lat: number; lng: number; acc: number; heading: number | null } | null
  gforce: { x: number; y: number }
  dyno: Dyno
  briefing: Briefing | null
  sentry: boolean
  brainNonce: number
  settingsOpen: boolean
  ambient: string
  /** Vídeo atual — o player é único e persiste entre as telas */
  yt: { id: string; title: string; channel: string; thumb?: string } | null
  /** Últimos dados do relógio (sono, FC...) vindos da VPS */
  bio: Record<string, any> | null
  /** Adaptador OBD2 direto no tablet (app Android) */
  obd: { status: 'off' | 'connecting' | 'live' | 'error'; message: string; label: string; log: string[] }

  setTelemetry: (t: Telemetry) => void
  set: (p: Partial<CockpitState>) => void
  setTab: (t: Tab) => void
  setTheme: (t: Theme) => void
  pushAlert: (a: Alert) => void
  dismissAlert: (id: string) => void
  addChat: (m: Omit<ChatMsg, 'ts'>) => void
  back: () => void
}

export const useCockpit = create<CockpitState>((set, get) => ({
  telemetry: initialTelemetry(),
  obdLink: false,
  vpsLink: false,
  theme: (() => { try { return (localStorage.getItem('ui.theme') as Theme) || 'id7' } catch { return 'id7' as Theme } })(),
  tab: 'dash',
  expanded: false,
  alerts: [],
  ai: 'idle',
  chat: [],
  youtube: { nonce: 0 },
  navTarget: null,
  position: null,
  gforce: { x: 0, y: 0 },
  dyno: { running: false, t0: 0, last0100: null, best0100: null, peakWhp: 0, curWhp: 0 },
  briefing: null,
  sentry: false,
  brainNonce: 0,
  settingsOpen: false,
  yt: null,
  bio: null,
  obd: { status: 'off', message: 'Nenhum adaptador conectado', label: '', log: [] },
  ambient: (() => { try { return localStorage.getItem('ui.ambient') || '0 140 255' } catch { return '0 140 255' } })(),

  setTelemetry: (t) => {
    const moving = t.speed > 5
    // Segurança: em movimento os medidores voltam sempre.
    set(moving && get().expanded ? { telemetry: t, expanded: false } : { telemetry: t })
  },
  set: (p) => set(p),
  setTab: (tab) => set({ tab }),
  setTheme: (theme) => { try { localStorage.setItem('ui.theme', theme) } catch {} ; set({ theme }) },
  pushAlert: (a) => {
    const alert = { ...a, ts: Date.now() }
    set({ alerts: [alert, ...get().alerts.filter((x) => x.id !== a.id)].slice(0, 4) })
    const ttl = a.level === 'crit' ? 20000 : 9000
    setTimeout(() => get().dismissAlert(a.id), ttl)
  },
  dismissAlert: (id) => set({ alerts: get().alerts.filter((a) => a.id !== id) }),
  addChat: (m) => set({ chat: [...get().chat, { ...m, ts: Date.now() }].slice(-30) }),
  back: () => {
    const s = get()
    if (s.settingsOpen) return set({ settingsOpen: false })
    if (s.expanded) return set({ expanded: false })
    set({ tab: 'dash' })
  },
}))

export const isParked = (t: Telemetry) => t.speed < 1 && t.gear === 'P'
