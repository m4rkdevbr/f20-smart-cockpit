// Driver ELM327 (SAE J1979, modo 01/03/04/07) para o BMW 116i N13, rodando no próprio tablet.
// Lê os PIDs suportados pelo carro, faz polling rápido (velocidade/rpm/turbo) e lento (temperaturas, tanque, mistura),
// e deriva: marcha (relação rpm/velocidade do ZF 8HP), ignição, saúde da bateria na partida, consumo e autonomia.
import type { Dtc, Telemetry } from '../../types'
import { initialTelemetry } from '../sim'
import type { Transport } from './transport'

const RATIOS = [4.714, 3.143, 2.106, 1.667, 1.285, 1.0, 0.839, 0.667]
const FINAL = 3.15, TIRE_M = 1.95, TANK_L = 52
const hex2 = (n: number) => n.toString(16).toUpperCase().padStart(2, '0')
// respostas sem dado útil ("SEARCHING..." e "BUS INIT" vêm ANTES dos dados na 1ª consulta e não são erro)
const BAD = /NO DATA|STOPPED|UNABLE TO CONNECT|CAN ERROR|BUFFER FULL|^\?$/i

export function decodeDtc(b1: number, b2: number): string {
  return 'PCBU'[b1 >> 6] + ((b1 >> 4) & 3) + (b1 & 0x0f).toString(16).toUpperCase() + hex2(b2)
}

/** Extrai os bytes de dados da resposta a um PID (ignora eco, linhas de outras ECUs e espaços). */
export function parsePid(resp: string, mode: number, pid: number): number[] | null {
  if (!resp) return null
  const head = hex2(0x40 + mode) + hex2(pid)
  for (const raw of resp.split(/[\r\n]+/)) {
    const line = raw.replace(/\s/g, '').toUpperCase()
    const i = line.indexOf(head)
    if (i >= 0) {
      const data = line.slice(i + 4)
      const bytes: number[] = []
      for (let k = 0; k + 1 < data.length; k += 2) bytes.push(parseInt(data.slice(k, k + 2), 16))
      return bytes.length ? bytes : null
    }
  }
  return null
}

export function parseDtcs(resp: string, mode: 3 | 7): string[] {
  if (!resp || (BAD.test(resp) && !resp.includes(hex2(0x40 + mode)))) return []
  const head = hex2(0x40 + mode)
  const codes: string[] = []
  for (const raw of resp.split(/[\r\n]+/)) {
    let line = raw.replace(/\s/g, '').toUpperCase()
    const i = line.indexOf(head)
    if (i < 0) continue
    line = line.slice(i + 2)
    if ((line.length / 2) % 2 === 1) line = line.slice(2) // CAN: primeiro byte = quantidade de códigos
    for (let k = 0; k + 3 < line.length; k += 4) {
      const b1 = parseInt(line.slice(k, k + 2), 16), b2 = parseInt(line.slice(k + 2, k + 4), 16)
      if (b1 || b2) codes.push(decodeDtc(b1, b2))
    }
  }
  return [...new Set(codes)]
}

const DTC_HINTS: Record<string, string> = {
  P0171: 'Mistura pobre (banco 1): vácuo, injetores, sonda ou bomba de combustível',
  P0300: 'Falha de ignição aleatória: bobinas, velas ou injetores',
  P0301: 'Falha de ignição cilindro 1', P0302: 'Falha de ignição cilindro 2', P0303: 'Falha de ignição cilindro 3', P0304: 'Falha de ignição cilindro 4',
  P0011: 'VANOS admissão: comando adiantado além do previsto', P0014: 'VANOS escape: comando fora do previsto',
  P0420: 'Eficiência do catalisador abaixo do limite', P0128: 'Termostato: motor demorando a aquecer',
  P0234: 'Sobrepressão do turbo', P0299: 'Pressão do turbo abaixo do esperado', P0562: 'Tensão do sistema baixa',
}

export interface ElmEvents {
  onData: (t: Telemetry) => void
  onLog: (line: string) => void
  onStatus: (status: 'connecting' | 'live' | 'error', message: string) => void
}

