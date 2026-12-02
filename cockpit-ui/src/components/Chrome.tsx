// Moldura do cockpit: barra superior, rodapé, dock flutuante, alertas, tela de boot e configurações.
import { useEffect, useState } from 'react'
import { AlertTriangle, BatteryCharging, Brain, Car, Cloud, CloudOff, Fuel, Home, LayoutDashboard, LayoutGrid, LocateFixed, Maximize2, Mic, Minimize2, Navigation, PlaySquare, Settings, Sparkles, Thermometer, Wifi, WifiOff, X } from 'lucide-react'
import { isParked, useCockpit } from '../lib/store'
import { config } from '../lib/config'
import { startVoice, warmupBrain } from '../lib/brain'
import type { DriveMode, Tab } from '../types'
import { currentVoiceName, speak, unlockAudio } from '../lib/voice'
import { startMotion, startGps } from '../lib/sensors'
import { loadBriefing } from '../lib/routines'
import { ObdSetup } from './ObdSetup'

function useNow(ms = 1000) {
  const [now, setNow] = useState(new Date())
  useEffect(() => { const i = setInterval(() => setNow(new Date()), ms); return () => clearInterval(i) }, [ms])
  return now
}

function greeting(h: number) { return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite' }

/* ───────────── Barra superior ───────────── */
export function TopBar() {
  const now = useNow(30000)
  const obd = useCockpit((s) => s.obdLink)
  const vps = useCockpit((s) => s.vpsLink)
  const gps = useCockpit((s) => !!s.position)
  const set = useCockpit((s) => s.set)
  const yt = useCockpit((s) => s.yt)
  const tab = useCockpit((s) => s.tab)
  const setTab = useCockpit((s) => s.setTab)
  const Dot = ({ on, label, Icon, OffIcon }: { on: boolean; label: string; Icon: any; OffIcon?: any }) => {
    const I = on ? Icon : OffIcon || Icon
    return <span className={`chip ${on ? '!text-emerald-300 !border-emerald-400/20' : ''}`}><I className="h-3.5 w-3.5" />{label}</span>
  }
  return (
    <header className="relative z-10 flex h-11 shrink-0 items-center justify-between px-5">
      <div className="flex items-baseline gap-3">
        <span className="text-[15px] font-semibold">{greeting(now.getHours())}, {config.driverName}</span>
        <span className="text-xs capitalize text-white/45">{now.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'short' })}</span>
      </div>
      <div className="flex items-center gap-2">
        {yt && tab !== 'dash' && tab !== 'media' && (
          <button data-knob onClick={() => setTab('dash')} className="chip max-w-[200px] !border-red-500/30 hover:!text-white">
            <span className="text-red-400">▶</span><span className="truncate">{yt.title}</span>
          </button>
        )}
        <Dot on={obd} label={obd ? 'OBD' : 'Simulador'} Icon={Wifi} OffIcon={WifiOff} />
        <Dot on={vps} label="Cérebro" Icon={Cloud} OffIcon={CloudOff} />
        <Dot on={gps} label="GPS" Icon={LocateFixed} />
        <button data-knob onClick={() => set({ settingsOpen: true })} className="ml-1 flex h-8 w-8 items-center justify-center rounded-full bg-white/5 text-white/60 hover:text-white"><Settings className="h-4 w-4" /></button>
      </div>
    </header>
  )
}

/* ───────────── Rodapé ───────────── */
const MODES: DriveMode[] = ['ECO PRO', 'COMFORT', 'SPORT']
const MODE_STYLE: Record<DriveMode, string> = {
  'ECO PRO': 'text-emerald-300 bg-emerald-500/15 shadow-[0_0_18px_rgba(16,185,129,.25)]',
  COMFORT: 'text-sky-300 bg-sky-500/15 shadow-[0_0_18px_rgba(14,165,233,.25)]',
  SPORT: 'text-red-300 bg-red-500/20 shadow-[0_0_18px_rgba(239,68,68,.35)]',
}

