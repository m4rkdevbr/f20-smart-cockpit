import { config } from './config'
import { useCockpit } from './store'

export async function api<T = any>(path: string, opts: { method?: string; body?: any; timeout?: number } = {}): Promise<T> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), opts.timeout ?? 15000)
  try {
    const r = await fetch(config.vpsUrl + path, {
      method: opts.method || (opts.body ? 'POST' : 'GET'),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + config.vpsToken },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      signal: ctrl.signal,
    })
    if (!r.ok) throw new Error(`${path} → HTTP ${r.status}`)
    useCockpit.getState().vpsLink || useCockpit.getState().set({ vpsLink: true })
    return (await r.json()) as T
  } catch (e) {
    useCockpit.getState().vpsLink && useCockpit.getState().set({ vpsLink: false })
    throw e
  } finally {
    clearTimeout(timer)
  }
}
