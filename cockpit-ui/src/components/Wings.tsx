// Asas laterais do cluster nos 3 temas: id7 (arcos neon), mperf (segmentos angulares ///M), classic (mostradores redondos).
import { useCockpit } from '../lib/store'
import { known, type Telemetry } from '../types'

const W = 250
const H = 560
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v))

function pt(cx: number, cy: number, r: number, deg: number) {
  const a = (deg * Math.PI) / 180
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) }
}
function arc(cx: number, cy: number, r: number, a0: number, a1: number) {
  const p0 = pt(cx, cy, r, a0), p1 = pt(cx, cy, r, a1)
  const large = Math.abs(a1 - a0) > 180 ? 1 : 0
  const sweep = a1 > a0 ? 1 : 0 // SVG tem y para baixo: ângulo crescente = sentido horário
  return `M${p0.x.toFixed(1)} ${p0.y.toFixed(1)} A${r} ${r} 0 ${large} ${sweep} ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`
}

/* ------------------------------ ID7 ------------------------------ */
// Arco à esquerda: centro fora da tela à direita; o valor sobe de baixo (140°) para cima (220°).
const CX = 430, CY = 280, R = 380, A_BOTTOM = 140, A_TOP = 220

function ArcWing({ side, frac, outerFrac, from, to, outerFrom, outerTo, outerWarn, scale, children }: {
  side: 'left' | 'right'; frac: number; outerFrac: number; from: string; to: string; outerFrom: string; outerTo: string; outerWarn?: boolean; scale: string[]; children: React.ReactNode
}) {
  const id = side
  const a1 = A_BOTTOM - (A_BOTTOM - A_TOP) * clamp(frac)
  const o0 = 146, o1 = 214
  const oa = o0 - (o0 - o1) * clamp(outerFrac)
  const ticks = Array.from({ length: 21 }, (_, i) => A_BOTTOM - (i * (A_BOTTOM - A_TOP)) / 20)
  const flip = side === 'right' ? `translate(${W},0) scale(-1,1)` : undefined
  return (
    <div className="relative h-full shrink-0" style={{ width: W }}>
      <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 h-full w-full" preserveAspectRatio="xMidYMid meet">
        <defs>
          <linearGradient id={`g-${id}`} x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor={from} /><stop offset="1" stopColor={to} /></linearGradient>
          <linearGradient id={`o-${id}`} x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor={outerFrom} /><stop offset="1" stopColor={outerTo} /></linearGradient>
          <filter id={`glow-${id}`} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        </defs>
        <g transform={flip}>
          <path d={arc(CX, CY, R, A_BOTTOM, A_TOP)} stroke="#121a2a" strokeWidth={16} fill="none" strokeLinecap="round" />
          {ticks.map((a, i) => {
            const p0 = pt(CX, CY, R - 26, a), p1 = pt(CX, CY, R - (i % 5 === 0 ? 44 : 34), a)
            return <line key={i} x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} stroke={i % 5 === 0 ? '#5a6478' : '#2a3245'} strokeWidth={i % 5 === 0 ? 3 : 2} />
          })}
          <path d={arc(CX, CY, R, A_BOTTOM, a1)} stroke={`url(#g-${id})`} strokeWidth={16} fill="none" strokeLinecap="round" filter={`url(#glow-${id})`} />
          {frac > 0.01 && (() => { const h = pt(CX, CY, R, a1); return <><circle cx={h.x} cy={h.y} r={16} fill={to} opacity={0.35} filter={`url(#glow-${id})`} /><circle cx={h.x} cy={h.y} r={6} fill="#fff" /></> })()}
          <path d={arc(CX, CY, R + 24, o0, o1)} stroke="#121a2a" strokeWidth={6} fill="none" strokeLinecap="round" />
          <path d={arc(CX, CY, R + 24, o0, oa)} stroke={outerWarn ? '#FF1E1E' : `url(#o-${id})`} strokeWidth={6} fill="none" strokeLinecap="round" />
        </g>
        {scale.map((label, i) => {
          const a = A_BOTTOM + (i * (A_TOP - A_BOTTOM)) / (scale.length - 1)
          const p = pt(CX, CY, R + 42, a)
          const x = side === 'right' ? W - p.x : p.x
          return <text key={i} x={x} y={p.y + 4} fill="#5d6880" fontSize="11" textAnchor="middle" fontFamily="Rajdhani" fontWeight="600">{label}</text>
        })}
      </svg>
      <div className={`absolute inset-0 flex flex-col justify-center ${side === 'left' ? 'items-end pr-6' : 'items-start pl-6'}`}>{children}</div>
    </div>
  )
}

