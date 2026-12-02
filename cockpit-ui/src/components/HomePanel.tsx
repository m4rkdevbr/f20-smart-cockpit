// Smart Home: dispositivos vêm da VPS (que repassa para Home Assistant/n8n). Câmera via MJPEG/HLS.
import { useEffect, useState } from 'react'
import { Camera, DoorOpen, Lightbulb, Lock, Power } from 'lucide-react'
import { api } from '../lib/api'
import { config } from '../lib/config'
import { distanceToHome } from '../lib/sensors'
import { useCockpit } from '../lib/store'

interface Device { id: string; name: string; type: 'gate' | 'lock' | 'light' | 'switch'; actions: string[] }
const ICONS = { gate: DoorOpen, lock: Lock, light: Lightbulb, switch: Power }
const LABEL: Record<string, string> = { open: 'Abrir', close: 'Fechar', unlock: 'Destrancar', lock: 'Trancar', on: 'Ligar', off: 'Desligar', toggle: 'Alternar' }

export function HomePanel() {
  const [devices, setDevices] = useState<Device[]>([])
  const [err, setErr] = useState('')
  const pushAlert = useCockpit((s) => s.pushAlert)
  useCockpit((s) => s.position) // re-render para a distância
  const dist = distanceToHome()

  useEffect(() => { api<{ devices: Device[] }>('/api/home/devices').then((r) => setDevices(r.devices)).catch(() => setErr('VPS offline ou casa não configurada.')) }, [])

  const act = async (d: Device, action: string) => {
    try { await api('/api/home/action', { body: { device: d.id, action } }); pushAlert({ id: 'home', level: 'info', title: d.name, message: `${LABEL[action] || action}: enviado.` }) }
    catch { pushAlert({ id: 'home', level: 'warn', title: d.name, message: 'Falhou.' }) }
  }

  return (
    <div className="flex h-full gap-3">
      <div className="flex w-1/2 flex-col gap-2 overflow-y-auto">
        <div className="text-xs uppercase tracking-widest text-amber-300">Casa {dist != null && <span className="text-cockpit-mute">· {dist < 1000 ? Math.round(dist) + ' m' : (dist / 1000).toFixed(1) + ' km'}</span>}</div>
        {err && <div className="text-sm text-cockpit-mute">{err}</div>}
        {devices.map((d) => {
          const Icon = ICONS[d.type] || Power
          return (
            <div key={d.id} className="flex items-center justify-between glass px-3 py-2.5">
              <span className="flex items-center gap-2"><Icon className="h-6 w-6 text-amber-300" />{d.name}</span>
              <span className="flex gap-2">{d.actions.map((a) => <button key={a} data-knob onClick={() => act(d, a)} className="rounded-lg bg-amber-500/20 px-4 py-2 text-sm font-semibold text-amber-200">{LABEL[a] || a}</button>)}</span>
            </div>
          )
        })}
      </div>
      <div className="flex w-1/2 items-center justify-center overflow-hidden rounded-xl border border-cockpit-line bg-black">
        {config.cameraUrl ? <img src={config.cameraUrl} alt="Câmera" className="h-full w-full object-cover" /> : <div className="flex flex-col items-center text-sm text-cockpit-mute"><Camera className="mb-2 h-10 w-10" />Configure a URL da câmera em ⚙</div>}
      </div>
    </div>
  )
}
