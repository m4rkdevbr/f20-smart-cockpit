// Navegação: mapa escuro (CARTO), geocodificação (Nominatim), rota (OSRM), card de manobra estilo BMW.
import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { CornerUpLeft, CornerUpRight, Flag, MoveUp, Search } from 'lucide-react'
import { useCockpit } from '../lib/store'

interface Step { text: string; dist: number; dir: 'left' | 'right' | 'straight' | 'arrive' }
interface Route { steps: Step[]; distanceKm: number; durationMin: number; dest: { lat: number; lng: number } }

const MOD: Record<string, string> = { left: 'à esquerda', right: 'à direita', 'slight left': 'levemente à esquerda', 'slight right': 'levemente à direita', 'sharp left': 'acentuadamente à esquerda', 'sharp right': 'acentuadamente à direita', straight: 'em frente', uturn: 'retorno' }
function stepText(s: any): Step {
  const m = s.maneuver || {}
  const mod = m.modifier || 'straight'
  const road = s.name ? ` na ${s.name}` : ''
  const dir: Step['dir'] = m.type === 'arrive' ? 'arrive' : mod.includes('left') ? 'left' : mod.includes('right') ? 'right' : 'straight'
  let text = `Siga ${MOD[mod] || ''}${road}`
  if (m.type === 'turn' || m.type === 'end of road') text = `Vire ${MOD[mod] || ''}${road}`
  if (m.type === 'roundabout' || m.type === 'rotary') text = `Na rotatória, pegue a ${m.exit || 1}ª saída${road}`
  if (m.type === 'arrive') text = 'Você chegou ao destino'
  if (m.type === 'depart') text = `Siga${road}`
  return { text, dist: s.distance, dir }
}

async function geocode(q: string, near?: { lat: number; lng: number } | null) {
  const vb = near ? `&viewbox=${near.lng - 0.6},${near.lat + 0.6},${near.lng + 0.6},${near.lat - 0.6}` : ''
  const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&accept-language=pt-BR${vb}&q=${encodeURIComponent(q)}`)
  const j = await r.json()
  if (!j.length) throw new Error('não encontrado')
  return { lat: +j[0].lat, lng: +j[0].lon, name: j[0].display_name as string }
}

async function route(from: { lat: number; lng: number }, to: { lat: number; lng: number }): Promise<Route & { coords: [number, number][] }> {
  const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson&steps=true`)
  const j = await r.json()
  const rt = j.routes[0]
  return {
    coords: rt.geometry.coordinates.map((c: number[]) => [c[1], c[0]]),
    steps: rt.legs[0].steps.map(stepText),
    distanceKm: rt.distance / 1000,
    durationMin: rt.duration / 60,
    dest: to,
  }
}

const BRASILIA = { lat: -15.7939, lng: -47.8828 }