function Id7Left({ t }: { t: Telemetry }) {
  return (
    <ArcWing side="left" frac={t.speed / 240} outerFrac={t.fuelPct / 100} from="#0044CC" to="#00D4FF" outerFrom="#0b3a7a" outerTo="#2b8cff" outerWarn={t.fuelPct < 12} scale={['0', '60', '120', '180', '240']}>
      <div className="text-right">
        <div className="label mb-1 !text-sky-300/70">Velocidade</div>
        <div className="text-grad font-display text-[104px] font-semibold leading-[0.85] tabular-nums" style={{ filter: 'drop-shadow(0 0 22px rgba(0,150,255,.45))' }}>{Math.round(t.speed)}</div>
        <div className="font-display text-base tracking-[0.35em] text-sky-300/80">KM/H</div>
        <div className="mt-5 flex flex-col items-end gap-1.5">
          {t.cruise && <span className="chip !border-emerald-400/40 !text-emerald-300">● CRUISE</span>}
          <span className="chip">Tanque {t.fuelPct.toFixed(0)}% · {t.fuelL.toFixed(0)} L</span>
          <span className="chip">{t.instConsumption > 0 ? `${t.instConsumption.toFixed(1)} L/100` : 'Média ' + t.avgConsumption.toFixed(1)}</span>
        </div>
      </div>
    </ArcWing>
  )
}

function Id7Right({ t }: { t: Telemetry }) {
  const hot = t.coolant >= 110
  return (
    <ArcWing side="right" frac={t.rpm / 7000} outerFrac={(t.coolant - 40) / 90} from="#FF8800" to={t.rpm > 5800 ? '#ff0033' : '#FF1E1E'} outerFrom="#5a2a00" outerTo="#ffb347" outerWarn={hot} scale={['0', '2', '4', '6', '7']}>
      <div>
        <div className="label mb-1 !text-orange-300/70">Rotação</div>
        <div className="text-grad-warm font-display text-[104px] font-semibold leading-[0.85] tabular-nums" style={{ filter: 'drop-shadow(0 0 22px rgba(255,90,30,.45))' }}>{(t.rpm / 1000).toFixed(1)}</div>
        <div className="font-display text-base tracking-[0.25em] text-orange-300/80">×1000 RPM</div>
        <div className="mt-5 flex flex-col items-start gap-1.5">
          <span className="chip">Turbo {t.boostBar > 0 ? '+' : ''}{t.boostBar.toFixed(2)} bar</span>
          <span className={`chip ${hot ? '!border-red-500/50 !text-red-300' : ''}`}>Motor {t.coolant.toFixed(0)}°{known(t, 'oilTemp') ? ` · Óleo ${t.oilTemp.toFixed(0)}°` : ''}</span>
        </div>
      </div>
    </ArcWing>
  )
}

/* ---------------------------- M PERFORMANCE ---------------------------- */
function SegBar({ frac, side, redFrom = 0.8 }: { frac: number; side: 'left' | 'right'; redFrom?: number }) {
  const N = 26
  const lit = Math.round(clamp(frac) * N)
  return (
    <svg viewBox="0 0 120 560" className="absolute inset-y-0 h-full" style={{ [side === 'left' ? 'left' : 'right']: 8, width: 120 } as React.CSSProperties}>
      {Array.from({ length: N }, (_, i) => {
        const y = 520 - i * 19
        const bulge = Math.sin((i / (N - 1)) * Math.PI) * 40
        const x = side === 'left' ? 10 + (40 - bulge) : 70 - (40 - bulge)
        const on = i < lit
        const red = i / N >= redFrom
        const color = on ? (red ? '#ff2a2a' : '#e8eef8') : '#1b2130'
        return <polygon key={i} points={`${x},${y} ${x + 40},${y - 6} ${x + 40},${y + 7} ${x},${y + 13}`} fill={color} opacity={on ? 1 : 0.9} />
      })}
    </svg>
  )
}

