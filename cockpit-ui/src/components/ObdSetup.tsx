// Conexão com o adaptador OBD2: Bluetooth pareado, Wi-Fi ou ELM simulado + log das respostas (diagnóstico no carro).
import { useState } from 'react'
import { Bluetooth, Bug, Cpu, Plug, RefreshCw, Unplug, Wifi } from 'lucide-react'
import { useCockpit } from '../lib/store'
import { ObdLink, nativeObdAvailable } from '../lib/obd/transport'
import { connectObd, disconnectObd, savedObdTarget } from '../lib/telemetry'

export function ObdSetup() {
  const obd = useCockpit((s) => s.obd)
  const [devices, setDevices] = useState<{ name: string; address: string }[] | null>(null)
  const [err, setErr] = useState('')
  const [host, setHost] = useState('192.168.0.10')
  const [port, setPort] = useState('35000')
  const [showLog, setShowLog] = useState(false)
  const saved = savedObdTarget()

  const scan = async () => {
    setErr('')
    try { setDevices((await ObdLink.listPaired()).devices) } catch (e: any) { setErr(e?.message || 'Falha ao listar') }
  }
  const tone = { live: 'text-emerald-300', connecting: 'text-sky-300', error: 'text-red-300', off: 'text-white/50' }[obd.status]
  const looksObd = (n: string) => /obd|elm|vlink|v-link|obdlink|icar|vgate|konnwei|veepeak|carista/i.test(n)

  return (
    <div className="mb-5 rounded-2xl bg-white/[.04] p-4">
      <div className="mb-2 flex items-center justify-between">
        <span className="label">Adaptador OBD2</span>
        <span className={`flex items-center gap-1.5 text-xs font-semibold ${tone}`}>
          <span className={`h-2 w-2 rounded-full ${obd.status === 'live' ? 'bg-emerald-400' : obd.status === 'connecting' ? 'animate-pulse bg-sky-400' : obd.status === 'error' ? 'bg-red-400' : 'bg-white/30'}`} />
          {obd.status === 'live' ? 'Conectado' : obd.status === 'connecting' ? 'Conectando…' : obd.status === 'error' ? 'Erro' : 'Desligado'}
        </span>
      </div>
      <div className="mb-3 text-xs text-white/60">{obd.message}{saved && obd.status !== 'live' ? ` · lembrado: ${saved.kind === 'bt' ? saved.name : saved.kind === 'wifi' ? saved.host : 'simulado'}` : ''}</div>

      <div className="flex flex-wrap gap-2">
        {nativeObdAvailable && <button data-knob onClick={scan} className="chip !py-1.5 hover:!text-white"><Bluetooth className="h-3.5 w-3.5" />Buscar pareados</button>}
        <button data-knob onClick={() => connectObd({ kind: 'mock' })} className="chip !py-1.5 hover:!text-white"><Cpu className="h-3.5 w-3.5" />ELM simulado (teste)</button>
        {obd.status !== 'off' && <button data-knob onClick={() => disconnectObd()} className="chip !py-1.5 !text-red-300"><Unplug className="h-3.5 w-3.5" />Desconectar</button>}
        <button data-knob onClick={() => setShowLog(!showLog)} className="chip !py-1.5 hover:!text-white"><Bug className="h-3.5 w-3.5" />{showLog ? 'Ocultar log' : 'Ver log'}</button>
      </div>

      {!nativeObdAvailable && <div className="mt-2 text-[11px] text-white/40">Bluetooth/Wi-Fi direto só no app Android. No iPad, a telemetria real vem do Raspberry Pi (WebSocket).</div>}
      {err && <div className="mt-2 text-xs text-red-300">{err}</div>}

      {devices && (
        <div className="mt-3 space-y-1.5">
          {devices.length === 0 && <div className="text-xs text-white/50">Nenhum aparelho pareado. Pareie o adaptador em Configurações do Android → Bluetooth (PIN 1234 ou 0000) com a ignição ligada.</div>}
          {[...devices].sort((a, b) => Number(looksObd(b.name)) - Number(looksObd(a.name))).map((d) => (
            <button key={d.address} data-knob onClick={() => connectObd({ kind: 'bt', address: d.address, name: d.name })}
              className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm ${looksObd(d.name) ? 'bg-sky-500/15 ring-1 ring-sky-400/30' : 'bg-white/5'}`}>
              <span className="flex items-center gap-2"><Plug className="h-4 w-4" />{d.name}{looksObd(d.name) && <span className="chip !py-0 !text-[10px] !text-sky-200">OBD</span>}</span>
              <span className="font-mono text-[11px] text-white/40">{d.address}</span>
            </button>
          ))}
        </div>
      )}

      {nativeObdAvailable && (
        <div className="mt-3 rounded-xl bg-black/30 p-3">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-white/80"><Wifi className="h-4 w-4" />Adaptador Wi-Fi</div>
          <ol className="mb-2 list-decimal space-y-0.5 pl-4 text-[11px] text-white/55">
            <li>Toque em <b>Abrir Wi-Fi</b> e entre na rede do adaptador (ex.: “WiFi_OBDII”, senha costuma ser vazia ou 12345678).</li>
            <li>Se o Android avisar “sem internet”, escolha <b>manter conectado</b>. O 4G continua dando internet ao app.</li>
            <li>Volte aqui e toque em <b>Conectar Wi-Fi</b>.</li>
          </ol>
          <div className="flex flex-wrap items-center gap-2">
            <button data-knob onClick={() => ObdLink.openWifiSettings().catch(() => {})} className="chip !py-1.5 hover:!text-white"><Wifi className="h-3.5 w-3.5" />Abrir Wi-Fi</button>
            <input data-knob value={host} onChange={(e) => setHost(e.target.value)} className="w-32 rounded-lg bg-black/40 px-2 py-1 font-mono text-xs outline-none ring-1 ring-white/10" />
            <input data-knob value={port} onChange={(e) => setPort(e.target.value)} className="w-16 rounded-lg bg-black/40 px-2 py-1 font-mono text-xs outline-none ring-1 ring-white/10" />
            <button data-knob onClick={async () => {
              const w = await ObdLink.wifiStatus().catch(() => ({ connected: false }))
              if (!w.connected) { setErr('O tablet não está em nenhuma rede Wi-Fi. Abra o Wi-Fi e entre na rede do adaptador.'); return }
              setErr(''); connectObd({ kind: 'wifi', host, port: parseInt(port) || 35000 })
            }} className="chip !py-1.5 !text-sky-200 hover:!text-white">Conectar Wi-Fi</button>
          </div>
        </div>
      )}

      {showLog && (
        <div className="mt-3 max-h-40 overflow-y-auto rounded-xl bg-black/60 p-2 font-mono text-[10.5px] leading-snug text-emerald-200/90">
          {obd.log.length ? obd.log.slice(-40).map((l, i) => <div key={i} className="whitespace-pre-wrap">{l}</div>) : <div className="text-white/40">Sem mensagens ainda.</div>}
          <button onClick={() => navigator.clipboard?.writeText(obd.log.join('\n'))} className="mt-1 flex items-center gap-1 text-white/50"><RefreshCw className="h-3 w-3" />copiar log</button>
        </div>
      )}
    </div>
  )
}