export class ElmSession {
  private supported = new Set<number>()
  private running = false
  // Nada de valores do simulador: o que o OBD padrão não lê fica marcado como desconhecido
  private t: Telemetry = {
    ...initialTelemetry(), source: 'elm', ignition: false, rpm: 0, speed: 0, crank: null, oilLevelPct: null, cbs: [], dtcs: [],
    odo: 0, lights: false, doors: { fl: false, fr: false, rl: false, rr: false, trunk: false },
    unknown: ['oilLevel', 'cbs', 'doors', 'lights', 'odo'],
  }
  private volts: { ts: number; v: number }[] = []
  private wasRunning = false
  private stoppedSince = Date.now()
  private lastTs = 0
  private dist = 0
  private fuelUsed = 0
  private baro = 89
  private tick = 0
  protocol = ''

  constructor(private tx: Transport, private ev: ElmEvents) {}

  private async cmd(c: string, timeout = 1500) {
    const r = await this.tx.send(c, timeout)
    this.ev.onLog(`> ${c}  ${r.replace(/[\r\n]+/g, ' | ').slice(0, 90)}`)
    return r
  }

  private async pid(n: number, timeout = 1200): Promise<number[] | null> {
    if (!this.supported.has(n)) return null
    return parsePid(await this.cmd('01' + hex2(n), timeout), 1, n)
  }

  async start() {
    this.ev.onStatus('connecting', `Inicializando ${this.tx.label}…`)
    for (const c of ['ATZ', 'ATE0', 'ATL0', 'ATS0', 'ATH0', 'ATAT1', 'ATST64', 'ATSP0']) await this.cmd(c, c === 'ATZ' ? 3500 : 1500)
    // 1ª consulta com tempo longo: o ELM procura o protocolo do carro (o F20 usa CAN 11 bits / 500 kbps)
    const r = await this.cmd('0100', 8000)
    const b = parsePid(r, 1, 0)
    if (!b) throw new Error(`O carro não respondeu ("${r.slice(0, 40)}"). Ligue a ignição e tente de novo.`)
    this.addSupported(0, b)
    for (const base of [0x20, 0x40]) {
      if (!this.supported.has(base)) break
      const bb = await this.pid(base, 3000)
      if (bb) this.addSupported(base, bb); else break
    }
    if (!this.supported.has(0x5c)) this.t.unknown = [...(this.t.unknown || []), 'oilTemp'] // N13: óleo só via central BMW
    this.protocol = (await this.cmd('ATDPN')).trim()
    this.ev.onLog(`PIDs suportados: ${[...this.supported].sort((a, b) => a - b).map(hex2).join(' ')}`)
    this.running = true
    this.ev.onStatus('live', `${this.tx.label} · protocolo ${this.protocol} · ${this.supported.size} PIDs`)
    this.loop()
  }

  private addSupported(base: number, bytes: number[]) {
    for (let i = 0; i < 32; i++) if ((bytes[i >> 3] >> (7 - (i & 7))) & 1) this.supported.add(base + i + 1)
  }

  async stop() { this.running = false; await this.tx.close().catch(() => {}) }

  private async loop() {
    while (this.running) {
      try {
        await this.poll()
        await new Promise((r) => setTimeout(r, 20)) // folga para a UI
        this.ev.onData({ ...this.t, doors: { ...this.t.doors }, dtcs: [...this.t.dtcs], ts: Date.now() })
      } catch (e: any) {
        this.running = false
        this.ev.onStatus('error', e?.message || 'Conexão perdida')
        return
      }
    }
  }