export function StatusBar() {
  const t = useCockpit((s) => s.telemetry)
  const expanded = useCockpit((s) => s.expanded)
  const set = useCockpit((s) => s.set)
  const setTheme = useCockpit((s) => s.setTheme)
  const theme = useCockpit((s) => s.theme)
  const [mode, setMode] = useState<DriveMode>(theme === 'mperf' ? 'SPORT' : 'COMFORT')
  const now = useNow()
  const parked = isParked(t)
  const warn = t.dtcs.length > 0 || t.coolant >= 110 || t.battery < 12 || Object.values(t.doors).some(Boolean)

  const cycleMode = () => {
    const m = MODES[(MODES.indexOf(mode) + 1) % MODES.length]
    setMode(m)
    setTheme(m === 'SPORT' ? 'mperf' : 'id7')
  }

  return (
    <footer className="relative z-10 shrink-0 px-3 pb-2">
      <div className="ambient-line mx-24 mb-1.5 rounded-full" />
      <div className="glass flex h-[52px] items-center justify-between !rounded-2xl px-4">
        <div className="flex items-center gap-4 text-white/55">
          <span className="flex items-center gap-1.5"><Fuel className="h-4 w-4" /><span className="font-display text-xl text-white tabular-nums">{t.rangeKm.toFixed(0)}</span><small>km</small></span>
          <span className="flex items-center gap-1.5"><Thermometer className="h-4 w-4" /><span className="font-display text-xl text-white tabular-nums">{t.outsideTemp.toFixed(0)}°</span></span>
          <span className="flex items-center gap-1.5"><BatteryCharging className="h-4 w-4" /><span className={`font-display text-xl tabular-nums ${t.battery < 12.2 ? 'text-red-400' : 'text-white'}`}>{t.battery.toFixed(1)}</span><small>V</small></span>
        </div>

        <div className="flex items-center gap-4">
          <button data-knob onClick={cycleMode} className={`pill px-3.5 py-1 font-display text-[15px] font-semibold tracking-[0.18em] transition-all ${MODE_STYLE[mode]}`}>{mode}</button>
          <span className="font-display text-[32px] font-semibold leading-none tabular-nums text-grad">{now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
          <div className="pill flex bg-black/40 p-0.5 ring-1 ring-white/10">
            {(['P', 'R', 'N', 'D'] as const).map((g) => {
              const on = t.gear === g
              return (
                <span key={g} className={`pill flex h-8 min-w-[32px] items-center justify-center px-1.5 font-display text-lg font-semibold transition-all ${on ? 'bg-white text-black shadow-[0_0_14px_rgba(255,255,255,.55)]' : 'text-white/30'}`}>
                  {g === 'D' && on && t.gearNum ? `D${t.gearNum}` : g}
                </span>
              )
            })}
          </div>
        </div>

        <div className="flex items-center gap-3 text-white/55">
          {warn && <span className="chip !border-amber-400/30 !text-amber-300"><AlertTriangle className="h-3.5 w-3.5" />Check</span>}
          {parked && (
            <button data-knob onClick={() => set({ expanded: !expanded })} className="chip hover:!text-white">
              {expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}{expanded ? 'Painel' : 'Tela cheia'}
            </button>
          )}
        </div>
      </div>
    </footer>
  )
}

/* ───────────── Dock flutuante ───────────── */
const TABS: { id: Tab; label: string; Icon: any }[] = [
  { id: 'dash', label: 'Início', Icon: LayoutDashboard },
  { id: 'nav', label: 'Mapa', Icon: Navigation },
  { id: 'vehicle', label: 'Carro', Icon: Car },
  { id: 'media', label: 'Mídia', Icon: PlaySquare },
  { id: 'apps', label: 'Apps', Icon: LayoutGrid },
  { id: 'brain', label: 'Cérebro', Icon: Brain },
  { id: 'home', label: 'Casa', Icon: Home },
  { id: 'ai', label: 'IA', Icon: Sparkles },
]

export function Dock() {
  const tab = useCockpit((s) => s.tab)
  const setTab = useCockpit((s) => s.setTab)
  const ai = useCockpit((s) => s.ai)
  const micStyle = ai === 'listening' ? 'from-red-500 to-orange-500 shadow-[0_0_30px_rgba(239,68,68,.7)]'
    : ai === 'thinking' ? 'from-violet-600 to-fuchsia-500 shadow-[0_0_30px_rgba(139,92,246,.7)]'
    : ai === 'speaking' ? 'from-cyan-500 to-sky-500 shadow-[0_0_30px_rgba(34,211,238,.7)]'
    : 'from-[#0a6cff] to-[#22d3ee] shadow-[0_0_24px_rgba(10,132,255,.55)]'
  return (
    <nav className="flex shrink-0 items-center justify-center gap-2 pb-2 pt-2.5">
      <div className="glass-strong pill flex items-center gap-0.5 p-1">
        {TABS.map(({ id, label, Icon }) => {
          const on = tab === id
          return (
            <button key={id} data-knob onClick={() => setTab(id)} aria-label={label}
              className={`pill relative flex h-11 items-center gap-1.5 transition-all duration-300 ${on ? 'bg-white/[.09] px-3.5 text-white' : 'w-11 justify-center text-white/45 hover:text-white'}`}>
              <Icon className="h-[19px] w-[19px]" style={on ? { filter: 'drop-shadow(0 0 6px rgb(var(--amb)))', color: 'rgb(var(--amb))' } : undefined} />
              {on && <span className="text-[12px] font-semibold">{label}</span>}
            </button>
          )
        })}
      </div>
      <button data-knob onClick={startVoice} aria-label="Falar com a IA" className="relative flex h-[52px] w-[52px] items-center justify-center">
        {ai !== 'idle' && <span className="breath absolute inset-0 rounded-full bg-white/10" />}
        <span className={`relative flex h-[52px] w-[52px] items-center justify-center rounded-full bg-gradient-to-br ${micStyle} transition-all`}>
          <Mic className="h-6 w-6 text-white" />
        </span>
      </button>
    </nav>
  )
}

/* ───────────── Alertas ───────────── */
export function Alerts() {
  const alerts = useCockpit((s) => s.alerts)
  const dismiss = useCockpit((s) => s.dismissAlert)
  const tone = { crit: ['#ff3b3b', 'text-red-300'], warn: ['#ffb020', 'text-amber-300'], info: ['rgb(var(--amb))', 'text-sky-300'] }
  return (
    <div className="pointer-events-none absolute left-1/2 top-14 z-[1500] flex w-[480px] -translate-x-1/2 flex-col gap-2">
      {alerts.map((a) => (
        <div key={a.id} className="enter glass-strong pointer-events-auto flex items-start gap-3 overflow-hidden rounded-2xl py-3 pl-0 pr-4">
          <span className="w-1 self-stretch rounded-r-full" style={{ background: tone[a.level][0], boxShadow: `0 0 12px ${tone[a.level][0]}` }} />
          <AlertTriangle className={`mt-0.5 h-5 w-5 shrink-0 ${tone[a.level][1]}`} />
          <div className="flex-1"><div className="text-[15px] font-semibold">{a.title}</div><div className="text-[13px] leading-snug text-white/75">{a.message}</div></div>
          <button onClick={() => dismiss(a.id)} className="text-white/40 hover:text-white"><X className="h-4 w-4" /></button>
        </div>
      ))}
    </div>
  )
}

/* ───────────── Tela de boot (faróis BMW animados) ───────────── */
export { StartOverlay } from './BootScreen'

/* ───────────── Configurações ───────────── */
const AMBIENT = [
  { name: 'Azul BMW', rgb: '0 140 255' }, { name: 'Ciano', rgb: '0 212 255' }, { name: 'Violeta', rgb: '140 92 255' },
  { name: 'Laranja', rgb: '255 122 30' }, { name: 'Verde', rgb: '30 220 140' }, { name: 'Vermelho M', rgb: '255 40 60' },
]

export function SettingsModal() {
  const open = useCockpit((s) => s.settingsOpen)
  const ambient = useCockpit((s) => s.ambient)
  const set = useCockpit((s) => s.set)
  const [v, setV] = useState(config.all())
  useEffect(() => { if (open) setV(config.all()) }, [open])
  if (!open) return null
  const field = (k: keyof typeof v, label: string, ph = '') => (
    <label className="block text-sm"><span className="label">{label}</span>
      <input data-knob value={v[k]} placeholder={ph} onChange={(e) => setV({ ...v, [k]: e.target.value })}
        className="mt-1 w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-white outline-none focus:border-[rgb(var(--amb))]" />
    </label>
  )
  const pickAmbient = (rgb: string) => { try { localStorage.setItem('ui.ambient', rgb) } catch {} ; set({ ambient: rgb }) }
  return (
    <div className="absolute inset-0 z-[2000] flex items-center justify-center bg-black/60">
      <div className="enter glass-strong max-h-[94%] w-[640px] overflow-y-auto rounded-3xl p-6">
        <div className="mb-5 flex items-center justify-between"><h2 className="font-display text-2xl font-semibold">Configurações</h2><button data-knob onClick={() => set({ settingsOpen: false })} className="text-white/50 hover:text-white"><X /></button></div>
        <ObdSetup />
        <div className="mb-5 flex items-center justify-between rounded-2xl bg-white/[.04] px-4 py-3">
          <div><span className="label">Voz da assistente</span><div className="text-sm">{currentVoiceName()}</div></div>
          <button data-knob onClick={() => speak(`Olá, ${config.driverName}. Sou a sua copiloto da BMW. Motor aquecido e tudo pronto para sair.`)} className="chip !py-1.5 hover:!text-white">Testar voz</button>
        </div>
        <div className="mb-5">
          <span className="label">Luz ambiente</span>
          <div className="mt-2 flex gap-3">
            {AMBIENT.map((a) => (
              <button key={a.rgb} data-knob onClick={() => pickAmbient(a.rgb)} title={a.name}
                className={`h-9 w-9 rounded-full transition-transform ${ambient === a.rgb ? 'scale-110 ring-2 ring-white' : 'ring-1 ring-white/20'}`}
                style={{ background: `rgb(${a.rgb})`, boxShadow: `0 0 16px rgb(${a.rgb})` }} />
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {field('vpsUrl', 'Cérebro (VPS)', 'https://brain.seudominio.com')}
          {field('vpsToken', 'Token')}
          {field('telemetryUrl', 'Telemetria OBD', 'wss://192.168.43.10:8765')}
          {field('driverName', 'Motorista')}
          {field('homeLat', 'Casa — latitude', '-15.80')}
          {field('homeLng', 'Casa — longitude', '-47.90')}
          {field('cameraUrl', 'Câmera (MJPEG/HLS)', 'https://...')}
          {field('workAddr', 'Endereço do trabalho', 'Rua, número, cidade')}
          {field('gymAddr', 'Endereço da academia', 'Rua, número, cidade')}
        </div>
        <div className="mt-6 flex justify-end gap-3">
          <button data-knob onClick={() => set({ settingsOpen: false })} className="pill px-5 py-2 text-white/60">Fechar</button>
          <button data-knob onClick={() => { config.save(v); location.reload() }} className="pill bg-[rgb(var(--amb))] px-6 py-2 font-semibold text-white shadow-[0_0_20px_rgb(var(--amb)_/_.5)]">Salvar e recarregar</button>
        </div>
      </div>
    </div>
  )
}
