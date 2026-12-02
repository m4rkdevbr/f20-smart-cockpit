import { Capacitor } from '@capacitor/core'

const isNative = Capacitor.isNativePlatform()
// Configuração persistida no próprio iPad (localStorage). Pode ser preenchida por URL:
//   https://<host>/?vps=https://brain.seudominio.com&token=XYZ&telemetry=wss://192.168.43.10:8765
const KEYS = ['vpsUrl', 'vpsToken', 'telemetryUrl', 'homeLat', 'homeLng', 'cameraUrl', 'driverName', 'workAddr', 'gymAddr'] as const
// Padrões pessoais vêm de cockpit-ui/.env.local (não vai para o Git) — veja cockpit-ui/.env.example
const ENV = import.meta.env as Record<string, string | undefined>
type Key = (typeof KEYS)[number]

function read(k: Key): string | null {
  try { return localStorage.getItem('cfg.' + k) } catch { return null }
}
function write(k: Key, v: string) {
  try { localStorage.setItem('cfg.' + k, v) } catch { /* modo privado */ }
}

// Importa parâmetros da URL na primeira carga
try {
  const q = new URLSearchParams(location.search)
  const map: Record<string, Key> = { vps: 'vpsUrl', token: 'vpsToken', telemetry: 'telemetryUrl', homeLat: 'homeLat', homeLng: 'homeLng', camera: 'cameraUrl', name: 'driverName' }
  let changed = false
  for (const [p, k] of Object.entries(map)) { const v = q.get(p); if (v) { write(k, v); changed = true } }
  if (changed) history.replaceState(null, '', location.pathname)
} catch { /* ignore */ }

const wsProto = location.protocol === 'https:' ? 'wss' : 'ws'

export const config = {
  // no app Android o padrão é o cérebro na VPS (VITE_VPS_URL); o token é digitado em Configurações e não vai no APK
  get vpsUrl() { return (read('vpsUrl') || (isNative && ENV.VITE_VPS_URL ? ENV.VITE_VPS_URL : 'http://localhost:8000')).replace(/\/$/, '') },
  get vpsToken() { return read('vpsToken') || 'dev-token' },
  get telemetryUrl() { return read('telemetryUrl') || `${wsProto}://${location.hostname || 'localhost'}:8765` },
  get homeLat() { return parseFloat(read('homeLat') || 'NaN') },
  get homeLng() { return parseFloat(read('homeLng') || 'NaN') },
  get cameraUrl() { return read('cameraUrl') || '' },
  get driverName() { return read('driverName') || ENV.VITE_DRIVER_NAME || 'Motorista' },
  get workAddr() { return read('workAddr') || ENV.VITE_WORK_ADDR || '' },
  get gymAddr() { return read('gymAddr') || ENV.VITE_GYM_ADDR || '' },
  all(): Record<Key, string> {
    const o = {} as Record<Key, string>
    for (const k of KEYS) o[k] = read(k) || ''
    return o
  },
  save(values: Partial<Record<Key, string>>) { for (const [k, v] of Object.entries(values)) write(k as Key, v ?? '') },
}
