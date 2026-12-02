// Busca no YouTube.
//  • App Android: vai direto ao youtube.com pelo HTTP nativo (sem CORS, sem chave de API) e lê o JSON ytInitialData da página.
//  • iPad/PWA: o navegador bloqueia (CORS) → usa a rota da VPS (/api/youtube/search, com YOUTUBE_API_KEY ou Invidious).
import { Capacitor, CapacitorHttp } from '@capacitor/core'
import { api } from './api'

export interface Video { id: string; title: string; channel: string; thumb: string; duration?: string }

function collectVideos(node: any, out: Video[]) {
  if (!node || typeof node !== 'object' || out.length >= 20) return
  // desktop: videoRenderer · mobile: videoWithContextRenderer / compactVideoRenderer
  const v = node.videoRenderer || node.videoWithContextRenderer || node.compactVideoRenderer
  if (v?.videoId && !v.upcomingEventData) {
    const runs = (x: any) => x?.runs?.map((r: any) => r.text).join('') || x?.simpleText || ''
    out.push({
      id: v.videoId,
      title: runs(v.title) || runs(v.headline) || 'Vídeo',
      channel: runs(v.ownerText) || runs(v.longBylineText) || runs(v.shortBylineText),
      thumb: `https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg`,
      duration: v.lengthText?.simpleText,
    })
    return
  }
  for (const k in node) collectVideos(node[k], out)
}

async function searchDirect(q: string): Promise<Video[]> {
  const r = await CapacitorHttp.get({
    url: 'https://www.youtube.com/results',
    params: { search_query: q, hl: 'pt-BR', gl: 'BR' },
    headers: {
      // página de desktop: formato estável (videoRenderer em JSON puro)
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
      'Accept-Language': 'pt-BR,pt;q=0.9',
      Cookie: 'CONSENT=YES+1; SOCS=CAI',
    },
    responseType: 'text',
  })
  const out: Video[] = []
  collectVideos(extractInitialData(String(r.data || '')), out)
  return out
}

/** Lê `var ytInitialData = …` da página. Desktop: objeto JSON direto. Mobile: string JS com escapes '\x7b\x22…'. */
export function extractInitialData(html: string): any {
  const i = html.indexOf('ytInitialData')
  if (i < 0) throw new Error('resposta do YouTube sem resultados')
  let p = html.indexOf('=', i) + 1
  while (html[p] === ' ') p++
  if (html[p] === '{') return JSON.parse(html.slice(p, html.indexOf(';</script>', p)))
  if (html[p] === "'") {
    const end = html.indexOf("';", p + 1)
    const decoded = html.slice(p + 1, end).replace(/\\(x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|.)/g, (_m, g: string) =>
      g[0] === 'x' || g[0] === 'u' ? String.fromCharCode(parseInt(g.slice(1), 16)) : ({ n: '\n', r: '\r', t: '\t' } as Record<string, string>)[g] ?? g)
    return JSON.parse(decoded)
  }
  throw new Error('formato inesperado do ytInitialData')
}

/** Ordem: 1) API oficial pela VPS (se YOUTUBE_API_KEY estiver configurada: resposta pequena e estável)
 *         2) no app Android, busca direta no youtube.com (sem chave; página grande, ~1 MB por busca) */
export async function searchYouTube(q: string): Promise<Video[]> {
  try {
    const r = await api<{ results: Video[] }>('/api/youtube/search?q=' + encodeURIComponent(q), { timeout: 5000 })
    if (r.results?.length) return r.results
  } catch { /* VPS sem chave (501), sem token ou offline */ }
  if (Capacitor.isNativePlatform()) return searchDirect(q)
  throw new Error('busca indisponível')
}

/** Origem enviada ao player (o YouTube recusa embeds sem origem/referer — erro 153). */
export const PLAYER_ORIGIN = typeof location !== 'undefined' ? location.origin : 'https://f20cockpit.app'
