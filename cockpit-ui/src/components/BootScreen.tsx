// Tela de entrada: faróis BMW com sequência de "welcome light".
// A imagem (640×480, 4:3 como o iPad) é desenhada em camadas recortadas para animar cada luz separadamente:
//   1) faróis acendem com flicker (esquerdo → direito), 2) logo surge com anel de luz girando,
//   3) bloom "respira", 4) feixe de luz percorre só as partes acesas (mix-blend color-dodge não clareia o preto),
//   5) ao tocar: flash dos faróis e zoom para dentro do cockpit.
// Coordenadas medidas nos pixels da imagem: logo em (49,8% · 54,5%) Ø 7,7% · faróis em y 46–60%.
import { useEffect, useState } from 'react'
import { config } from '../lib/config'
import { warmupBrain } from '../lib/brain'
import { unlockAudio } from '../lib/voice'
import { startGps, startMotion } from '../lib/sensors'
import { loadBriefing } from '../lib/routines'

const IMG = '/boot-lights.png'
const layer = (mask?: string): React.CSSProperties => ({
  position: 'absolute', inset: 0, backgroundImage: `url(${IMG})`, backgroundSize: '100% 100%',
  ...(mask ? { WebkitMaskImage: mask, maskImage: mask } : {}),
})
// Máscaras com borda suave (o fundo da imagem tem halo azul: recorte reto deixaria "caixas" visíveis).
// Elipses em % do palco 4:3 — para um círculo, raio vertical = horizontal × 4/3.
const LEFT_EYES = 'radial-gradient(ellipse 15% 13% at 12.4% 53.3%, #000 55%, transparent 100%)'
const RIGHT_EYES = 'radial-gradient(ellipse 15% 13% at 87.6% 53.3%, #000 55%, transparent 100%)'
const LOGO = 'radial-gradient(ellipse 5.6% 7.5% at 49.8% 54.5%, #000 60%, transparent 100%)'

function greeting(h: number) { return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite' }

export function StartOverlay({ onStart }: { onStart: () => void }) {
  const [leaving, setLeaving] = useState(false)
  const [now, setNow] = useState(new Date())
  useEffect(() => { const i = setInterval(() => setNow(new Date()), 15000); return () => clearInterval(i) }, [])

  const go = async () => {
    if (leaving) return
    // Tudo que precisa de "gesto do usuário" no iOS acontece aqui, antes de qualquer espera
    unlockAudio()
    warmupBrain()
    await startMotion()
    startGps()
    loadBriefing(true)
    setLeaving(true)
    setTimeout(onStart, 900)
  }

  return (
    <button onClick={go} aria-label="Ligar o cockpit" className={`boot absolute inset-0 z-[2000] overflow-hidden bg-black ${leaving ? 'boot-leaving' : ''}`}>
      {/* Palco 4:3 em modo "cover": as % internas batem com as coordenadas da imagem */}
      <div className="boot-stage">
        <div className="boot-base" style={layer()} />
        <div className="boot-bloom" style={layer()} />
        <div className="boot-eye-l" style={layer(LEFT_EYES)} />
        <div className="boot-eye-r" style={layer(RIGHT_EYES)} />
        <div className="boot-logo" style={layer(LOGO)} />
        <svg className="boot-ring" viewBox="0 0 100 100" style={{ left: '49.8%', top: '54.5%' }}>
          <circle cx="50" cy="50" r="46" fill="none" stroke="rgba(120,190,255,.18)" strokeWidth="2" />
          <circle cx="50" cy="50" r="46" fill="none" stroke="#bfe3ff" strokeWidth="2.6" strokeLinecap="round" strokeDasharray="34 255" />
        </svg>
        <div className="boot-sweep" />
      </div>

      {/* Informações: fora da faixa dos faróis (46–60% da altura) */}
      <div className="boot-text absolute inset-x-0 top-[9%] flex flex-col items-center" style={{ animationDelay: '1.6s' }}>
        <span className="font-display text-[44px] font-semibold leading-none tabular-nums text-white/90">{now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
        <span className="mt-2 text-sm text-white/45">{greeting(now.getHours())}, {config.driverName} · <span className="capitalize">{now.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })}</span></span>
      </div>

      <div className="boot-text absolute inset-x-0 top-[67%] flex flex-col items-center" style={{ animationDelay: '2s' }}>
        <div className="font-display text-[30px] font-semibold tracking-[0.42em] text-white/90">F20 <span className="text-[rgb(120,190,255)]">COCKPIT</span></div>
        <div className="label mt-1.5 !text-[10px] !tracking-[0.35em]">BMW 116i · N13 · Smart Cockpit</div>
      </div>

      <div className="boot-text absolute inset-x-0 top-[80%] flex flex-col items-center" style={{ animationDelay: '2.5s' }}>
        <span className="relative flex items-center justify-center">
          <span className="breath absolute h-14 w-60 rounded-full" style={{ background: 'rgba(60,150,255,.28)', filter: 'blur(18px)' }} />
          <span className="pill relative border border-[rgba(140,200,255,.35)] bg-black/50 px-10 py-3 text-[14px] font-semibold tracking-[0.2em] text-white/90 shadow-[0_0_24px_rgba(60,150,255,.35)]">TOQUE PARA LIGAR</span>
        </span>
        <span className="mt-4 text-[11px] text-white/35">O iOS pede um toque para liberar voz, microfone e sensores.</span>
      </div>
    </button>
  )
}
