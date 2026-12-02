// Voz: Web Speech API (Safari 14.1+). Fallback: grava áudio e envia para /api/stt na VPS (Whisper).
import { Capacitor } from '@capacitor/core'
import { SpeechRecognition as NativeSR } from '@capacitor-community/speech-recognition'
import { TextToSpeech } from '@capacitor-community/text-to-speech'
import { config } from './config'

/** No app Android (Capacitor) a WebView não tem Web Speech: usamos o reconhecedor e o TTS nativos do Android. */
export const isAndroidApp = Capacitor.isNativePlatform()

// Voz feminina natural, nativa do iPad (sem rede, sem atraso): Luciana Aprimorada.
// Baixe no iPad: Ajustes → Acessibilidade → Conteúdo Falado → Vozes → Português (Brasil) → Luciana → Aprimorada.
const FEMALE_PT = /Luciana|Francisca|Fernanda|Joana|Maria|Vit[oó]ria|Thalita|Leila|Raquel|Google portugu[eê]s do Brasil/i
const MALE = /Felipe|Daniel|Ant[oô]nio|Ricardo|Donato|Humberto/i
const VOICE_RATE = 0.97
const VOICE_PITCH = 1.05

let ptVoice: SpeechSynthesisVoice | null = null
function pickVoice() {
  if (!('speechSynthesis' in window)) return
  const br = speechSynthesis.getVoices().filter((v) => v.lang.replace('_', '-').toLowerCase() === 'pt-br')
  const score = (v: SpeechSynthesisVoice) =>
    (/Luciana/i.test(v.name) ? 100 : 0) +
    (/Enhanced|Aprimorad|Premium|Neural|Natural/i.test(v.name + ' ' + v.voiceURI) ? 50 : 0) +
    (FEMALE_PT.test(v.name) ? 20 : 0) - (MALE.test(v.name) ? 200 : 0) + (v.localService ? 5 : 0)
  ptVoice = br.sort((a, b) => score(b) - score(a))[0] || speechSynthesis.getVoices().find((v) => v.lang.startsWith('pt')) || null
}
if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice }

// ───────── Voz neural (VPS → OmniRoute /v1/audio/speech). Se indisponível, usa a voz do iPad. ─────────
let neural: { model: string; voice: string } | null = null
const player = typeof Audio !== 'undefined' ? new Audio() : null // um único <audio>: o iOS só libera o que foi "destravado" por toque
let speakSeq = 0

export async function detectNeuralVoice() {
  try {
    const r = await fetch(config.vpsUrl + '/health')
    const h = await r.json()
    neural = h.tts?.enabled ? { model: h.tts.model, voice: h.tts.voice } : null
  } catch { neural = null }
}
export const currentVoiceName = () => (neural ? `Neural ${neural.voice} (${neural.model}) · reserva: ${ptVoice?.name || 'sistema'}` : ptVoice?.name || 'padrão do sistema')

async function speakNeural(text: string, seq: number): Promise<boolean> {
  if (!neural || !player) return false
  try {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 6000) // voz que demora não serve no trânsito: cai para a local
    const r = await fetch(config.vpsUrl + '/api/tts', {
      method: 'POST', signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + config.vpsToken },
      body: JSON.stringify({ text }),
    })
    clearTimeout(timer)
    if (!r.ok || seq !== speakSeq) return seq !== speakSeq
    const url = URL.createObjectURL(await r.blob())
    player.src = url
    await player.play()
    return true
  } catch { return false }
}

export function speak(text: string, onEnd?: () => void) {
  const seq = ++speakSeq
  if (player) { player.pause(); player.onended = null }
  if ('speechSynthesis' in window) speechSynthesis.cancel()
  if (!text) { onEnd?.(); return }
  if (neural && player) {
    player.onended = () => { if (seq === speakSeq) onEnd?.() }
    speakNeural(text, seq).then((ok) => { if (!ok && seq === speakSeq) speakLocal(text, onEnd) })
    return
  }
  speakLocal(text, onEnd)
}

function speakLocal(text: string, onEnd?: () => void) {
  if (isAndroidApp) {
    TextToSpeech.speak({ text, lang: 'pt-BR', rate: VOICE_RATE, pitch: VOICE_PITCH, volume: 1, category: 'playback' }).then(() => onEnd?.(), () => onEnd?.())
    return
  }
  if (!('speechSynthesis' in window)) { onEnd?.(); return }
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'pt-BR'
  if (ptVoice) u.voice = ptVoice
  u.rate = VOICE_RATE
  u.pitch = VOICE_PITCH
  u.onend = () => onEnd?.()
  u.onerror = () => onEnd?.()
  speechSynthesis.cancel()
  speechSynthesis.speak(u)
}

export function stopSpeaking() {
  speakSeq++
  if (player) player.pause()
  if (isAndroidApp) TextToSpeech.stop().catch(() => {})
  else if ('speechSynthesis' in window) speechSynthesis.cancel()
}

// 0,1 s de silêncio em WAV, para destravar o <audio> no iOS durante o toque inicial
const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA='

/** Desbloqueia áudio no iOS (precisa de um toque do usuário). */
export function unlockAudio() {
  if ('speechSynthesis' in window) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u) }
  if (player) { player.src = SILENCE; player.play().catch(() => {}) }
  detectNeuralVoice()
}

const SR: any = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
export const hasNativeSR = !!SR

function listenNative(): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new SR()
    r.lang = 'pt-BR'
    r.interimResults = false
    r.maxAlternatives = 1
    let got = false
    r.onresult = (e: any) => { got = true; resolve(e.results[0][0].transcript) }
    r.onerror = (e: any) => reject(new Error(e.error || 'sr-error'))
    r.onend = () => { if (!got) reject(new Error('no-speech')) }
    r.start()
  })
}

async function listenWhisper(seconds = 5): Promise<string> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const rec = new MediaRecorder(stream)
  const chunks: Blob[] = []
  rec.ondataavailable = (e) => chunks.push(e.data)
  const done = new Promise<void>((r) => (rec.onstop = () => r()))
  rec.start()
  setTimeout(() => rec.state !== 'inactive' && rec.stop(), seconds * 1000)
  await done
  stream.getTracks().forEach((t) => t.stop())
  const blob = new Blob(chunks, { type: rec.mimeType || 'audio/mp4' })
  const fd = new FormData()
  fd.append('file', blob, 'voz.' + (blob.type.includes('webm') ? 'webm' : 'mp4'))
  const r = await fetch(config.vpsUrl + '/api/stt', { method: 'POST', body: fd, headers: { Authorization: 'Bearer ' + config.vpsToken } })
  if (!r.ok) throw new Error('stt ' + r.status)
  return (await r.json()).text || ''
}

async function listenAndroid(): Promise<string> {
  const perm = await NativeSR.checkPermissions()
  if (perm.speechRecognition !== 'granted') await NativeSR.requestPermissions()
  const r = await NativeSR.start({ language: 'pt-BR', maxResults: 1, partialResults: false, popup: false, prompt: 'Fale com o F20' })
  const text = r?.matches?.[0]
  if (!text) throw new Error('no-speech')
  return text
}

export function listen(): Promise<string> {
  if (isAndroidApp) return listenAndroid()
  return hasNativeSR ? listenNative().catch(() => listenWhisper()) : listenWhisper()
}
