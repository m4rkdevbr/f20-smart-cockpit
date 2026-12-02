// Segundo cérebro: Daily Note do Obsidian (via VPS), tarefas clicáveis, briefing do n8n e captura rápida.
import { useEffect, useState } from 'react'
import { CheckSquare, Mic, Plus, RefreshCw, Square } from 'lucide-react'
import { useCockpit } from '../lib/store'
import { api } from '../lib/api'
import { listen } from '../lib/voice'

interface Task { line: number; text: string; done: boolean }
interface Daily { date: string; path: string; tasks: Task[]; preview: string }

const CACHE = 'cache.daily'

export function BrainPanel() {
  const nonce = useCockpit((s) => s.brainNonce)
  const briefing = useCockpit((s) => s.briefing)
  const pushAlert = useCockpit((s) => s.pushAlert)
  const [daily, setDaily] = useState<Daily | null>(() => { try { return JSON.parse(localStorage.getItem(CACHE) || 'null') } catch { return null } })
  const [note, setNote] = useState('')
  const [offline, setOffline] = useState(false)

  const load = async () => {
    try {
      const d = await api<Daily>('/api/obsidian/daily')
      setDaily(d); setOffline(false)
      try { localStorage.setItem(CACHE, JSON.stringify(d)) } catch {}
    } catch { setOffline(true) }
  }
  useEffect(() => { load() }, [nonce])

  const toggle = async (t: Task) => {
    setDaily((d) => d && { ...d, tasks: d.tasks.map((x) => (x.line === t.line ? { ...x, done: !x.done } : x)) })
    try { await api('/api/obsidian/task-toggle', { body: { line: t.line } }) } catch { load() }
  }
  const save = async (text: string) => {
    if (!text.trim()) return
    try {
      await api('/api/obsidian/capture', { body: { text, position: useCockpit.getState().position } })
      setNote(''); load()
      pushAlert({ id: 'cap', level: 'info', title: 'Obsidian', message: 'Capturado na Daily Note.' })
    } catch { pushAlert({ id: 'cap', level: 'warn', title: 'Obsidian', message: 'VPS offline — nota não salva.' }) }
  }
  const dictate = async () => { try { const t = await listen(); setNote(t); await save(t) } catch {} }

  return (
    <div className="flex h-full gap-3">
      <section className="flex w-1/2 flex-col glass p-3">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-xs uppercase tracking-widest text-violet-300">Daily · {daily?.date || '—'} {offline && <span className="text-amber-400">(cache)</span>}</h3>
          <button data-knob onClick={load}><RefreshCw className="h-4 w-4 text-cockpit-mute" /></button>
        </div>
        <div className="flex-1 space-y-1 overflow-y-auto">
          {daily?.tasks.length ? daily.tasks.map((t) => (
            <button key={t.line} data-knob onClick={() => toggle(t)} className="flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-white/5">
              {t.done ? <CheckSquare className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" /> : <Square className="mt-0.5 h-5 w-5 shrink-0 text-cockpit-mute" />}
              <span className={`text-sm ${t.done ? 'text-cockpit-mute line-through' : ''}`}>{t.text}</span>
            </button>
          )) : <div className="text-sm text-cockpit-mute">Sem tarefas na nota de hoje.</div>}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); save(note) }} className="mt-2 flex gap-2">
          <input data-knob value={note} onChange={(e) => setNote(e.target.value)} placeholder="Capturar ideia / tarefa…" className="flex-1 rounded-lg bg-black px-3 py-2 text-sm outline-none ring-1 ring-cockpit-line focus:ring-violet-500" />
          <button data-knob type="submit" className="rounded-lg bg-violet-600/40 px-3"><Plus className="h-4 w-4" /></button>
          <button data-knob type="button" onClick={dictate} className="rounded-lg bg-violet-600 px-3"><Mic className="h-4 w-4" /></button>
        </form>
      </section>
      <section className="flex w-1/2 flex-col glass p-3">
        <h3 className="mb-2 text-xs uppercase tracking-widest text-sky-300">{briefing?.title || 'Briefing'}</h3>
        <div className="flex-1 space-y-2 overflow-y-auto">
          {briefing?.items?.length ? briefing.items.map((i, k) => (
            <div key={k} className="rounded-lg bg-black/40 p-2">
              <div className="text-[10px] uppercase tracking-widest text-cockpit-mute">{i.type}</div>
              <div className="text-sm font-semibold">{i.title}</div>
              {i.summary && <div className="text-xs text-white/70">{i.summary}</div>}
            </div>
          )) : <div className="text-sm text-cockpit-mute">O briefing chega da VPS/n8n quando você liga o carro.</div>}
        </div>
      </section>
    </div>
  )
}
