// BMW 116i F20 (5 portas, Alpine White) — vista superior realista estilo iDrive.
// Proporções do F20: capô longo, cabine recuada, traseira curta (hatch). 4,32 m × 1,77 m ≈ 2,5:1.
// Estados: faróis/lanternas acendem com t.lights; portas abertas "abrem" em vermelho; porta-malas destaca a tampa.
import type { Telemetry } from '../types'

// Frente mais estreita, cintura nas portas e caixas de roda traseiras largas (o "ombro" traseiro do F20)
export const BODY = 'M100,12 C72,12 46,14 34,21 C26,27 23,40 22.5,62 L21.5,140 C21.5,152 23,164 23.5,178 L23,280 C22,296 18,306 17.5,322 L18,382 C18.5,399 25,409 40,413 C60,417 80,417 100,417 C120,417 140,417 160,413 C175,409 181.5,399 182,382 L182.5,322 C182,306 178,296 177,280 L176.5,178 C177,164 178.5,152 178.5,140 L177.5,62 C177,40 174,27 166,21 C154,14 128,12 100,12 Z'

/** Desenha um elemento do lado esquerdo e o espelha para o direito */
function Mirror({ children }: { children: React.ReactNode }) {
  return <>{children}<g transform="translate(200,0) scale(-1,1)">{children}</g></>
}

function Door({ x, y, len, open, side }: { x: number; y: number; len: number; open: boolean; side: 'l' | 'r' }) {
  if (!open) return null
  const angle = side === 'l' ? 38 : -38
  return (
    <g transform={`translate(${x},${y})`} filter="url(#ct-red)">
      <g>
        {/* a porta "abre" girando na dobradiça (SMIL funciona no Safari 15) */}
        <animateTransform attributeName="transform" type="rotate" from="0" to={angle} dur="0.55s" fill="freeze" calcMode="spline" keySplines="0.2 0.8 0.2 1" keyTimes="0;1" />
        <rect x={side === 'l' ? -5 : 0} y={0} width={5} height={len} rx={2} fill="#ff3b3b" opacity={0.9} />
        <rect x={side === 'l' ? -5 : 0} y={0} width={5} height={len} rx={2} fill="none" stroke="#ffb3b3" strokeWidth={0.8} />
      </g>
    </g>
  )
}

