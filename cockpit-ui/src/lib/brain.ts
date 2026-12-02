// Cérebro: envia fala/texto para a IA na VPS, executa as ações (function calling) e fala a resposta.
// Também mantém um WebSocket com a VPS para receber "push" do n8n (e-mail urgente, lembretes...).
import type { Action, BrainReply, Tab, Telemetry, Theme } from '../types'
import { api } from './api'
import { config } from './config'
import { isParked, useCockpit } from './store'
import { sendObd } from './telemetry'
import { listen, speak, stopSpeaking } from './voice'

const THEMES: Record<string, Theme> = { id7: 'id7', id7_carplay: 'id7', mperf: 'mperf', m_performance: 'mperf', classic: 'classic', classic_3d: 'classic' }
const TABS: Tab[] = ['dash', 'nav', 'vehicle', 'media', 'apps', 'brain', 'home', 'ai']
const TAB_ALIASES: Record<string, Tab> = { inicio: 'dash', home_screen: 'dash', dashboard: 'dash', map: 'nav', mapa: 'nav', youtube: 'media', obsidian: 'brain', car: 'vehicle', carro: 'vehicle', smarthome: 'home', casa: 'home' }

export function compactTelemetry(t: Telemetry) {
  return {
    speed: Math.round(t.speed), rpm: Math.round(t.rpm), gear: t.gear, coolant: Math.round(t.coolant), oil_temp: Math.round(t.oilTemp),
    oil_level_pct: t.oilLevelPct, boost_bar: +t.boostBar.toFixed(2), fuel_pct: Math.round(t.fuelPct), range_km: Math.round(t.rangeKm),
    battery_v: +t.battery.toFixed(1), outside_temp: t.outsideTemp, odo: Math.round(t.odo), trip_km: +t.trip.toFixed(1),
    avg_consumption: +t.avgConsumption.toFixed(1), afr: +t.afr.toFixed(1), ltft: +t.ltft.toFixed(1), dtcs: t.dtcs, cbs: t.cbs,
    ignition: t.ignition, source: t.source,
  }
}

export function runAction(a: Action) {
  const s = useCockpit.getState()
  const p = a.payload || {}
  switch (a.action) {
    case 'switch_tab': {
      const tab = (TAB_ALIASES[p.target] || p.target) as Tab
      if (TABS.includes(tab)) s.setTab(tab)
      break
    }
    case 'change_theme': if (THEMES[p.theme]) s.setTheme(THEMES[p.theme]); break
    case 'play_youtube': s.setTab('media'); s.set({ youtube: { query: p.query, videoId: p.videoId, nonce: Date.now() } }); break
    case 'navigate_to': s.setTab('nav'); s.set({ navTarget: { query: p.query || p.destination, nonce: Date.now() } }); break
    case 'run_obd_diagnostic': s.setTab('vehicle'); sendObd({ cmd: 'scan_dtc' }); break
    case 'clear_dtc': if (isParked(s.telemetry)) sendObd({ cmd: 'clear_dtc' }); break
    case 'trigger_smarthome': api('/api/home/action', { body: p }).catch(() => s.pushAlert({ id: 'home-err', level: 'warn', title: 'Casa', message: 'Não consegui acionar o dispositivo.' })); break
    case 'open_app': if (p.scheme) location.href = p.scheme; break
    case 'set_expanded': if (isParked(s.telemetry)) s.set({ expanded: !!p.value }); break
    case 'set_sentry': s.set({ sentry: !!p.value }); break
    case 'refresh_brain': s.set({ brainNonce: Date.now() }); break
    case 'show_alert': s.pushAlert({ id: 'ai-' + Date.now(), level: p.level || 'info', title: p.title || 'Assistente', message: p.message || '' }); break
    case 'create_obsidian_note':
    case 'add_task':
      s.set({ brainNonce: Date.now() })
      s.pushAlert({ id: 'note-' + Date.now(), level: 'info', title: 'Obsidian', message: p.title ? `Salvo: ${p.title}` : 'Nota salva no cofre.' })
      break
    default: break // ações só de servidor
  }
}

function deliver(r: BrainReply) {
  const s = useCockpit.getState()
  for (const a of r.actions || []) { try { runAction(a) } catch { /* ação inválida */ } }
  if (r.speech) {
    s.addChat({ role: 'ai', text: r.speech })
    s.set({ ai: 'speaking' })
    speak(r.speech, () => useCockpit.getState().set({ ai: 'idle' }))
  } else s.set({ ai: 'idle' })
}

const OFFLINE: BrainReply = { speech: 'Estou sem conexão com a VPS agora. Consigo abrir mapa, YouTube, diagnóstico, casa e mudar o painel.' }

/** Intenções resolvidas no próprio painel: instantâneas (a IA na CPU da VPS leva ~11 s) e funcionam sem 4G.
 *  Retorna null quando a frase é aberta e precisa da IA. */
