// Grade estilo CarPlay. Abre apps nativos via URL scheme (com tweak de janelas flutuantes, eles ficam sobre o painel).
import { useCockpit } from '../lib/store'
import type { Tab } from '../types'

const APPS: { name: string; scheme?: string; tab?: Tab; color: string; glyph: string }[] = [
  { name: 'Waze', scheme: 'waze://', color: '#33ccff', glyph: 'W' },
  { name: 'Google Maps', scheme: 'comgooglemaps://', color: '#34a853', glyph: 'G' },
  { name: 'Spotify', scheme: 'spotify://', color: '#1db954', glyph: '♫' },
  { name: 'YouTube', scheme: 'youtube://', color: '#ff0033', glyph: '▶' },
  { name: 'Chrome', scheme: 'googlechrome://', color: '#4285f4', glyph: '◎' },
  { name: 'WhatsApp', scheme: 'whatsapp://', color: '#25d366', glyph: '✆' },
  { name: 'Obsidian', scheme: 'obsidian://', color: '#7c3aed', glyph: '◆' },
  { name: 'Telefone', scheme: 'tel:', color: '#22c55e', glyph: '☎' },
  { name: 'Mapa interno', tab: 'nav', color: '#0a84ff', glyph: '➤' },
  { name: 'Status do carro', tab: 'vehicle', color: '#64748b', glyph: '⚙' },
  { name: 'Cérebro', tab: 'brain', color: '#a855f7', glyph: '✦' },
  { name: 'Casa', tab: 'home', color: '#f59e0b', glyph: '⌂' },
]

export function AppsPanel() {
  const setTab = useCockpit((s) => s.setTab)
  return (
    <div className="grid h-full grid-cols-4 content-center gap-x-4 gap-y-5 px-4">
      {APPS.map((a) => (
        <button key={a.name} data-knob onClick={() => (a.tab ? setTab(a.tab) : (location.href = a.scheme!))} className="flex flex-col items-center gap-2 rounded-2xl p-2">
          <span className="flex h-[72px] w-[72px] items-center justify-center rounded-[22px] text-3xl font-bold text-white shadow-lg" style={{ background: `linear-gradient(145deg, ${a.color}, ${a.color}99)` }}>{a.glyph}</span>
          <span className="text-xs text-white/80">{a.name}</span>
        </button>
      ))}
    </div>
  )
}
