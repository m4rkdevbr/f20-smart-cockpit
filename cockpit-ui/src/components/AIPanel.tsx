// Orb da IA + conversa + medidor de Força G + Modo Sentinela.
import { Crosshair, Shield } from 'lucide-react'
import { useCockpit } from '../lib/store'
import { startVoice } from '../lib/brain'
import { calibrateG } from '../lib/sensors'

function Orb() {
  const ai = useCockpit((s) => s.ai)
  const colors = { idle: ['#0066FF', '#00D4FF'], listening: ['#ef4444', '#f97316'], thinking: ['#7c3aed', '#c084fc'], speaking: ['#06b6d4', '#22d3ee'] }[ai]
  return (
    <button data-knob onClick={startVoice} className="relative flex h-44 w-44 items-center justify-center">
      <span className={`absolute inset-0 rounded-full opacity-40 blur-2xl ${ai !== 'idle' ? 'animate-ping' : ''}`} style={{ background: colors[0], animationDuration: '2s' }} />
      <span className={`relative h-36 w-36 rounded-full ${ai === 'speaking' || ai === 'listening' ? 'animate-pulse' : ''}`} style={{ background: `radial-gradient(circle at 35% 30%, #fff8, ${colors[1]} 30%, ${colors[0]} 70%, #000 100%)`, boxShadow: `0 0 60px ${colors[0]}` }} />
      <span className="absolute -bottom-6 text-xs uppercase tracking-[0.3em] text-cockpit-mute">{{ idle: 'toque para falar', listening: 'ouvindo', thinking: 'pensando', speaking: 'falando' }[ai]}</span>
    </button>
  )
}

function GMeter() {
  const g = useCockpit((s) => s.gforce)
  const R = 70, scale = R / 1.2
  return (
    <div className="flex flex-col items-center">
      <svg viewBox="-80 -80 160 160" className="h-40 w-40">
        {[0.4, 0.8, 1.2].map((r) => <circle key={r} r={r * scale} fill="none" stroke="#1f2737" />)}
        <line x1={-R} x2={R} stroke="#1f2737" /><line y1={-R} y2={R} stroke="#1f2737" />
        <circle cx={Math.max(-R, Math.min(R, g.y * scale))} cy={Math.max(-R, Math.min(R, -g.x * scale))} r={7} fill="#ef4444" style={{ filter: 'drop-shadow(0 0 6px #ef4444)' }} />
      </svg>
      <div className="font-display text-lg tabular-nums">{Math.hypot(g.x, g.y).toFixed(2)} G</div>
      <button data-knob onClick={calibrateG} className="mt-1 flex items-center gap-1 text-xs text-cockpit-mute"><Crosshair className="h-3 w-3" />calibrar</button>
    </div>
  )
}

export function AIPanel() {
  const chat = useCockpit((s) => s.chat)
  const sentry = useCockpit((s) => s.sentry)
  const set = useCockpit((s) => s.set)
  return (
    <div className="flex h-full gap-4">
      <div className="flex w-[220px] shrink-0 flex-col items-center justify-around">
        <Orb />
        <GMeter />
      </div>
      <div className="flex flex-1 flex-col">
        <div className="flex-1 space-y-2 overflow-y-auto glass p-3">
          {chat.length === 0 && <div className="text-sm text-cockpit-mute">Diga algo como: “como está o motor?”, “me leve para o trabalho”, “modo esportivo”, “anota no Obsidian…”, “abre o portão”.</div>}
          {chat.slice(-10).map((m) => (
            <div key={m.ts} className={`max-w-[85%] rounded-xl px-3 py-2 text-sm ${m.role === 'user' ? 'ml-auto bg-sky-600/30' : 'bg-white/5'}`}>{m.text}</div>
          ))}
        </div>
        <button data-knob onClick={() => set({ sentry: !sentry })} className={`mt-2 flex items-center justify-center gap-2 rounded-xl py-2 text-sm ${sentry ? 'bg-red-600/30 text-red-200' : 'bg-cockpit-panel text-cockpit-mute'}`}>
          <Shield className="h-4 w-4" />Modo Sentinela {sentry ? 'ATIVO (com ignição desligada)' : 'desligado'}
        </button>
      </div>
    </div>
  )
}