/** part: 'all' = desenho completo · 'base' = carroceria sem cabine (camada do capô no 3D) · 'roof' = só o teto (topo do 3D) */
export function CarTopView({ t, className = '', part = 'all', style }: { t: Telemetry; className?: string; part?: 'all' | 'base' | 'roof'; style?: React.CSSProperties }) {
  const B = part !== 'roof'
  const G = part === 'all'
  const R = part !== 'base'
  const d = t.doors
  const on = t.lights
  return (
    <svg viewBox="-20 -6 240 440" className={className} style={style} role="img" aria-label="BMW 116i vista superior">
      <defs>
        <linearGradient id="ct-paint" x1="0" x2="1">
          <stop offset="0" stopColor="#b9c2cd" /><stop offset=".12" stopColor="#e8ecf1" /><stop offset=".5" stopColor="#ffffff" />
          <stop offset=".88" stopColor="#e8ecf1" /><stop offset="1" stopColor="#b9c2cd" />
        </linearGradient>
        <radialGradient id="ct-hood" cx=".5" cy=".55" r=".6"><stop offset="0" stopColor="#fff" stopOpacity=".9" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></radialGradient>
        <linearGradient id="ct-glass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3a4a60" /><stop offset=".45" stopColor="#141b26" /><stop offset=".55" stopColor="#0d121a" /><stop offset="1" stopColor="#24303f" />
        </linearGradient>
        <linearGradient id="ct-refl" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset=".5" stopColor="#cfe6ff" stopOpacity=".22" /><stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="ct-tail" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ff3a3a" /><stop offset="1" stopColor="#7a0710" /></linearGradient>
        <filter id="ct-shadow" x="-30%" y="-10%" width="160%" height="120%"><feGaussianBlur stdDeviation="8" /></filter>
        <filter id="ct-glow" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="3" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        <filter id="ct-red" x="-200%" y="-20%" width="500%" height="140%"><feGaussianBlur stdDeviation="2.2" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
      </defs>

      {G && <>
      {/* sombra no chão */}
      <ellipse cx="100" cy="216" rx="92" ry="212" fill="#000" opacity=".55" filter="url(#ct-shadow)" />

      {/* pneus (aparecem pelas caixas de roda) */}
      <Mirror>
        <rect x="12" y="84" width="11" height="50" rx="4" fill="#0b0d11" />
        <rect x="12" y="304" width="11" height="50" rx="4" fill="#0b0d11" />
        <rect x="13.5" y="92" width="3" height="34" rx="1.5" fill="#3a4250" />
        <rect x="13.5" y="312" width="3" height="34" rx="1.5" fill="#3a4250" />
      </Mirror>
      </>}

      {B && <>
      {/* carroceria */}
      <path d={BODY} fill="url(#ct-paint)" stroke="#8d97a5" strokeWidth=".8" />
      {/* brilho do capô e vincos (power dome) */}
      <path d="M40,40 Q100,22 160,40 L156,148 Q100,138 44,148 Z" fill="url(#ct-hood)" opacity=".7" />
      <path d="M72,148 L84,30 M128,148 L116,30" stroke="#a7b1be" strokeWidth=".9" fill="none" opacity=".7" />
      <path d="M58,146 Q60,90 66,36 M142,146 Q140,90 134,36" stroke="#c4ccd6" strokeWidth=".6" fill="none" opacity=".6" />
      {/* vinco de ombro (linha de cintura) que sobe até a lanterna */}
      <Mirror>
        <path d="M30,150 C28.5,220 28,290 25,340 C24,362 24,376 26,388" stroke="#aab3bf" strokeWidth=".8" fill="none" opacity=".75" />
        <path d="M24,300 C21,318 20,340 20.5,370" stroke="#9ea8b5" strokeWidth="1.4" fill="none" opacity=".35" />
      </Mirror>

      {/* para-choque dianteiro: grade dupla (rins) e entradas de ar */}
      <rect x="81" y="13.5" width="16" height="7" rx="3.2" fill="#0d1016" stroke="#c9d1db" strokeWidth=".9" />
      <rect x="103" y="13.5" width="16" height="7" rx="3.2" fill="#0d1016" stroke="#c9d1db" strokeWidth=".9" />
      <path d="M84,15 v4 M87,15 v4 M90,15 v4 M93,15 v4 M107,15 v4 M110,15 v4 M113,15 v4 M116,15 v4" stroke="#5c6573" strokeWidth=".6" />
      {/* emblema no capô */}
      <g transform="translate(100,31)">
        <circle r="5.2" fill="#111" stroke="#d6dde6" strokeWidth=".7" />
        <path d="M0,-3.6 A3.6,3.6 0 0 1 3.6,0 L0,0 Z M0,3.6 A3.6,3.6 0 0 1 -3.6,0 L0,0 Z" fill="#1c69d4" />
        <path d="M3.6,0 A3.6,3.6 0 0 1 0,3.6 L0,0 Z M-3.6,0 A3.6,3.6 0 0 1 0,-3.6 L0,0 Z" fill="#f2f4f7" />
      </g>

      {/* faróis com angel eyes */}
      <Mirror>
        {/* farol afilado, puxado para trás sobre o para-lama */}
        <path d="M27,30 Q32,21 58,18.5 L66,27 Q47,30.5 32,42 Q27,38 27,30 Z" fill="#121820" stroke="#a9b3c0" strokeWidth=".7" />
        <g filter={on ? 'url(#ct-glow)' : undefined}>
          <ellipse cx="37" cy="31.5" rx="4.6" ry="2.6" transform="rotate(-24 37 31.5)" fill="none" stroke={on ? '#8fd0ff' : '#4b5666'} strokeWidth="1.2" />
          <ellipse cx="48.5" cy="26" rx="4.2" ry="2.4" transform="rotate(-14 48.5 26)" fill="none" stroke={on ? '#8fd0ff' : '#4b5666'} strokeWidth="1.2" />
          <path d="M30,27.5 Q44,20.5 60,20.2" stroke={on ? '#ffffff' : '#5c6675'} strokeWidth="1.1" fill="none" strokeLinecap="round" />
        </g>
      </Mirror>

      {/* retrovisores */}
      <Mirror>
        <path d="M23,168 L9,173 Q5,181 10,185 L24,181 Z" fill="url(#ct-paint)" stroke="#8d97a5" strokeWidth=".7" />
        <path d="M11,176 L20,173" stroke="#ffb020" strokeWidth="1" opacity={on ? 0.9 : 0.35} />
      </Mirror>
      </>}

      {G && <>
      {/* para-brisa */}
      <path d="M38,152 Q100,136 162,152 L154,206 Q100,198 46,206 Z" fill="url(#ct-glass)" stroke="#0a0d12" strokeWidth=".8" />
      <path d="M52,158 Q100,148 148,158 L144,172 Q100,166 56,172 Z" fill="url(#ct-refl)" />
      {/* vidros laterais + coluna B */}
      <Mirror>
        <path d="M32,166 L46,207 L46,328 L40,352 L33,342 L30,250 Z" fill="url(#ct-glass)" stroke="#0a0d12" strokeWidth=".6" />
        <rect x="30" y="259" width="17" height="5" fill="#0a0d12" />
      </Mirror>
      </>}

      {R && <>
      {/* teto */}
      <path d="M46,206 Q100,198 154,206 L154,328 Q100,334 46,328 Z" fill="url(#ct-paint)" stroke="#a4aeba" strokeWidth=".5" />
      <path d="M60,214 Q100,208 140,214 L140,320 Q100,325 60,320 Z" fill="#fff" opacity=".35" />
      {/* antena barbatana */}
      <path d="M100,312 C96,316 95,326 97,330 L103,330 C105,326 104,316 100,312 Z" fill="#11161e" />
      </>}

      {G && <>
      {/* vidro traseiro + aerofólio */}
      <path d="M48,332 Q100,338 152,332 L146,374 Q100,382 54,374 Z" fill="url(#ct-glass)" stroke={d.trunk ? '#ff3b3b' : '#0a0d12'} strokeWidth={d.trunk ? 1.6 : 0.8} />
      <path d="M46,330 Q100,337 154,330" stroke="#11161e" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M60,340 Q100,346 140,340" stroke="#cfe6ff" strokeOpacity=".18" strokeWidth="3" fill="none" />
      </>}

      {B && <>
      {/* lanternas em L */}
      <Mirror>
        <path d="M21,382 Q22,400 40,409 L62,411 L62,403 Q38,400 29,382 Z" fill="url(#ct-tail)" stroke="#3a0006" strokeWidth=".6" filter={on ? 'url(#ct-glow)' : undefined} opacity={on ? 1 : 0.75} />
        {on && <path d="M27,389 Q32,400 44,404 L58,405" stroke="#ff8a8a" strokeWidth="1" fill="none" filter="url(#ct-glow)" />}
      </Mirror>
      {/* para-choque traseiro: escapamento (lado esquerdo do F20) */}
      <rect x="44" y="414" width="12" height="4" rx="2" fill="#20252e" stroke="#9aa4b2" strokeWidth=".5" />

      {/* frisos das portas e maçanetas */}
      <Mirror>
        <path d="M20,176 L27,176 M21,262 L29,262 M21,309 L28,309" stroke="#8d97a5" strokeWidth=".9" />
        <rect x="21.5" y="226" width="2.2" height="9" rx="1" fill="#9aa4b2" />
        <rect x="21.5" y="292" width="2.2" height="8" rx="1" fill="#9aa4b2" />
      </Mirror>
      </>}

      {/* porta-malas aberto: tampa destacada */}
      {G && d.trunk && <path d="M46,330 Q100,337 154,330 L156,388 Q100,398 44,388 Z" fill="#ff3b3b" opacity=".28" stroke="#ff6b6b" strokeWidth="1.2" filter="url(#ct-red)" />}

      {/* portas abertas (dobradiça na frente de cada porta) */}
      {B && <>
      <Door side="l" x={20} y={177} len={84} open={d.fl} />
      <Door side="l" x={20} y={264} len={46} open={d.rl} />
      <Door side="r" x={180} y={177} len={84} open={d.fr} />
      <Door side="r" x={180} y={264} len={46} open={d.rr} />
      </>}
    </svg>
  )
}
