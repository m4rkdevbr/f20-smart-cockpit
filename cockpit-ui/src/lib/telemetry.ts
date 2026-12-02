// Link de telemetria, em ordem de prioridade:
//   1) adaptador OBD2 direto no tablet (app Android: Bluetooth/Wi-Fi via driver ELM327 em ./obd)
//   2) WebSocket com o daemon OBD (Raspberry Pi no carro)
//   3) simulador do navegador (quando nada acima está disponível)
import type { Telemetry } from '../types'
import { config } from './config'
import { createSim } from './sim'
import { useCockpit } from './store'
import { runGuardian } from './guardian'
import { updateDyno } from './dyno'
import { onIgnitionChange, trackTrip } from './routines'
import { ElmSession } from './obd/elm'
import { ObdLink, mockTransport, nativeObdAvailable, nativeTransport, type Transport } from './obd/transport'

let ws: WebSocket | null = null
const sim = createSim()
let simTimer: ReturnType<typeof setInterval> | null = null
let lastIgnition: boolean | null = null
let guardianTick = 0
let elm: ElmSession | null = null
let elmLive = false
let reconnectTimer: ReturnType<typeof setTimeout> | null = null

export type ObdTarget = { kind: 'bt'; address: string; name: string } | { kind: 'wifi'; host: string; port: number } | { kind: 'mock' }
const SAVED = 'obd.target'

function onTelemetry(t: Telemetry) {
  const st = useCockpit.getState()
  st.setTelemetry(t)
  updateDyno(t)
  trackTrip(t)
  if (lastIgnition !== null && lastIgnition !== t.ignition) onIgnitionChange(t.ignition, t)
  lastIgnition = t.ignition
  if (++guardianTick % 5 === 0) runGuardian(t)
}

function startSim() {
  if (simTimer || elmLive) return
  let last = performance.now()
  simTimer = setInterval(() => {
    const now = performance.now()
    onTelemetry(sim.step((now - last) / 1000))
    last = now
  }, 100)
}
function stopSim() { if (simTimer) { clearInterval(simTimer); simTimer = null } }

function connectWs() {
  try { ws = new WebSocket(config.telemetryUrl) } catch { setTimeout(connectWs, 5000); return }
  const sock = ws
  const timeout = setTimeout(() => sock.readyState !== WebSocket.OPEN && sock.close(), 3500)
  sock.onopen = () => { clearTimeout(timeout); if (!elmLive) { stopSim(); useCockpit.getState().set({ obdLink: true }) } }
  sock.onmessage = (e) => {
    if (elmLive) return // o adaptador direto no tablet tem prioridade
    try {
      const m = JSON.parse(e.data)
      if (m.type === 'telemetry') onTelemetry(m.data)
      else if (m.type === 'event') useCockpit.getState().pushAlert(m.data)
      else if (m.type === 'command_result' && m.data?.error)
        useCockpit.getState().pushAlert({ id: 'obd-cmd', level: 'warn', title: 'OBD', message: m.data.error })
    } catch { /* ignora frame inválido */ }
  }
  sock.onclose = () => {
    clearTimeout(timeout)
    if (!elmLive) { useCockpit.getState().set({ obdLink: false }); startSim() }
    setTimeout(connectWs, 5000)
  }
  sock.onerror = () => sock.close()
}

// ───────── Adaptador OBD2 direto (ELM327) ─────────
function setObd(p: Partial<ReturnType<typeof useCockpit.getState>['obd']>) {
  const st = useCockpit.getState()
  st.set({ obd: { ...st.obd, ...p } })
}
function log(line: string) {
  const st = useCockpit.getState()
  st.set({ obd: { ...st.obd, log: [...st.obd.log, `${new Date().toLocaleTimeString('pt-BR')}  ${line}`].slice(-80) } })
}

export function savedObdTarget(): ObdTarget | null {
  try { return JSON.parse(localStorage.getItem(SAVED) || 'null') } catch { return null }
}

export async function connectObd(target: ObdTarget, remember = true) {
  if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null }
  await disconnectObd(false)
  const label = target.kind === 'bt' ? target.name : target.kind === 'wifi' ? `Wi-Fi ${target.host}:${target.port}` : 'ELM simulado'
  setObd({ status: 'connecting', message: `Conectando em ${label}…`, label })
  log(`Conectando: ${label}`)
  try {
    let tx: Transport
    if (target.kind === 'mock') tx = mockTransport()
    else {
      if (!nativeObdAvailable) throw new Error('Bluetooth/Wi-Fi OBD só no app Android')
      if (target.kind === 'bt') await ObdLink.connectBluetooth({ address: target.address })
      else await ObdLink.connectTcp({ host: target.host, port: target.port })
      tx = nativeTransport(label)
    }
    if (remember) try { localStorage.setItem(SAVED, JSON.stringify(target)) } catch {}
    const session = new ElmSession(tx, {
      onData: (t) => onTelemetry(t),
      onLog: log,
      onStatus: (status, message) => {
        setObd({ status, message })
        if (status === 'live') { elmLive = true; stopSim(); useCockpit.getState().set({ obdLink: true }) }
        if (status === 'error') { log(`Erro: ${message}`); dropToFallback(); scheduleReconnect(target) }
      },
    })
    elm = session
    await session.start()
  } catch (e: any) {
    const msg = e?.message || String(e)
    log(`Falhou: ${msg}`)
    setObd({ status: 'error', message: msg })
    dropToFallback()
    scheduleReconnect(target)
  }
}

function dropToFallback() {
  elmLive = false
  elm = null
  useCockpit.getState().set({ obdLink: !!ws && ws.readyState === WebSocket.OPEN })
  startSim()
}

function scheduleReconnect(target: ObdTarget) {
  if (target.kind === 'mock' || !savedObdTarget()) return
  setObd({ message: useCockpit.getState().obd.message + ' · nova tentativa em 15 s' })
  reconnectTimer = setTimeout(() => connectObd(target, false), 15000)
}

export async function disconnectObd(forget = true) {
  if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null }
  if (forget) try { localStorage.removeItem(SAVED) } catch {}
  const s = elm
  elm = null
  if (s) await s.stop()
  if (forget) { setObd({ status: 'off', message: 'Desconectado', label: '' }); log('Desconectado') }
  dropToFallback()
}

export function startTelemetry() {
  startSim()
  connectWs()
  const saved = savedObdTarget()
  if (saved && (saved.kind === 'mock' || nativeObdAvailable)) setTimeout(() => connectObd(saved, false), 1500) // reconecta ao abrir o app
}

/** Comandos de diagnóstico: vão para o adaptador direto, senão para o daemon, senão para o simulador. */
export function sendObd(cmd: { cmd: string; [k: string]: any }) {
  const st = useCockpit.getState()
  if (elm && elmLive) {
    const run = cmd.cmd === 'scan_dtc' ? elm.scanDtcs() : cmd.cmd === 'clear_dtc' ? elm.clearDtcs() : null
    run?.then(() => st.pushAlert({ id: 'obd-cmd', level: 'info', title: 'OBD', message: cmd.cmd === 'scan_dtc' ? 'Varredura concluída.' : 'Falhas apagadas.' }))
      .catch((e) => st.pushAlert({ id: 'obd-cmd', level: 'warn', title: 'OBD', message: e?.message || 'Falhou' }))
    return
  }
  if (ws && ws.readyState === WebSocket.OPEN) { ws.send(JSON.stringify(cmd)); return }
  sim.command(cmd)
}