function MLeft({ t }: { t: Telemetry }) {
  return (
    <div className="relative h-full shrink-0" style={{ width: W }}>
      <SegBar frac={t.speed / 240} side="left" redFrom={2} />
      <div className="absolute inset-0 flex flex-col items-end justify-center pr-5">
        <div className="clip-hex bg-gradient-to-b from-[#1a1f2c] to-[#0a0c12] px-6 py-4 text-right ring-1 ring-white/10">
          <div className="font-display text-[86px] font-bold italic leading-none tabular-nums">{Math.round(t.speed)}</div>
          <div className="font-display text-sm tracking-[0.35em] text-white/60">KM/H</div>
        </div>
        <div className="mt-4 font-display text-xl italic tracking-widest"><span className="text-[#0066b1]">/</span><span className="text-[#6ab4ff]">/</span><span className="text-[#e4002b]">/</span> M</div>
        <div className="mt-2 text-sm text-white/50">Boost {t.boostBar.toFixed(2)} bar</div>
      </div>
    </div>
  )
}

function MRight({ t }: { t: Telemetry }) {
  return (
    <div className="relative h-full shrink-0" style={{ width: W }}>
      <SegBar frac={t.rpm / 7000} side="right" redFrom={6000 / 7000} />
      <div className="absolute inset-0 flex flex-col items-start justify-center pl-5">
        <div className="clip-hex bg-gradient-to-b from-[#1a1f2c] to-[#0a0c12] px-6 py-4 ring-1 ring-white/10">
          <div className="font-display text-[86px] font-bold italic leading-none tabular-nums">{Math.round(t.rpm)}</div>
          <div className="font-display text-sm tracking-[0.35em] text-white/60">RPM</div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-x-4 text-sm text-white/60">
          <span>Água</span><span className="font-display text-white">{t.coolant.toFixed(0)}°C</span>
          <span>Óleo</span><span className="font-display text-white">{known(t, 'oilTemp') ? `${t.oilTemp.toFixed(0)}°C` : '—'}</span>
          <span>Marcha</span><span className="font-display text-white">{t.gear === 'D' ? 'D' + t.gearNum : t.gear}</span>
        </div>
      </div>
    </div>
  )
}

export function ShiftLights() {
  const rpm = useCockpit((s) => s.telemetry.rpm)
  const n = 12
  const lit = Math.round(clamp((rpm - 4200) / 2000) * n)
  const flash = rpm > 6300
  return (
    <div className={`flex justify-center gap-1.5 py-1.5 ${flash ? 'animate-pulse' : ''}`}>
      {Array.from({ length: n }, (_, i) => {
        const c = i < 4 ? '#22c55e' : i < 8 ? '#facc15' : '#ef4444'
        return <div key={i} className="h-2 w-8 rounded-sm" style={{ background: i < lit ? c : '#151a24', boxShadow: i < lit ? `0 0 10px ${c}` : 'none' }} />
      })}
    </div>
  )
}

