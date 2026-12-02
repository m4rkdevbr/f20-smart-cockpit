// Testes do driver ELM327 com respostas no formato real dos adaptadores. Rode: npx --yes tsx scripts/test-elm.ts
import { ElmSession, decodeDtc, parseDtcs, parsePid } from '../src/lib/obd/elm'
import type { Transport } from '../src/lib/obd/transport'
import type { Telemetry } from '../src/types'

let fails = 0
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fails++
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : `  → recebido ${JSON.stringify(got)}, esperado ${JSON.stringify(want)}`}`)
}

// ── parser de PIDs ──
eq('rpm com espaços', parsePid('41 0C 1A F8', 1, 0x0c), [0x1a, 0xf8])
eq('rpm sem espaços (ATS0)', parsePid('410C1AF8', 1, 0x0c), [0x1a, 0xf8])
eq('1ª consulta com SEARCHING...', parsePid('SEARCHING...\r4100BE3FA813', 1, 0x00), [0xbe, 0x3f, 0xa8, 0x13])
eq('duas ECUs respondendo', parsePid('410D3C\r410D3C', 1, 0x0d), [0x3c])
eq('eco ligado (ATE1)', parsePid('010D\r410D3C', 1, 0x0d), [0x3c])
eq('NO DATA', parsePid('NO DATA', 1, 0x5c), null)
eq('resposta de outro PID', parsePid('410C1AF8', 1, 0x0d), null)
// ── falhas ──
eq('decode P0171', decodeDtc(0x01, 0x71), 'P0171')
eq('decode C1234', decodeDtc(0x52, 0x34), 'C1234')
eq('decode U0100', decodeDtc(0xc1, 0x00), 'U0100')
eq('modo 03 CAN (com contagem)', parseDtcs('43 02 01 71 03 00', 3), ['P0171', 'P0300'])
eq('modo 03 ISO (sem contagem)', parseDtcs('43 01 71 03 00 00 00', 3), ['P0171', 'P0300'])
eq('modo 03 sem falhas', parseDtcs('4300', 3), [])
eq('modo 07 NO DATA', parseDtcs('NO DATA', 7), [])

// ── sessão completa contra um carro fictício (rpm 2000, 60 km/h, 90 °C, tanque 50%, 14,1 V, uma falha) ──
const car: Record<string, string> = {
  ATZ: 'ELM327 v1.5', ATRV: '14.1V', ATDPN: 'A6',
  '0100': 'SEARCHING...\r4100BE3FA813', '0120': '412080022001', '0140': '414054000010',
  '010C': '410C1F40', '010D': '410D3C', '010B': '410B6E', '0105': '41057A', '015C': 'NO DATA', '012F': '412F80', '0146': '41463C',
  '0133': '413359', '0106': '410681', '0107': '41078A', '0144': '41448000', '010E': '410E5C', '0110': '41100190',
  '03': '43 01 01 71', '07': '4700',
}
const fake: Transport = { label: 'carro fictício', send: async (c) => car[c] ?? (c.startsWith('AT') ? 'OK' : 'NO DATA'), close: async () => {} }
const frames: Telemetry[] = []
const statuses: string[] = []
const s = new ElmSession(fake, { onData: (t) => frames.push(t), onLog: () => {}, onStatus: (st, m) => statuses.push(`${st}: ${m}`) })
await s.start()
await new Promise((r) => setTimeout(r, 400))
const dtcs = await s.scanDtcs()
await s.stop()
const t = frames[frames.length - 1]
eq('status ficou "live"', statuses.some((x) => x.startsWith('live')), true)
eq('rpm', t.rpm, 2000)
eq('velocidade', t.speed, 60)
eq('arrefecimento', t.coolant, 82)
eq('óleo sem PID → marcado como sem leitura', t.unknown?.includes('oilTemp'), true)
eq('nível de óleo/CBS/portas não inventados', [t.oilLevelPct, t.cbs.length, t.unknown?.includes('doors')], [null, 0, true])
eq('tanque %', Math.round(t.fuelPct), 50)
eq('turbo bar', +t.boostBar.toFixed(2), 0.21)
eq('tensão (ATRV)', t.battery, 14.1)
eq('ignição ligada', t.ignition, true)
eq('marcha estimada', `${t.gear}${t.gearNum}`, 'D' + (1 + [4.714, 3.143, 2.106, 1.667, 1.285, 1.0, 0.839, 0.667].reduce((b, r, i, a) => (Math.abs(r - 2000 / ((60 / 3.6 / 1.95) * 60 * 3.15)) < Math.abs(a[b] - 2000 / ((60 / 3.6 / 1.95) * 60 * 3.15)) ? i : b), 0)))
eq('AFR (lambda 1.0)', +t.afr.toFixed(1), 14.7)
eq('falha lida com dica', dtcs.map((d) => `${d.code}:${d.status}:${d.desc.slice(0, 13)}`), ['P0171:confirmado:Mistura pobre'])
console.log(`\n${frames.length} quadros de telemetria em 0,4 s · ${fails ? fails + ' FALHA(S)' : 'tudo OK'}`)
process.exit(fails ? 1 : 0)
