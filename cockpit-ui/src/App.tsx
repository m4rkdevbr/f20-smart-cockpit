import { Suspense, lazy, useEffect, useState } from 'react'
import { CompactGauges, LeftWing, RightWing, ShiftLights } from './components/Wings'
import { Alerts, Dock, SettingsModal, StartOverlay, StatusBar, TopBar } from './components/Chrome'
import { Dashboard } from './components/Dashboard'
import { PersistentPlayer } from './components/PersistentPlayer'
import { NavPanel } from './components/NavPanel'
import { VehiclePanel } from './components/VehiclePanel'
import { MediaPanel } from './components/MediaPanel'
import { AppsPanel } from './components/AppsPanel'
import { BrainPanel } from './components/BrainPanel'
import { HomePanel } from './components/HomePanel'
import { AIPanel } from './components/AIPanel'
import { useCockpit } from './lib/store'
import { startTelemetry } from './lib/telemetry'
import { startBrainSocket } from './lib/brain'
import { installKnob } from './lib/knob'

const PANELS = { dash: Dashboard, vehicle: VehiclePanel, media: MediaPanel, apps: AppsPanel, brain: BrainPanel, home: HomePanel, ai: AIPanel }

// Prévia de desenvolvimento: http://localhost:5173/#car3d mostra só o modelo 3D em tela cheia
const CarPreview = lazy(() => import('./components/BmwF20Model').then((m) => ({ default: m.BmwF20Model })))
function DevCarPreview() {
  const t = useCockpit((s) => s.telemetry)
  useEffect(() => { startTelemetry() }, [])
  return <div className="c3-stage h-full w-full"><Suspense fallback={null}><CarPreview t={t} /></Suspense></div>
}

export default function App() {
  if (import.meta.env.DEV && location.hash === '#car3d') return <DevCarPreview />
  const [started, setStarted] = useState(false)
  const tab = useCockpit((s) => s.tab)
  const theme = useCockpit((s) => s.theme)
  const expanded = useCockpit((s) => s.expanded)
  const ambient = useCockpit((s) => s.ambient)

  useEffect(() => {
    startTelemetry()
    startBrainSocket()
    installKnob()
  }, [])
  useEffect(() => { document.documentElement.style.setProperty('--amb', ambient) }, [ambient])

  const Panel = tab === 'nav' ? null : PANELS[tab]
  return (
    <div id="cockpit-root" className={`theme-${theme} app-bg relative flex h-full w-full flex-col overflow-hidden text-white`}>
      {theme === 'mperf' && !expanded ? <ShiftLights /> : <TopBar />}
      {expanded && <CompactGauges />}
      <div className="relative z-[1] flex min-h-0 flex-1">
        {!expanded && <LeftWing />}
        <main className="flex min-w-0 flex-1 flex-col">
          {/* O mapa fica montado (Leaflet é caro de recriar); os demais painéis entram com animação */}
          <div className={`min-h-0 flex-1 ${tab === 'nav' ? '' : 'hidden'}`}><NavPanel /></div>
          {Panel && <div key={tab} className="enter min-h-0 flex-1"><Panel /></div>}
          <Dock />
        </main>
        {!expanded && <RightWing />}
      </div>
      <StatusBar />
      <PersistentPlayer />
      <Alerts />
      <SettingsModal />
      {!started && <StartOverlay onStart={() => setStarted(true)} />}
    </div>
  )
}