function localIntent(text: string): BrainReply | null {
  const t = text.toLowerCase()
  const s = useCockpit.getState()
  const tel = s.telemetry
  let m: RegExpMatchArray | null
  if ((m = t.match(/(?:ir|navegar|rota|me leve) (?:para|pra|até) (.+)/))) return { speech: `Traçando rota para ${m[1]}.`, actions: [{ action: 'navigate_to', payload: { query: m[1] } }] }
  if (/esportiv|sport|modo m\b|performance/.test(t)) return { speech: 'Modo M Performance.', actions: [{ action: 'change_theme', payload: { theme: 'mperf' } }] }
  if (/cl[aá]ssic/.test(t)) return { speech: 'Painel clássico.', actions: [{ action: 'change_theme', payload: { theme: 'classic' } }] }
  if (/padr[aã]o|id7|normal/.test(t)) return { speech: 'Painel padrão.', actions: [{ action: 'change_theme', payload: { theme: 'id7' } }] }
  if ((m = t.match(/(?:youtube|v[ií]deo|tocar|toca|coloca|play)\s*(?:de|o|a|um|uma)?\s*(.*)/))) return { speech: 'Abrindo o YouTube.', actions: [{ action: 'play_youtube', payload: { query: m[1] } }] }
  if (/mapa|navega/.test(t)) return { speech: 'Abrindo o mapa.', actions: [{ action: 'switch_tab', payload: { target: 'nav' } }] }
  if (/diagn|erro|falha|scanner/.test(t)) return { speech: 'Fazendo varredura nas centrais.', actions: [{ action: 'run_obd_diagnostic' }] }
  if (/temperatura|motor|[oó]leo/.test(t)) return { speech: `Arrefecimento em ${tel.coolant.toFixed(0)} graus e óleo em ${tel.oilTemp.toFixed(0)} graus.` }
  if (/bateria/.test(t)) return { speech: `Bateria em ${tel.battery.toFixed(1)} volts.` }
  if (/combust|gasolina|autonomia/.test(t)) return { speech: `Tanque em ${tel.fuelPct.toFixed(0)} por cento, autonomia de ${tel.rangeKm.toFixed(0)} quilômetros.` }
  if (/casa|port[aã]o|garagem/.test(t)) return { speech: 'Abrindo os controles da casa.', actions: [{ action: 'switch_tab', payload: { target: 'home' } }] }
  if (/^(abre|abrir|mostra|mostrar|vai para|ir para) (a |o )?(tela )?(in[ií]cio|home)/.test(t)) return { speech: 'Tela inicial.', actions: [{ action: 'switch_tab', payload: { target: 'dash' } }] }
  return null
}

/** Frases que dependem de contexto/conhecimento sempre vão para a IA, mesmo que casem com uma regra local. */
const NEEDS_AI = /\b(por que|porque|explica|resum|anota|nota|tarefa|lembr|obsidian|agenda|e-?mail|not[ií]cia|o que|qual|quais|quando|devo|posso|recomend|pesquis|procur|telegram|notion|mensagem|pre[çc]o)/
/** "Pede ao Hermes…", "Hermes, …": vai direto ao Hermes Agent da VPS, sem passar pela IA do carro. */
const HERMES = /^(?:pe[çc]a|pede|pedir|manda|mande|fala|diz)?\s*(?:ao|pro|para o)?\s*hermes[,:]?\s*(?:para|pra|que)?\s*(.+)/i

export async function askBrain(text: string) {
  const s = useCockpit.getState()
  if (!text.trim()) { s.set({ ai: 'idle' }); return }
  s.addChat({ role: 'user', text })
  const h = text.trim().match(HERMES)
  if (h && h[1].trim().length > 3) {
    try {
      await api('/api/hermes', { body: { task: h[1].trim(), telemetry: compactTelemetry(s.telemetry) }, timeout: 10000 })
      deliver({ speech: 'Pedi ao Hermes. Te aviso quando ele terminar.' })
    } catch { deliver({ speech: 'Não consegui falar com o Hermes agora.' }) }
    return
  }
  const local = NEEDS_AI.test(text.toLowerCase()) ? null : localIntent(text)
  if (local) { deliver(local); return }
  s.set({ ai: 'thinking' })
  // Se a IA demorar (modelo carregando na CPU), avisa por voz para o motorista não ficar no vácuo
  const filler = setTimeout(() => { if (useCockpit.getState().ai === 'thinking') speak('Só um instante, estou pensando.') }, 6000)
  try {
    const r = await api<BrainReply>('/api/chat', {
      body: { text, telemetry: compactTelemetry(s.telemetry), ui: { tab: s.tab, theme: s.theme, parked: isParked(s.telemetry) }, position: s.position },
      timeout: 150000,
    })
    clearTimeout(filler)
    deliver(r)
  } catch {
    clearTimeout(filler)
    deliver(localIntent(text) || OFFLINE)
  }
}

/** Pede à VPS para carregar o modelo na memória (boot do painel e ignição ligada). */
export function warmupBrain() { api('/api/warmup', { body: {}, timeout: 8000 }).catch(() => {}) }

export async function startVoice() {
  const s = useCockpit.getState()
  if (s.ai === 'listening') return
  stopSpeaking()
  s.set({ ai: 'listening' })
  try {
    const text = await listen()
    await askBrain(text)
  } catch {
    useCockpit.getState().set({ ai: 'idle' })
  }
}

/** Canal de push VPS → carro (n8n chama POST /api/push e o painel fala/age). */
export function startBrainSocket() {
  const url = config.vpsUrl.replace(/^http/, 'ws') + '/ws/ui?token=' + encodeURIComponent(config.vpsToken)
  let sock: WebSocket
  try { sock = new WebSocket(url) } catch { setTimeout(startBrainSocket, 15000); return }
  sock.onopen = () => useCockpit.getState().set({ vpsLink: true })
  sock.onmessage = (e) => { try { deliver(JSON.parse(e.data)) } catch {} }
  sock.onclose = () => { useCockpit.getState().set({ vpsLink: false }); setTimeout(startBrainSocket, 15000) }
  sock.onerror = () => sock.close()
}
