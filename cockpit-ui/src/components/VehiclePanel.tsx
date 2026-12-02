// "OEM iDrive Rescue": o que a multimídia original mostrava (óleo eletrônico, CBS, Check Control) + diagnóstico preditivo.
import { BatteryCharging, Droplets, Fuel, Gauge, ScanLine, Timer, Trash2, Wrench } from 'lucide-react'
import { isParked, useCockpit } from '../lib/store'
import { sendObd } from '../lib/telemetry'
import { resetDyno } from '../lib/dyno'
import { known, type Telemetry } from '../types'
import { VehicleStage } from './VehicleStage'


function Card({ title, Icon, children, tone = 'sky' }: { title: string; Icon: any; children: React.ReactNode; tone?: string }) {
  return (
    <div className="glass p-3">
      <div className={`mb-2 flex items-center gap-1.5 truncate text-[10px] font-semibold uppercase tracking-[0.16em] text-${tone}-300`}><Icon className="h-3.5 w-3.5 shrink-0" />{title}</div>
      <div className="space-y-0.5">{children}</div>
    </div>
  )
}
const Row = ({ k, v, warn }: { k: string; v: React.ReactNode; warn?: boolean }) => (
  <div className="flex items-baseline justify-between gap-2 whitespace-nowrap text-[12px]">
    <span className="truncate text-white/50">{k}</span>
    <span className={`font-display text-[15px] font-semibold tabular-nums ${warn ? 'text-red-400' : 'text-white'}`}>{v}</span>
  </div>
)

export function VehiclePanel() {
  const t = useCockpit((s) => s.telemetry)
  const dyno = useCockpit((s) => s.dyno)
  const parked = isParked(t)
  const fuelQuality = Math.abs(t.ltft) > 10 || t.knockRetard >= 3 ? 'Suspeita' : Math.abs(t.ltft) > 6 ? 'Atenção' : 'Normal'
  return (
    <div className="flex h-full flex-col gap-2.5 overflow-hidden">
      <div className="grid shrink-0 auto-rows-min grid-cols-3 gap-2">
        <Card title="Óleo" Icon={Droplets}>
          <Row k="Nível" v={t.oilLevelPct == null ? 'n/d' : `${t.oilLevelPct.toFixed(0)}%`} warn={t.oilLevelPct != null && t.oilLevelPct < 25} />
          <Row k="Temperatura" v={known(t, 'oilTemp') ? `${t.oilTemp.toFixed(0)} °C` : 'Sem leitura'} />
          <Row k="Arrefecimento" v={`${t.coolant.toFixed(0)} °C`} warn={t.coolant >= 110} />
        </Card>
        <Card title="Bateria AGM" Icon={BatteryCharging} tone="emerald">
          <Row k="Tensão" v={`${t.battery.toFixed(2)} V`} warn={t.battery < 12.2} />
          <Row k="Partida (mín.)" v={t.crank ? `${t.crank.minV.toFixed(2)} V` : '—'} />
          <Row k="Saúde estimada" v={t.crank ? `${t.crank.health}%` : '—'} warn={!!t.crank && t.crank.health < 60} />
        </Card>
        <Card title="Mistura" Icon={Fuel} tone="amber">
          <Row k="AFR" v={t.afr.toFixed(1)} />
          <Row k="STFT / LTFT" v={`${t.stft.toFixed(1)} / ${t.ltft.toFixed(1)} %`} warn={Math.abs(t.ltft) > 10} />
          <Row k="Ponto / Knock" v={`${t.timingAdv.toFixed(0)}° / ${t.knockRetard.toFixed(1)}°`} warn={t.knockRetard >= 3} />
          <Row k="Qualidade" v={fuelQuality} warn={fuelQuality === 'Suspeita'} />
        </Card>
        <Card title="Dyno virtual" Icon={Timer} tone="red">
          <Row k="0–100 últ." v={dyno.last0100 ? `${dyno.last0100.toFixed(2)} s` : dyno.running ? 'medindo…' : '—'} />
          <Row k="0–100 melhor" v={dyno.best0100 ? `${dyno.best0100.toFixed(2)} s` : '—'} />
          <Row k="Pico roda" v={`${dyno.peakWhp.toFixed(0)} whp`} />
          <button data-knob onClick={resetDyno} className="mt-1 text-xs text-cockpit-mute underline">zerar</button>
        </Card>
        <Card title="Serviço (CBS)" Icon={Wrench} tone="violet">
          {!known(t, 'cbs') && <div className="text-[11px] text-white/45">Sem leitura: o CBS fica na central do painel BMW (próxima etapa).</div>}
          {t.cbs.map((c) => (
            <Row key={c.item} k={c.item.replace('Pastilhas', 'Pastilha').replace(' dianteiras', ' diant.').replace(' traseiras', ' tras.').replace('Inspeção veicular', 'Inspeção')} v={c.km != null ? `${c.km.toLocaleString('pt-BR')} km` : `${c.months} meses`} warn={c.status !== 'ok'} />
          ))}
        </Card>
        <Card title="Falhas" Icon={Gauge} tone="rose">
          {t.dtcs.length === 0 ? <div className="text-[12px] text-emerald-300">Nenhuma falha registrada.</div> : t.dtcs.slice(0, 2).map((d) => (
            <div key={d.code} className="text-[11px] leading-tight"><span className="font-display text-amber-300">{d.code}</span> <span className="text-white/45">{d.module}</span><div className="line-clamp-1 text-white/75">{d.desc}</div></div>
          ))}
          <div className="mt-1.5 flex gap-1.5">
            <button data-knob onClick={() => sendObd({ cmd: 'scan_dtc' })} className="flex items-center gap-1 rounded-lg bg-sky-600/30 px-2 py-1 text-[11px]"><ScanLine className="h-3.5 w-3.5" />Varrer</button>
            <button data-knob disabled={!parked} onClick={() => sendObd({ cmd: 'clear_dtc' })} className="flex items-center gap-1 rounded-lg bg-red-600/20 px-2 py-1 text-[11px] disabled:opacity-30"><Trash2 className="h-3.5 w-3.5" />Limpar</button>
          </div>
        </Card>
      </div>
      <div className="flex min-h-[250px] flex-1 flex-col"><VehicleStage t={t} /></div>
    </div>
  )
}