// Servidores de mapa em ordem de preferência. Algumas redes (DNS de operadora/empresa) bloqueiam o domínio
// basemap.cartocdn.com — por isso, se um servidor não carregar nenhum quadro, o mapa troca sozinho para o próximo.
const TILE_SOURCES: { name: string; url: string; opts: L.TileLayerOptions; dark?: boolean }[] = [
  { name: 'CARTO', url: 'https://{s}.basemap.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', opts: { subdomains: 'abcd', attribution: '© OpenStreetMap © CARTO' } },
  // (o endereço antigo cartodb-basemaps-*.fastly.net NÃO serve: devolve quadros "API KEY REQUIRED")
  // OSM padrão com filtro escuro em CSS (mantém o visual do cockpit)
  { name: 'OpenStreetMap', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', opts: { attribution: '© OpenStreetMap' }, dark: true },
]

function useTileFallback(m: L.Map, container: HTMLElement) {
  let idx = 0
  try { idx = Math.min(TILE_SOURCES.length - 1, parseInt(localStorage.getItem('map.source.v2') || '0') || 0) } catch {}
  const use = (i: number) => {
    const src = TILE_SOURCES[i]
    let loaded = 0, failed = 0
    const layer = L.tileLayer(src.url, { maxZoom: 19, ...src.opts })
    container.classList.toggle('map-dark-filter', !!src.dark)
    layer.on('tileload', () => {
      loaded++
      try { localStorage.setItem('map.source.v2', String(i)) } catch {} // lembra o servidor que funcionou nesta rede
    })
    layer.on('tileerror', () => {
      failed++
      if (loaded === 0 && failed >= 3 && i + 1 < TILE_SOURCES.length) { m.removeLayer(layer); use(i + 1) }
    })
    layer.addTo(m)
  }
  use(idx)
}

export function NavPanel() {
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const me = useRef<L.CircleMarker | null>(null)
  const line = useRef<L.Polyline | null>(null)
  const position = useCockpit((s) => s.position)
  const navTarget = useCockpit((s) => s.navTarget)
  const expanded = useCockpit((s) => s.expanded)
  const speed = useCockpit((s) => s.telemetry.speed)
  const [rt, setRt] = useState<Route | null>(null)
  const [q, setQ] = useState('')
  const [err, setErr] = useState('')

  useEffect(() => {
    if (!el.current || map.current) return
    const m = L.map(el.current, { zoomControl: false, attributionControl: true }).setView(BRASILIA, 14)
    useTileFallback(m, el.current)
    me.current = L.circleMarker(BRASILIA, { radius: 9, color: '#fff', weight: 3, fillColor: '#0a84ff', fillOpacity: 1 }).addTo(m)
    map.current = m
    return () => { m.remove(); map.current = null }
  }, [])

  const visible = useCockpit((s) => s.tab === 'nav')
  useEffect(() => { if (visible) setTimeout(() => map.current?.invalidateSize(), 60) }, [expanded, visible])

  useEffect(() => {
    if (!position || !map.current) return
    me.current?.setLatLng(position)
    if (!rt) map.current.panTo(position, { animate: true })
  }, [position, rt])

  const go = async (query: string) => {
    setErr('')
    try {
      const dest = await geocode(query, position)
      const r = await route(position || BRASILIA, dest)
      line.current?.remove()
      line.current = L.polyline(r.coords, { color: '#2b8cff', weight: 7, opacity: 0.9 }).addTo(map.current!)
      map.current!.fitBounds(line.current.getBounds(), { padding: [40, 40] })
      setRt(r)
    } catch (e: any) { setErr('Destino não encontrado ou sem internet.') }
  }

  useEffect(() => { if (navTarget?.query) { setQ(navTarget.query); go(navTarget.query) } }, [navTarget?.nonce])

  const step = rt?.steps[1] || rt?.steps[0]
  const DirIcon = step?.dir === 'left' ? CornerUpLeft : step?.dir === 'right' ? CornerUpRight : step?.dir === 'arrive' ? Flag : MoveUp

  return (
    <div className="relative h-full w-full overflow-hidden rounded-[22px] ring-1 ring-white/10">
      <div ref={el} className="h-full w-full" />
      {step && (
        <div className="glass-strong absolute left-3 top-3 z-[500] flex max-w-[70%] items-center gap-3 rounded-2xl px-4 py-3 shadow-xl">
          <DirIcon className="h-10 w-10 shrink-0 text-white" />
          <div><div className="font-display text-2xl leading-none">{step.dist >= 1000 ? (step.dist / 1000).toFixed(1) + ' km' : Math.round(step.dist / 10) * 10 + ' m'}</div><div className="text-sm text-white/80">{step.text}</div></div>
        </div>
      )}
      {speed < 5 && (
        <form onSubmit={(e) => { e.preventDefault(); q && go(q) }} className="glass-strong pill absolute right-3 top-3 z-[500] flex overflow-hidden">
          <input data-knob value={q} onChange={(e) => setQ(e.target.value)} placeholder="Para onde?" className="w-56 bg-transparent px-3 py-2 outline-none" />
          <button data-knob className="px-3"><Search className="h-5 w-5" /></button>
        </form>
      )}
      {err && <div className="absolute right-3 top-16 z-[500] rounded bg-red-900/90 px-3 py-1 text-sm">{err}</div>}
      {rt && (
        <div className="glass-strong absolute inset-x-3 bottom-3 z-[500] flex items-center justify-between rounded-2xl px-5 py-2.5">
          <span className="font-display text-xl">{new Date(Date.now() + rt.durationMin * 60000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} <small className="text-cockpit-mute">chegada</small></span>
          <span className="font-display text-xl">{Math.round(rt.durationMin)} <small className="text-cockpit-mute">min</small></span>
          <span className="font-display text-xl">{rt.distanceKm.toFixed(1)} <small className="text-cockpit-mute">km</small></span>
          <a data-knob href={`waze://?ll=${rt.dest.lat},${rt.dest.lng}&navigate=yes`} className="rounded-lg bg-sky-600/30 px-3 py-1 text-sm text-sky-200">Waze</a>
          <button data-knob onClick={() => { setRt(null); line.current?.remove() }} className="rounded-lg px-3 py-1 text-sm text-cockpit-mute">Encerrar</button>
        </div>
      )}
    </div>
  )
}
