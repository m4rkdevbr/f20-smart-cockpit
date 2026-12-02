// Transportes até o adaptador ELM327: nativo (Bluetooth/Wi-Fi via plugin Android) ou simulado (para testar sem carro).
import { Capacitor, registerPlugin } from '@capacitor/core'
import { createSim } from '../sim'

interface ObdLinkPlugin {
  listPaired(): Promise<{ devices: { name: string; address: string }[] }>
  connectBluetooth(o: { address: string }): Promise<void>
  connectTcp(o: { host: string; port: number }): Promise<void>
  send(o: { cmd: string; timeout?: number }): Promise<{ response: string; timedOut: boolean }>
  disconnect(): Promise<void>
  openWifiSettings(): Promise<void>
  wifiStatus(): Promise<{ connected: boolean }>
}
export const ObdLink = registerPlugin<ObdLinkPlugin>('ObdLink')
export const nativeObdAvailable = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'

export interface Transport {
  label: string
  send(cmd: string, timeout?: number): Promise<string>
  close(): Promise<void>
}

export function nativeTransport(label: string): Transport {
  return {
    label,
    send: async (cmd, timeout = 2500) => (await ObdLink.send({ cmd, timeout })).response,
    close: () => ObdLink.disconnect(),
  }
}

/** ELM327 de mentira: responde AT e PIDs a partir do simulador do F20 (mesmos formatos do adaptador real). */
export function mockTransport(): Transport {
  const sim = createSim()
  let last = performance.now()
  const hex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).toUpperCase().padStart(2, '0')
  const word = (n: number) => hex(Math.floor(n / 256)) + hex(n % 256)
  return {
    label: 'ELM simulado',
    async send(cmd) {
      await new Promise((r) => setTimeout(r, 35)) // latência típica de um adaptador Bluetooth
      const now = performance.now()
      const t = sim.step((now - last) / 1000)
      last = now
      const c = cmd.replace(/\s/g, '').toUpperCase()
      if (c === 'ATZ') return 'ELM327 v1.5'
      if (c === 'ATRV') return `${t.battery.toFixed(1)}V`
      if (c === 'ATDPN') return 'A6'
      if (c.startsWith('AT')) return 'OK'
      if (c === '0100') return '4100BE3FA813'
      if (c === '0120') return '412080022001'
      if (c === '0140') return '414054000010'
      if (c === '03') return '43010171' // uma falha de exemplo (P0171) para testar a leitura
      if (c === '07') return '4700'
      if (c === '04') { sim.command({ cmd: 'clear_dtc' }); return '44' }
      const pid = parseInt(c.slice(2, 4), 16)
      const map = 100 + Math.max(-40, t.boostBar * 100) // kPa absoluto (baro ~ 89 em Brasília)
      const v: Record<number, string> = {
        0x0c: word(Math.round(t.rpm * 4)), 0x0d: hex(t.speed), 0x05: hex(t.coolant + 40), 0x0b: hex(map - 11),
        0x33: hex(89), 0x2f: hex((t.fuelPct * 255) / 100), 0x42: word(Math.round(t.battery * 1000)), 0x46: hex(t.outsideTemp + 40),
        0x06: hex(128 + (t.stft * 128) / 100), 0x07: hex(128 + (t.ltft * 128) / 100), 0x44: word(Math.round((t.afr / 14.7) * 32768)),
        0x0e: hex((t.timingAdv + 64) * 2), 0x10: word(Math.round((t.rpm / 900) * 3 * 100)), 0x5c: hex(t.oilTemp + 40),
      }
      return c.startsWith('01') && v[pid] ? `41${c.slice(2, 4)}${v[pid]}` : 'NO DATA'
    },
    async close() {},
  }
}