/* ------------------------------ CLASSIC ------------------------------ */
function Dial({ value, max, label, unit, majors, redFrom, display }: { value: number; max: number; label: string; unit: string; majors: number[]; redFrom?: number; display: string }) {
  const a0 = 135, sweep = 270
  const ang = a0 + sweep * clamp(value / max)
  const c = 110, r = 96
  const needle = pt(c, c, r - 16, ang)
  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 220 220" className="h-[210px] w-[210px]">
        <circle cx={c} cy={c} r={r + 8} fill="#07090e" stroke="#2a3245" strokeWidth={2} />
        {redFrom !== undefined && <path d={arc(c, c, r - 4, a0 + sweep * (redFrom / max), a0 + sweep)} stroke="#c81e1e" strokeWidth={8} fill="none" style={{ transform: 'none' }} />}
        {majors.map((m) => {
          const a = a0 + sweep * (m / max)
          const p0 = pt(c, c, r, a), p1 = pt(c, c, r - 12, a), pl = pt(c, c, r - 28, a)
          return (
            <g key={m}>
              <line x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} stroke="#cfd6e4" strokeWidth={2.5} />
              <text x={pl.x} y={pl.y + 5} fill="#cfd6e4" fontSize="14" textAnchor="middle" fontFamily="Rajdhani">{m >= 1000 ? m / 1000 : m}</text>
            </g>
          )
        })}
        <line x1={c} y1={c} x2={needle.x} y2={needle.y} stroke="#ff7a1a" strokeWidth={4} strokeLinecap="round" style={{ filter: 'drop-shadow(0 0 4px #ff7a1a)' }} />
        <circle cx={c} cy={c} r={9} fill="#1b2130" stroke="#ff7a1a" strokeWidth={2} />
        <text x={c} y={c + 52} fill="#fff" fontSize="26" textAnchor="middle" fontFamily="Rajdhani" fontWeight="600">{display}</text>
        <text x={c} y={c + 70} fill="#6b7488" fontSize="11" textAnchor="middle" letterSpacing="2">{unit}</text>
      </svg>
      <div className="text-xs tracking-widest text-cockpit-mute">{label}</div>
    </div>
  )
}

function CLeft({ t }: { t: Telemetry }) {
  return (
    <div className="flex h-full shrink-0 flex-col items-center justify-center gap-3" style={{ width: W }}>
      <Dial value={t.speed} max={260} label="VELOCIDADE" unit="KM/H" majors={[0, 40, 80, 120, 160, 200, 240]} display={Math.round(t.speed).toString()} />
      <div className="w-44 text-xs text-cockpit-mute">Combustível
        <div className="mt-1 h-2 rounded bg-cockpit-line"><div className="h-2 rounded bg-sky-400" style={{ width: `${clamp(t.fuelPct / 100) * 100}%` }} /></div>
      </div>
    </div>
  )
}
function CRight({ t }: { t: Telemetry }) {
  return (
    <div className="flex h-full shrink-0 flex-col items-center justify-center gap-3" style={{ width: W }}>
      <Dial value={t.rpm} max={7000} label="ROTAÇÃO" unit="1/MIN ×1000" majors={[0, 1000, 2000, 3000, 4000, 5000, 6000, 7000]} redFrom={6000} display={(t.rpm / 1000).toFixed(1)} />
      <div className="w-44 text-xs text-cockpit-mute">Temp. motor {t.coolant.toFixed(0)}°C
        <div className="mt-1 h-2 rounded bg-cockpit-line"><div className={`h-2 rounded ${t.coolant >= 110 ? 'bg-red-500' : 'bg-orange-400'}`} style={{ width: `${clamp((t.coolant - 40) / 90) * 100}%` }} /></div>
      </div>
    </div>
  )
}

export function LeftWing() {
  const t = useCockpit((s) => s.telemetry)
  const theme = useCockpit((s) => s.theme)
  return theme === 'mperf' ? <MLeft t={t} /> : theme === 'classic' ? <CLeft t={t} /> : <Id7Left t={t} />
}
export function RightWing() {
  const t = useCockpit((s) => s.telemetry)
  const theme = useCockpit((s) => s.theme)
  return theme === 'mperf' ? <MRight t={t} /> : theme === 'classic' ? <CRight t={t} /> : <Id7Right t={t} />
}

/** Barra compacta mostrada no topo quando o canvas central está expandido (carro parado). */
export function CompactGauges() {
  const t = useCockpit((s) => s.telemetry)
  return (
    <div className="glass mx-3 mt-1 flex items-center justify-center gap-10 !rounded-2xl py-1.5 font-display text-lg">
      <span className="text-sky-300">{Math.round(t.speed)} <small className="text-xs text-cockpit-mute">KM/H</small></span>
      <span className="text-orange-300">{Math.round(t.rpm)} <small className="text-xs text-cockpit-mute">RPM</small></span>
      <span>{t.coolant.toFixed(0)}° <small className="text-xs text-cockpit-mute">MOTOR</small></span>
      <span>{t.fuelPct.toFixed(0)}% <small className="text-xs text-cockpit-mute">TANQUE</small></span>
    </div>
  )
}
