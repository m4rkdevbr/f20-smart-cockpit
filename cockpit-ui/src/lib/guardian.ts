// Guardião Mecânico N13: regras proativas sobre a telemetria. Fala com o motorista quando necessário.
import type { Alert, Telemetry } from '../types'
import { useCockpit } from './store'
import { speak } from './voice'

const lastFired: Record<string, number> = {}

function rules(t: Telemetry): (Alert & { cooldown: number })[] {
  const out: (Alert & { cooldown: number })[] = []
  if (!t.ignition) return out
  if (t.coolant >= 113)
    out.push({ id: 'coolant-crit', level: 'crit', cooldown: 60e3, speak: true, title: 'Superaquecimento', message: `Líquido de arrefecimento em ${t.coolant.toFixed(0)} graus. Reduza a carga e procure parar com segurança.` })
  else if (t.coolant >= 110)
    out.push({ id: 'coolant-warn', level: 'warn', cooldown: 120e3, speak: true, title: 'Temperatura alta', message: `Arrefecimento em ${t.coolant.toFixed(0)} graus. Fique de olho.` })
  // sem leitura do óleo, usa o arrefecimento (o óleo esquenta depois dele: critério conservador)
  const oilKnown = !t.unknown?.includes('oilTemp'), warm = oilKnown ? t.oilTemp : t.coolant
  if (warm < 75 && t.rpm > 3200)
    out.push({ id: 'cold-rev', level: 'warn', cooldown: 90e3, speak: true, title: 'Motor frio', message: `${oilKnown ? 'Óleo' : 'Motor'} ainda em ${warm.toFixed(0)} graus. Evite passar de 3 mil giros até aquecer.` })
  if (t.rpm > 500 && t.battery < 13.0)
    out.push({ id: 'charging', level: 'warn', cooldown: 300e3, speak: true, title: 'Carga da bateria', message: `Tensão em ${t.battery.toFixed(1)} volts com motor ligado. Possível problema no alternador ou na bateria AGM.` })
  if (t.fuelPct < 12)
    out.push({ id: 'fuel-low', level: 'info', cooldown: 600e3, speak: true, title: 'Combustível na reserva', message: `Autonomia de ${t.rangeKm.toFixed(0)} quilômetros.` })
  if (t.knockRetard >= 3)
    out.push({ id: 'knock', level: 'warn', cooldown: 180e3, speak: true, title: 'Detonação', message: 'A injeção está atrasando o ponto. Pode ser combustível de baixa qualidade.' })
  if (Math.abs(t.ltft) > 10)
    out.push({ id: 'trim', level: 'warn', cooldown: 900e3, speak: true, title: 'Correção de mistura alta', message: `Correção de longo prazo em ${t.ltft.toFixed(1)}%. Verificar vazamento de vácuo, sonda ou combustível.` })
  if (t.crank && t.crank.health < 60 && Date.now() - t.crank.ts < 60e3)
    out.push({ id: 'agm', level: 'warn', cooldown: 3600e3, speak: true, title: 'Bateria AGM fraca', message: `Na partida a tensão caiu para ${t.crank.minV.toFixed(1)} volts. A bateria pode estar no fim.` })
  if (t.dtcs.some((d) => d.status === 'confirmado'))
    out.push({ id: 'dtc', level: 'warn', cooldown: 600e3, speak: true, title: 'Falha registrada na central', message: `${t.dtcs.length} código(s) de falha. Abra o status do veículo.` })
  if (t.speed > 10 && Object.values(t.doors).some(Boolean))
    out.push({ id: 'door', level: 'crit', cooldown: 30e3, speak: true, title: 'Porta aberta', message: 'Há uma porta ou o porta-malas aberto com o carro em movimento.' })
  return out
}

export function runGuardian(t: Telemetry) {
  const now = Date.now()
  for (const a of rules(t)) {
    if (now - (lastFired[a.id] || 0) < a.cooldown) continue
    lastFired[a.id] = now
    useCockpit.getState().pushAlert(a)
    if (a.speak) speak(a.message)
  }
}
