// Botão rotativo Bluetooth (estilo iDrive): setas/roda = navegar foco, Enter = clicar, Esc = voltar, V = voz.
import { useCockpit } from './store'
import { startVoice } from './brain'

function focusables(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('[data-knob]')).filter((el) => el.offsetParent !== null && !el.hasAttribute('disabled'))
}

function move(dir: number) {
  const els = focusables()
  if (!els.length) return
  const cur = els.indexOf(document.activeElement as HTMLElement)
  const next = cur < 0 ? 0 : (cur + dir + els.length) % els.length
  els[next].focus()
  els[next].scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
}

export function installKnob() {
  window.addEventListener('keydown', (e) => {
    const target = e.target as HTMLElement
    if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') {
      if (e.key === 'Escape') target.blur()
      return
    }
    switch (e.key) {
      case 'ArrowRight': case 'ArrowDown': case 'MediaTrackNext': move(1); break
      case 'ArrowLeft': case 'ArrowUp': case 'MediaTrackPrevious': move(-1); break
      case 'Enter': case ' ': case 'MediaPlayPause': (document.activeElement as HTMLElement)?.click(); break
      case 'Escape': case 'Backspace': useCockpit.getState().back(); break
      case 'v': case 'V': startVoice(); break
      default: return
    }
    e.preventDefault()
  })
  let acc = 0
  window.addEventListener('wheel', (e) => {
    acc += e.deltaY
    if (Math.abs(acc) > 60) { move(acc > 0 ? 1 : -1); acc = 0 }
  }, { passive: true })
}
