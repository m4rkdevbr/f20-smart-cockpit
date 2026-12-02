// Player do YouTube ÚNICO e persistente: nunca é desmontado, só se reposiciona sobre o quadro ([data-yt-slot])
// da tela visível (Início ou Mídia). Em outras telas fica fora da área visível e o áudio continua.
// Em movimento (>5 km/h) a imagem é coberta e só o áudio segue (CTB art. 252).
import { useEffect, useRef, useState } from 'react'
import { Volume2, X } from 'lucide-react'
import { useCockpit } from '../lib/store'
import { PLAYER_ORIGIN } from '../lib/youtube'

type Rect = { top: number; left: number; width: number; height: number }

export function PersistentPlayer() {
  const yt = useCockpit((s) => s.yt)
  const tab = useCockpit((s) => s.tab)
  const expanded = useCockpit((s) => s.expanded)
  // trava de segurança só com telemetria real: no simulador (sem carro) o vídeo fica liberado para testes
  const moving = useCockpit((s) => s.telemetry.speed > 5 && s.telemetry.source !== 'browser-sim')
  const set = useCockpit((s) => s.set)
  const [rect, setRect] = useState<Rect | null>(null)
  const obs = useRef<ResizeObserver | null>(null)

  useEffect(() => {
    if (!yt) return
    const measure = () => {
      const root = document.getElementById('cockpit-root')
      const slot = Array.from(document.querySelectorAll<HTMLElement>('[data-yt-slot]')).find((el) => el.offsetParent !== null)
      if (!root || !slot) { setRect(null); return }
      const r = slot.getBoundingClientRect(), rr = root.getBoundingClientRect()
      setRect({ top: r.top - rr.top, left: r.left - rr.left, width: r.width, height: r.height })
      obs.current?.disconnect()
      if ('ResizeObserver' in window) { obs.current = new ResizeObserver(measure); obs.current.observe(slot) }
    }
    // os painéis entram com animação (translate): mede de novo depois que ela termina
    const timers = [0, 120, 450].map((ms) => setTimeout(measure, ms))
    window.addEventListener('resize', measure)
    return () => { timers.forEach(clearTimeout); window.removeEventListener('resize', measure); obs.current?.disconnect() }
  }, [yt?.id, tab, expanded])

  if (!yt) return null
  const style: React.CSSProperties = rect
    ? { top: rect.top, left: rect.left, width: rect.width, height: rect.height }
    : { top: 0, left: -10000, width: 320, height: 180 } // fora da tela: segue tocando o áudio

  return (
    <div className="absolute z-[20] overflow-hidden rounded-2xl bg-black shadow-[0_12px_40px_rgba(0,0,0,.6)] ring-1 ring-white/10" style={style}>
      {/* origin + referrerPolicy: sem eles o YouTube recusa tocar dentro do app (erro 153) */}
      <iframe key={yt.id} className="h-full w-full" title={yt.title} referrerPolicy="strict-origin-when-cross-origin"
        src={`https://www.youtube.com/embed/${yt.id}?autoplay=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1&origin=${encodeURIComponent(PLAYER_ORIGIN)}&widget_referrer=${encodeURIComponent(PLAYER_ORIGIN)}`}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
      {moving && rect && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#05070c]/95">
          <Volume2 className="h-9 w-9 text-sky-400" />
          <div className="mt-2 font-display text-lg">Modo áudio</div>
          <div className="max-w-[85%] truncate text-xs text-white/50">{yt.title}</div>
        </div>
      )}
      {rect && (
        <button data-knob onClick={() => set({ yt: null })} aria-label="Fechar vídeo"
          className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-white/80 ring-1 ring-white/15 hover:text-white">
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  )
}
