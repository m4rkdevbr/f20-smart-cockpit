// Palco do veículo: BMW 116i em 3D reagindo ao estado do carro + barra de estados.
//  • Faróis acesos → fachos de luz no chão  • Porta aberta → painel girando na dobradiça
//  • Porta-malas aberto → a tampa levanta   • Arraste para girar; parado, gira sozinho como em showroom.
import { Suspense, lazy, useEffect, useState } from 'react'
import { Car, DoorOpen, Gauge, Lightbulb, PackageOpen, Play } from 'lucide-react'
import type { Telemetry } from '../types'
import { Car3D } from './Car3D'

// three.js só é baixado quando a aba Carro abre (não pesa no resto do painel)
const BmwF20Model = lazy(() => import('./BmwF20Model').then((m) => ({ default: m.BmwF20Model })))
const hasWebGL = (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')) } catch { return false } })()

type Doors = Telemetry['doors']
const CLOSED: Doors = { fl: false, fr: false, rl: false, rr: false, trunk: false }
const DEMO: { lights: boolean; doors: Doors }[] = [
  { lights: true, doors: CLOSED },
  { lights: true, doors: { ...CLOSED, fl: true } },
  { lights: true, doors: { ...CLOSED, fl: true, fr: true, rr: true } },
  { lights: false, doors: { ...CLOSED, trunk: true } },
  { lights: true, doors: CLOSED },
]

export function VehicleStage({ t: real }: { t: Telemetry }) {
  const [demo, setDemo] = useState<number | null>(null)
  const t: Telemetry = demo === null ? real : { ...real, lights: DEMO[demo].lights, doors: DEMO[demo].doors }
  const d = t.doors
  const doorsOpen = [d.fl, d.fr, d.rl, d.rr].filter(Boolean).length

  useEffect(() => {
    if (demo === null) return
    const i = setTimeout(() => setDemo(demo + 1 < DEMO.length ? demo + 1 : null), 3200)
    return () => clearTimeout(i)
  }, [demo])

  const Chip = ({ Icon, label, on, warn }: { Icon: any; label: string; on?: boolean; warn?: boolean }) => (
    <span className={`chip !py-1 ${warn ? '!border-red-500/40 !text-red-300 pulse-red' : on ? '!border-sky-400/40 !text-sky-200' : ''}`}><Icon className="h-3.5 w-3.5" />{label}</span>
  )
  return (
    <section className="glass flex min-h-0 flex-1 flex-col gap-2 p-2">
      <div className="c3-stage relative min-h-0 flex-1">
        {hasWebGL ? (
          <Suspense fallback={<div className="flex h-full items-center justify-center text-xs text-white/40">Carregando 3D…</div>}>
            <BmwF20Model t={t} />
          </Suspense>
        ) : (
          // sem WebGL: versão em camadas CSS
          <Car3D key={`${d.fl}${d.fr}${d.rl}${d.rr}`} t={t} />
        )}
        {hasWebGL && <div className="label pointer-events-none absolute left-3 top-3">BMW 116i · F20 · arraste para girar</div>}
      </div>
      <div className="flex items-center gap-1.5 overflow-hidden whitespace-nowrap px-1">
        <Chip Icon={Lightbulb} label={t.lights ? 'Faróis' : 'Faróis off'} on={t.lights} />
        <Chip Icon={DoorOpen} label={doorsOpen ? `${doorsOpen} porta(s)` : 'Portas'} warn={doorsOpen > 0} />
        <Chip Icon={PackageOpen} label={d.trunk ? 'Porta-malas aberto' : 'Porta-malas'} warn={d.trunk} />
        <Chip Icon={Car} label={t.ignition ? 'Ligado' : 'Desligado'} on={t.ignition} />
        {t.cruise && <Chip Icon={Gauge} label="Cruise" on />}
        <button data-knob onClick={() => setDemo(demo === null ? 0 : null)} title="Demonstração dos estados"
          className={`chip ml-auto shrink-0 !px-2 !py-1 ${demo !== null ? '!border-violet-400/50 !text-violet-300' : ''}`}>
          <Play className="h-3 w-3" />{demo !== null ? 'demo' : ''}
        </button>
      </div>
    </section>
  )
}