  private async poll() {
    const t = this.t, now = Date.now(), slow = this.tick % 8 === 0
    this.tick++
    const rpm = await this.pid(0x0c), spd = await this.pid(0x0d), map = await this.pid(0x0b)
    if (rpm) t.rpm = (rpm[0] * 256 + rpm[1]) / 4
    if (spd) {
      if (this.lastTs) this.dist += (spd[0] / 3600) * ((now - this.lastTs) / 1000)
      t.speed = spd[0]
    }
    if (map) t.boostBar = (map[0] - this.baro) / 100
    // tensão: a cada ciclo com o motor parado (para pegar a queda na partida); a cada 4 com ele girando
    if (t.rpm < 400 || this.tick % 4 === 0) {
      const rv = await this.cmd('ATRV', 800)
      const v = parseFloat(rv.replace(/[^0-9.]/g, ''))
      if (v > 5 && v < 18) { t.battery = v; this.volts.push({ ts: now, v }); this.volts = this.volts.filter((x) => now - x.ts < 5000) }
    }
    const maf = this.supported.has(0x10) ? await this.pid(0x10) : null
    if (maf) {
      const gps = (maf[0] * 256 + maf[1]) / 100
      const lph = (gps * 3600) / (14.7 * 745) // g/s de ar → L/h de gasolina (estequiométrico)
      if (this.lastTs) this.fuelUsed += (lph / 3600) * ((now - this.lastTs) / 1000)
      t.instConsumption = t.speed > 5 ? (lph / t.speed) * 100 : 0
      if (this.dist > 2) t.avgConsumption = (this.fuelUsed / this.dist) * 100
    }
    if (slow) {
      const cool = await this.pid(0x05), oil = await this.pid(0x5c), fuel = await this.pid(0x2f), amb = await this.pid(0x46)
      const baro = await this.pid(0x33), st = await this.pid(0x06), lt = await this.pid(0x07), lam = await this.pid(0x44), adv = await this.pid(0x0e)
      if (cool) t.coolant = cool[0] - 40
      // óleo: vale a resposta real (há carros que anunciam o PID 5C e respondem NO DATA)
      const unk = new Set(t.unknown || [])
      if (oil) { t.oilTemp = oil[0] - 40; unk.delete('oilTemp') } else unk.add('oilTemp')
      t.unknown = [...unk]
      if (fuel) { t.fuelPct = (fuel[0] * 100) / 255; t.fuelL = (t.fuelPct / 100) * TANK_L }
      if (amb) t.outsideTemp = amb[0] - 40
      if (baro) this.baro = baro[0]
      if (st) t.stft = ((st[0] - 128) * 100) / 128
      if (lt) t.ltft = ((lt[0] - 128) * 100) / 128
      if (lam) t.afr = ((lam[0] * 256 + lam[1]) / 32768) * 14.7
      if (adv) t.timingAdv = adv[0] / 2 - 64
      t.rangeKm = (t.fuelL / Math.max(5, Math.min(14, t.avgConsumption))) * 100
    }
    // ignição e partida
    const running = t.rpm > 400
    if (running && !this.wasRunning) {
      const win = this.volts.filter((x) => now - x.ts < 4000).map((x) => x.v)
      if (win.length) {
        const minV = Math.min(...win)
        t.crank = { minV, health: Math.max(0, Math.min(100, Math.round(((minV - 9) / (10.8 - 9)) * 100))), ts: now }
        this.ev.onLog(`Partida: tensão mínima ${minV.toFixed(2)} V → saúde estimada ${t.crank.health}%`)
      }
    }
    this.wasRunning = running
    t.ignition = running || t.battery >= 12.9
    // marcha estimada pela relação rpm/velocidade (o OBD padrão não informa a posição do câmbio)
    if (t.speed < 1) {
      if (now - this.stoppedSince > 5000) { t.gear = 'P'; t.gearNum = 0 }
    } else {
      this.stoppedSince = now
      const wheel = (t.speed / 3.6 / TIRE_M) * 60 * FINAL
      const ratio = wheel ? t.rpm / wheel : 0
      t.gear = 'D'
      t.gearNum = RATIOS.reduce((best, r, i) => (Math.abs(r - ratio) < Math.abs(RATIOS[best] - ratio) ? i : best), 0) + 1
    }
    t.trip = this.dist
    this.lastTs = now
  }

  /** Lê códigos confirmados (modo 03) e pendentes (modo 07). */
  async scanDtcs(): Promise<Dtc[]> {
    const conf = parseDtcs(await this.cmd('03', 5000), 3)
    const pend = parseDtcs(await this.cmd('07', 5000), 7).filter((c) => !conf.includes(c))
    const mk = (code: string, status: Dtc['status']): Dtc => ({ code, module: 'DME', status, desc: DTC_HINTS[code] || 'Consulte a descrição no ISTA/BimmerLink' })
    this.t.dtcs = [...conf.map((c) => mk(c, 'confirmado')), ...pend.map((c) => mk(c, 'pendente'))]
    return this.t.dtcs
  }

  async clearDtcs() {
    if (this.t.speed > 0) throw new Error('Só é possível apagar com o carro parado')
    await this.cmd('04', 5000)
    this.t.dtcs = []
  }
}
