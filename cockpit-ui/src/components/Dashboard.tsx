// Tela de Início: o que a multimídia original (iDrive/CIC) mostrava + informações pessoais + YouTube persistente.
import {
  AlertTriangle, BatteryCharging, Briefcase, CalendarClock, CheckCircle2, CloudSun, DoorClosed, DoorOpen, Droplets, Dumbbell,
  Gauge, HeartPulse, Home, ListTodo, Mail, Moon, PlaySquare, Sparkles, Timer, Wrench,
} from 'lucide-react'
import { useCockpit } from '../lib/store'
import { askBrain, runAction } from '../lib/brain'
import { config } from '../lib/config'
import { tripStats } from '../lib/routines'
import { known, type Telemetry } from '../types'

const DESTINOS = [
  { label: 'Trabalho', key: 'work', Icon: Briefcase, c: '#3b9bff' },
  { label: 'Academia', key: 'gym', Icon: Dumbbell, c: '#2ee6a6' },
  { label: 'Casa', key: 'home', Icon: Home, c: '#ffb020' },
]
const SUGESTOES = ['Resumo do meu dia', 'Tenho e-mail importante?', 'Como está o carro?', 'Quando é a próxima revisão?']
const MEDIA_IDEIAS = ['Notícias de hoje', 'Podcast de tecnologia', 'Música para dirigir']

function fmtMin(m: number) { const h = Math.floor(m / 60); return h ? `${h}h${String(Math.round(m % 60)).padStart(2, '0')}` : `${Math.round(m)} min` }

/* ───────── Computador de bordo (Trip do iDrive) ───────── */
function TripComputer({ t }: { t: Telemetry }) {
  const s = tripStats(t)
  const tiles = [
    { k: 'Distância', v: s.km.toFixed(1), u: 'km' },
    { k: 'Tempo', v: fmtMin(s.elapsedMin), u: '' },
    { k: 'Vel. média', v: s.avgSpeed ? s.avgSpeed.toFixed(0) : '—', u: 'km/h' },
    { k: 'Consumo méd.', v: t.avgConsumption.toFixed(1), u: 'L/100' },
    { k: 'Autonomia', v: t.rangeKm.toFixed(0), u: 'km' },
    { k: 'Hodômetro', v: known(t, 'odo') ? Math.round(t.odo).toLocaleString('pt-BR') : '—', u: known(t, 'odo') ? 'km' : '' },
  ]
  return (
    <section className="glass flex flex-col p-3">
      <div className="mb-2 flex items-center justify-between"><span className="label">Computador de bordo</span><Gauge className="h-4 w-4 text-white/35" /></div>
      <div className="grid flex-1 grid-cols-2 gap-1.5">
        {tiles.map((x) => (
          <div key={x.k} className="rounded-xl bg-white/[.035] px-2.5 py-1.5">
            <div className="text-[10px] text-white/45">{x.k}</div>
            <div className="font-display text-[19px] font-semibold leading-tight tabular-nums">{x.v} <span className="text-[11px] font-normal text-white/45">{x.u}</span></div>
          </div>
        ))}
      </div>
    </section>
  )
}

