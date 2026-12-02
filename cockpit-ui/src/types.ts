export type Gear = 'P' | 'R' | 'N' | 'D'
export type DriveMode = 'ECO PRO' | 'COMFORT' | 'SPORT'
export type Tab = 'dash' | 'nav' | 'vehicle' | 'media' | 'apps' | 'brain' | 'home' | 'ai'
export type Theme = 'id7' | 'mperf' | 'classic'
export type AiState = 'idle' | 'listening' | 'thinking' | 'speaking'

export interface Dtc { code: string; module: string; desc: string; status: 'confirmado' | 'pendente' }
export interface Cbs { item: string; km?: number; months?: number; status: 'ok' | 'due' | 'overdue' }

export interface Telemetry {
  ts: number
  source: 'browser-sim' | 'sim' | 'elm'
  ignition: boolean
  speed: number
  rpm: number
  gear: Gear
  gearNum: number
  cruise: boolean
  coolant: number
  oilTemp: number
  oilLevelPct: number | null
  boostBar: number
  fuelPct: number
  fuelL: number
  rangeKm: number
  battery: number
  crank: { minV: number; health: number; ts: number } | null
  outsideTemp: number
  odo: number
  trip: number
  instConsumption: number
  avgConsumption: number
  afr: number
  stft: number
  ltft: number
  timingAdv: number
  knockRetard: number
  doors: { fl: boolean; fr: boolean; rl: boolean; rr: boolean; trunk: boolean }
  lights: boolean
  dtcs: Dtc[]
  cbs: Cbs[]
  /** Dados que a fonte NÃO fornece (ex.: OBD padrão não lê portas, CBS, nível de óleo): a UI mostra "Sem leitura" */
  unknown?: UnknownField[]
}

export type UnknownField = 'oilTemp' | 'oilLevel' | 'cbs' | 'doors' | 'lights' | 'odo'
export const known = (t: Telemetry, f: UnknownField) => !t.unknown?.includes(f)

export interface Alert {
  id: string
  level: 'info' | 'warn' | 'crit'
  title: string
  message: string
  speak?: boolean
  ts?: number
}

export interface Action { action: string; payload?: any }
export interface BrainReply { speech?: string; actions?: Action[] }
export interface ChatMsg { role: 'user' | 'ai'; text: string; ts: number }
