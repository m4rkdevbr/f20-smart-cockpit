import React from 'react'
import ReactDOM from 'react-dom/client'
import '@fontsource/rajdhani/500.css'
import '@fontsource/rajdhani/600.css'
import '@fontsource/rajdhani/700.css'
import './index.css'
import App from './App'
import { useCockpit } from './lib/store'

if (import.meta.env.DEV) (window as any).__cockpit = useCockpit // depuração no navegador (não vai para o build)

// Ajuste de tela: o layout foi desenhado para 1024×768 (iPad). Em telas mais baixas/largas
// (Galaxy Tab A9 ≈ 893×536 em paisagem) tudo é reduzido proporcionalmente para caber, sem cortar.
function fitScreen() {
  const s = Math.min(window.innerWidth / 1024, window.innerHeight / 660, 1)
  document.documentElement.style.setProperty('zoom', s < 0.98 ? String(s) : '')
}
fitScreen()
window.addEventListener('resize', fitScreen)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