/* ───────── Status do veículo (Check Control + CBS + e-dipstick) ───────── */
function VehicleStatus({ t }: { t: Telemetry }) {
  const setTab = useCockpit((s) => s.setTab)
  const doorsOpen = Object.entries(t.doors).filter(([, v]) => v).length
  const kmItems = t.cbs.filter((c) => c.km != null).sort((a, b) => a.km! - b.km!)
  const nextKm = kmItems[0]
  const brakes = t.cbs.filter((c) => /pastilha/i.test(c.item)).sort((a, b) => (a.km ?? 1e9) - (b.km ?? 1e9))[0]
  const fluid = t.cbs.find((c) => /fluido/i.test(c.item))
  const insp = t.cbs.find((c) => /inspe/i.test(c.item))
  const noCbs = !known(t, 'cbs'), noDoors = !known(t, 'doors')
  const ccMsgs = t.dtcs.length + (t.coolant >= 110 ? 1 : 0) + (t.battery < 12.2 ? 1 : 0) + doorsOpen
  const rows: { Icon: any; k: string; v: string; tone: 'ok' | 'warn' | 'crit' | 'mute' }[] = [
    { Icon: ccMsgs ? AlertTriangle : CheckCircle2, k: 'Check Control', v: ccMsgs ? `${ccMsgs} mensagem(ns)` : 'Sem mensagens', tone: ccMsgs ? 'warn' : 'ok' },
    { Icon: Wrench, k: 'Próx. serviço', v: noCbs ? 'Sem leitura' : nextKm ? `${nextKm.item.replace('do motor', '')} · ${nextKm.km!.toLocaleString('pt-BR')} km` : '—', tone: noCbs || nextKm?.status === 'ok' ? 'mute' : 'warn' },
    { Icon: Droplets, k: 'Nível de óleo', v: t.oilLevelPct != null ? (t.oilLevelPct >= 40 ? `OK · ${t.oilLevelPct.toFixed(0)}%` : `Baixo · ${t.oilLevelPct.toFixed(0)}%`) : 'Sem leitura', tone: t.oilLevelPct == null ? 'mute' : t.oilLevelPct >= 40 ? 'ok' : 'crit' },
    { Icon: Gauge, k: 'Freios', v: noCbs ? 'Sem leitura' : brakes ? `${brakes.item.replace('Pastilhas ', 'Pastilha ')} · ${brakes.km?.toLocaleString('pt-BR')} km` : '—', tone: noCbs || brakes?.status === 'ok' ? 'mute' : 'warn' },
    { Icon: Droplets, k: 'Fluido / Inspeção', v: noCbs ? 'Sem leitura' : `${fluid?.months ?? '—'} m · ${insp?.months ?? '—'} m`, tone: noCbs ? 'mute' : fluid?.status !== 'ok' || insp?.status !== 'ok' ? 'warn' : 'mute' },
    { Icon: BatteryCharging, k: 'Bateria', v: `${t.battery.toFixed(1)} V${t.crank ? ` · saúde ${t.crank.health}%` : ''}`, tone: t.battery < 12.2 ? 'crit' : 'ok' },
    { Icon: doorsOpen ? DoorOpen : DoorClosed, k: 'Portas', v: noDoors ? 'Sem leitura' : doorsOpen ? `${doorsOpen} aberta(s)` : 'Fechadas', tone: noDoors ? 'mute' : doorsOpen ? 'crit' : 'ok' },
  ]
  const color = { ok: 'text-emerald-300', warn: 'text-amber-300', crit: 'text-red-400', mute: 'text-white/80' }
  return (
    <button data-knob onClick={() => setTab('vehicle')} className="glow-border flex flex-col rounded-[18px] p-3 text-left">
      <div className="mb-1.5 flex items-center justify-between"><span className="label">Status do veículo</span><span className="text-[10px] text-white/35">ver detalhes ›</span></div>
      <div className="flex flex-1 flex-col justify-between">
        {rows.map(({ Icon, k, v, tone }) => (
          <div key={k} className="flex items-center gap-2 whitespace-nowrap text-[12px]">
            <Icon className={`h-3.5 w-3.5 shrink-0 ${color[tone]}`} />
            <span className="text-white/50">{k}</span>
            <span className={`ml-auto truncate font-semibold ${color[tone]}`}>{v}</span>
          </div>
        ))}
      </div>
    </button>
  )
}

