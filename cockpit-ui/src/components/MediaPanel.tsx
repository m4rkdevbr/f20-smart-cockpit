// Busca do YouTube. O vídeo em si é desenhado pelo PersistentPlayer sobre o quadro [data-yt-slot],
// por isso continua tocando ao trocar de tela (e aparece também na tela Início).
import { useEffect, useState } from 'react'
import { PlaySquare, Search } from 'lucide-react'
import { useCockpit } from '../lib/store'
import { searchYouTube, type Video } from '../lib/youtube'
const IDEIAS = ['Podcast de tecnologia', 'Notícias de hoje', 'Música para dirigir', 'BMW F20 116i']

export function MediaPanel() {
  const ytReq = useCockpit((s) => s.youtube)
  const yt = useCockpit((s) => s.yt)
  const set = useCockpit((s) => s.set)
  const [q, setQ] = useState('')
  const [results, setResults] = useState<Video[]>([])
  const [msg, setMsg] = useState('')

  const play = (v: Video) => set({ yt: { id: v.id, title: v.title, channel: v.channel, thumb: v.thumb } })

  const search = async (query: string, autoplay = false) => {
    if (!query) return
    setQ(query)
    setMsg('Buscando…')
    try {
      const results = await searchYouTube(query)
      setResults(results)
      setMsg(results.length ? '' : 'Nada encontrado.')
      if (autoplay && results[0]) play(results[0])
    } catch { setMsg('Busca indisponível: sem internet (ou, no iPad, falta YOUTUBE_API_KEY na VPS).') }
  }

  useEffect(() => {
    if (ytReq.videoId) set({ yt: { id: ytReq.videoId, title: ytReq.query || 'Vídeo', channel: '' } })
    else if (ytReq.query) search(ytReq.query, true)
  }, [ytReq.nonce])

  return (
    <div className="flex h-full flex-col gap-2">
      <div data-yt-slot={yt ? '' : undefined} className={`relative aspect-video w-full shrink-0 rounded-2xl ${yt ? '' : 'glass flex flex-col items-center justify-center text-white/45'}`}>
        {!yt && <><PlaySquare className="mb-2 h-10 w-10 text-red-400" /><span className="text-sm">Busque abaixo ou peça por voz: “toca um vídeo de…”</span></>}
      </div>
      {yt && <div className="truncate px-1 text-sm"><span className="text-red-400">▶</span> <span className="font-semibold">{yt.title}</span> <span className="text-white/45">· {yt.channel}</span></div>}
      <div className="flex items-center gap-2">
        <form onSubmit={(e) => { e.preventDefault(); search(q) }} className="glass-strong pill flex flex-1 overflow-hidden">
          <input data-knob value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar no YouTube" className="w-full bg-transparent px-4 py-2 text-sm outline-none" />
          <button data-knob className="px-3"><Search className="h-4 w-4" /></button>
        </form>
        {msg && <span className="max-w-[45%] truncate text-[11px] text-white/45">{msg}</span>}
      </div>
      {!results.length && <div className="flex flex-wrap gap-1.5">{IDEIAS.map((i) => <button key={i} data-knob onClick={() => search(i)} className="chip hover:!text-white">{i}</button>)}</div>}
      <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-2 gap-1.5 overflow-y-auto">
        {results.map((v) => (
          <button key={v.id} data-knob onClick={() => play(v)} className={`flex gap-2 rounded-xl p-1.5 text-left transition-colors ${v.id === yt?.id ? 'bg-white/10 ring-1 ring-red-500/40' : 'hover:bg-white/5'}`}>
            <img src={v.thumb} alt="" className="h-11 w-[72px] shrink-0 rounded-lg object-cover" />
            <span className="line-clamp-2 text-[11.5px] leading-tight">{v.title}<br /><span className="text-white/45">{v.channel}</span></span>
          </button>
        ))}
      </div>
    </div>
  )
}
