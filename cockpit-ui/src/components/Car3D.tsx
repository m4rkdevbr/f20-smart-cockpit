// BMW 116i F20 em 3D (CSS 3D, sem WebGL — leve para o iPad Air 2 / Galaxy Tab).
// O volume é montado em fatias empilhadas no eixo Z, todas no mesmo viewBox do desenho superior:
//   sombra · fachos dos faróis no chão · laterais da carroceria (mais escuras embaixo) + pneus e aros
//   · tampa (capô, faróis, lanternas, retrovisores) · cabine de vidro afunilando até o teto · teto com antena
// Alturas em "unidades do desenho" (1 unidade ≈ 1 cm: o carro tem 420 unidades = 4,32 m) e convertidas para px
// pelo tamanho real da caixa — assim a proporção do F20 se mantém em qualquer tela.
// Estados: faróis → fachos no chão; portas → painéis verticais girando na dobradiça; porta-malas → tampa levanta.
import { useEffect, useRef, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import type { Telemetry } from '../types'
import { BODY, CarTopView } from './CarTopView'

const VB = '-20 -6 240 440'
const BELT = 88 // chão → linha de cintura (≈ 0,9 m)
const ROOF = 46 // cintura → teto (≈ 0,47 m) — 116i: 1,42 m de altura total
// Contorno da cabine na cintura e no teto: interpolado para dar a inclinação dos vidros (tumblehome)
const CABIN_BASE = [[40, 154], [100, 142], [160, 154], [167, 210], [167, 300], [152, 370], [100, 378], [48, 370], [33, 300], [33, 210]]
const CABIN_ROOF = [[50, 212], [100, 205], [150, 212], [154, 240], [154, 300], [150, 326], [100, 332], [50, 326], [46, 300], [46, 240]]
const lerpPoly = (f: number) => CABIN_BASE.map(([x, y], i) => `${x + (CABIN_ROOF[i][0] - x) * f},${y + (CABIN_ROOF[i][1] - y) * f}`).join(' ')

const N_BODY = 16
const N_GLASS = 10
const SLABS = Array.from({ length: N_BODY }, (_, i) => -BELT + (i * BELT) / N_BODY) // -88 … -5.5
const GLASS = Array.from({ length: N_GLASS }, (_, i) => (ROOF * (i + 1)) / N_GLASS) // 4.6 … 46
const DOORS = [
  { k: 'fl', x: 21, y: 177, len: 84, s: 1 }, { k: 'rl', x: 21, y: 264, len: 46, s: 1 },
  { k: 'fr', x: 179, y: 177, len: 84, s: -1 }, { k: 'rr', x: 179, y: 264, len: 46, s: -1 },
] as const

function Slab({ z, i, u, t }: { z: number; i: number; u: number; t: Telemetry }) {
  const f = i / (N_BODY - 1) // 0 = chão, 1 = cintura
  const light = 30 + f * 56 // laterais: escuras embaixo (sombra), claras perto da cintura
  const tire = z <= -30 && z >= -84
  const tuck = f < 0.12 ? 3 : 0 // saia/para-choque recolhidos perto do chão
  return (
    <svg viewBox={VB} className="c3-layer" style={{ transform: `translateZ(${z * u}px)` }}>
      {tire && <g fill="#08090c">
        <rect x="10" y="80" width="16" height="58" rx="8" /><rect x="10" y="300" width="16" height="58" rx="8" />
        <rect x="174" y="80" width="16" height="58" rx="8" /><rect x="174" y="300" width="16" height="58" rx="8" />
      </g>}
      {tire && Math.abs(z + 57) < 4 && <g fill="#a9b2bf">{/* aros de liga */}
        <rect x="9" y="92" width="3.5" height="34" rx="1.7" /><rect x="9" y="312" width="3.5" height="34" rx="1.7" />
        <rect x="187.5" y="92" width="3.5" height="34" rx="1.7" /><rect x="187.5" y="312" width="3.5" height="34" rx="1.7" />
      </g>}
      <path d={BODY} fill={`hsl(214 8% ${light}%)`} transform={tuck ? `translate(100 214) scale(${1 - tuck / 100}) translate(-100 -214)` : undefined} />
      {DOORS.map((d) => t.doors[d.k] && f > 0.3 && (
        <g key={d.k} transform={`translate(${d.x},${d.y})`}>
          <g>
            <animateTransform attributeName="transform" type="rotate" from="0" to={38 * d.s} dur="0.6s" fill="freeze" calcMode="spline" keySplines="0.2 0.8 0.2 1" keyTimes="0;1" />
            <rect x={d.s > 0 ? -5 : 0} y="0" width="5" height={d.len} rx="2" fill={f > 0.85 ? '#ff6b6b' : `hsl(355 75% ${30 + f * 25}%)`} />
          </g>
        </g>
      ))}
    </svg>
  )
}

export function Car3D({ t, size = '96%' }: { t: Telemetry; size?: string }) {
  const [angle, setAngle] = useState<number | null>(null) // null = giro automático de showroom
  const [u, setU] = useState(0.7) // px por unidade do desenho
  const box = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; a: number } | null>(null)
  const idle = useRef<ReturnType<typeof setTimeout>>()

  useEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => setU(el.offsetHeight / 440)
    measure()
    if (!('ResizeObserver' in window)) return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const onDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
    const a = angle ?? -60
    drag.current = { x: e.clientX, a }
    setAngle(a)
    clearTimeout(idle.current)
  }
  const onMove = (e: React.PointerEvent) => { if (drag.current) setAngle(drag.current.a + (e.clientX - drag.current.x) * 0.7) }
  const onUp = () => { drag.current = null; idle.current = setTimeout(() => setAngle(null), 7000) }
  useEffect(() => () => clearTimeout(idle.current), [])

  const Z = (units: number) => `translateZ(${units * u}px)`
  return (
    <div className="c3-stage relative h-full w-full touch-none select-none" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
      <div className="c3-floor" />
      <div ref={box} className={`c3-car ${angle === null ? 'c3-spin' : ''}`} style={{ height: size, ...(angle === null ? {} : { transform: `translate(-50%, -50%) rotateX(68deg) rotateZ(${angle}deg)` }) }}>
        <div className="c3-shadow" style={{ transform: Z(-BELT - 2) }} />
        {t.lights && <><span className="c3-beam c3-beam-l" style={{ transform: Z(-BELT - 1) }} /><span className="c3-beam c3-beam-r" style={{ transform: Z(-BELT - 1) }} /></>}
        {t.doors.trunk && <span className="c3-trunk-glow" style={{ transform: Z(-BELT) }} />}
        {SLABS.map((z, i) => <Slab key={z} z={z} i={i} u={u} t={t} />)}
        <CarTopView t={t} part="base" className="c3-layer" />
        {GLASS.map((z, i) => (
          <svg key={z} viewBox={VB} className="c3-layer" style={{ transform: Z(z) }}>
            <polygon points={lerpPoly((i + 1) / N_GLASS)} fill={`hsl(214 24% ${9 + i * 1.7}%)`} />
            {i === Math.floor(N_GLASS / 2) && <polygon points={lerpPoly((i + 1) / N_GLASS)} fill="none" stroke="rgba(190,220,255,.18)" strokeWidth="1.2" />}
          </svg>
        ))}
        <CarTopView t={t} part="roof" className="c3-layer" style={{ transform: Z(ROOF + 1) }} />
        {t.doors.trunk && (
          <div className="c3-hatch" style={{ ['--hz' as any]: `${ROOF * u}px` }}>
            <svg viewBox="0 0 108 70" className="h-full w-full">
              <path d="M2,0 Q54,6 106,0 L100,46 Q54,56 8,46 Z" fill="#1a2330" stroke="#ff5a5a" strokeWidth="2" />
              <path d="M0,46 Q54,58 108,46 L108,62 Q54,72 0,62 Z" fill="#e9edf2" stroke="#ff5a5a" strokeWidth="1.5" />
            </svg>
          </div>
        )}
      </div>
      <button data-knob onClick={() => setAngle(null)} className="chip absolute bottom-2 right-2 !py-1"><RotateCcw className="h-3 w-3" />girar</button>
      <div className="label absolute left-3 top-3">BMW 116i · F20 · arraste para girar</div>
    </div>
  )
}