/* ───────── Hoje: agenda, e-mails, clima, sono, tarefas ───────── */
function Today() {
  const briefing = useCockpit((s) => s.briefing)
  const bio = useCockpit((s) => s.bio)
  const setTab = useCockpit((s) => s.setTab)
  const items = briefing?.items || []
  const of = (re: RegExp) => items.filter((i) => re.test(i.type))
  const clima = of(/clima|tempo/)[0]
  const agenda = of(/agenda|evento|compromisso/)
  const emails = of(/e-?mail/)
  const tarefas = of(/tarefa/)
  const sleep = bio?.sleep_score
  const lines: { Icon: any; text: string; sub?: string; c: string }[] = []
  if (clima) lines.push({ Icon: CloudSun, text: clima.title, c: 'text-amber-300' })
  agenda.slice(0, 2).forEach((a) => lines.push({ Icon: CalendarClock, text: a.title, sub: a.summary, c: 'text-sky-300' }))
  if (emails.length) lines.push({ Icon: Mail, text: `${emails.length} e-mail(s) importante(s)`, sub: emails[0].title, c: 'text-violet-300' })
  if (sleep != null) lines.push({ Icon: sleep < 60 ? Moon : HeartPulse, text: `Sono ${sleep}/100${bio?.resting_hr ? ` · FC ${bio.resting_hr} bpm` : ''}`, sub: sleep < 60 ? 'Atenção extra ao volante hoje' : undefined, c: sleep < 60 ? 'text-red-300' : 'text-emerald-300' })
  if (tarefas.length) lines.push({ Icon: ListTodo, text: `${tarefas.length} tarefa(s) aberta(s)`, sub: tarefas[0].title, c: 'text-white/80' })
  return (
    <button data-knob onClick={() => setTab('brain')} className="glass flex min-h-0 flex-col p-3 text-left">
      <div className="mb-1.5 flex items-center justify-between"><span className="label">{briefing?.title || 'Hoje'}</span><Sparkles className="h-3.5 w-3.5 text-white/35" /></div>
      <div className="min-h-0 flex-1 space-y-1.5 overflow-hidden">
        {lines.length ? lines.slice(0, 5).map((l, i) => (
          <div key={i} className="flex gap-2">
            <l.Icon className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${l.c}`} />
            <div className="min-w-0"><div className="line-clamp-2 text-[12.5px] leading-snug text-white/90">{l.text}</div>{l.sub && <div className="truncate text-[11px] text-white/45">{l.sub}</div>}</div>
          </div>
        )) : <div className="text-[12.5px] text-white/45">O briefing (agenda, e-mails, clima, sono) chega da VPS/n8n quando o carro liga.</div>}
      </div>
    </button>
  )
}

/* ───────── Quadro do YouTube (o PersistentPlayer desenha o vídeo aqui) ───────── */
function MediaTile() {
  const yt = useCockpit((s) => s.yt)
  const setTab = useCockpit((s) => s.setTab)
  if (yt) return (
    <section className="flex min-h-0 flex-col gap-1">
      <div data-yt-slot className="min-h-0 flex-1 rounded-2xl" />
      <button data-knob onClick={() => setTab('media')} className="truncate px-1 text-left text-[11.5px]"><span className="text-red-400">▶</span> <span className="font-semibold">{yt.title}</span> <span className="text-white/40">· {yt.channel}</span></button>
    </section>
  )
  return (
    <section className="glass flex flex-col p-3">
      <div className="mb-2 flex items-center justify-between"><span className="label">YouTube</span><PlaySquare className="h-4 w-4 text-red-400" /></div>
      <div className="flex flex-1 flex-col justify-center gap-1.5">
        {MEDIA_IDEIAS.map((q) => (
          <button key={q} data-knob onClick={() => runAction({ action: 'play_youtube', payload: { query: q } })} className="flex items-center gap-2 rounded-xl bg-white/[.04] px-3 py-2 text-left text-[12.5px] hover:bg-white/[.08]">
            <PlaySquare className="h-3.5 w-3.5 text-red-400" />{q}
          </button>
        ))}
      </div>
    </section>
  )
}

export function Dashboard() {
  const t = useCockpit((s) => s.telemetry)
  const dyno = useCockpit((s) => s.dyno)
  const set = useCockpit((s) => s.set)
  // endereços vêm de ⚙ Configurações (ou do .env.local); sem endereço, o atalho abre as configurações
  const addr = (k: string) => (k === 'work' ? config.workAddr : k === 'gym' ? config.gymAddr : isNaN(config.homeLat) ? '' : `${config.homeLat},${config.homeLng}`)

  return (
    <div className="stagger grid h-full grid-cols-2 grid-rows-[auto_minmax(0,1fr)_minmax(0,1.15fr)_auto] gap-2.5 overflow-hidden">
      {/* Destinos rápidos */}
      <section className="col-span-2 grid grid-cols-3 gap-2">
        {DESTINOS.map(({ label, key, Icon, c }) => (
          <button key={label} data-knob onClick={() => (addr(key) ? runAction({ action: 'navigate_to', payload: { query: addr(key) } }) : set({ settingsOpen: true }))}
            className="glass flex items-center gap-2.5 !rounded-2xl px-3 py-2 text-left transition-transform active:scale-95">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl" style={{ background: `${c}26`, color: c }}><Icon className="h-4 w-4" /></span>
            <span className="text-[13px] font-semibold">{label}</span>
          </button>
        ))}
      </section>

      <MediaTile />
      <Today />

      <TripComputer t={t} />
      <VehicleStatus t={t} />

      {/* IA */}
      <section className="glass col-span-2 flex items-center gap-2.5 !rounded-2xl px-2.5 py-2">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-sky-500 shadow-[0_0_18px_rgba(124,92,255,.45)]"><Sparkles className="h-5 w-5" /></span>
        <div className="flex min-w-0 flex-1 gap-1.5 overflow-hidden">
          {SUGESTOES.map((s) => <button key={s} data-knob onClick={() => askBrain(s)} className="chip shrink-0 !py-1.5 !text-[11.5px] hover:!text-white">{s}</button>)}
        </div>
        <span className="flex shrink-0 items-center gap-1 border-l border-white/10 pl-2.5 text-[11px] text-white/50"><Timer className="h-3.5 w-3.5" />0-100 <b className="font-display text-sm text-white">{dyno.best0100 ? dyno.best0100.toFixed(1) + 's' : '—'}</b></span>
      </section>
    </div>
  )
}
