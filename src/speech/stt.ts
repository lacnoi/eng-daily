// Speech-to-text using the browser's SpeechRecognition (Chrome sends audio to Google).
// Typed locally because the API is still prefixed on some browsers.

type Alt = { transcript: string; confidence: number }
type RecResult = { isFinal: boolean; length: number; [i: number]: Alt }
type RecEvent = { resultIndex: number; results: { length: number; [i: number]: RecResult } }
type RecErrorEvent = { error: string; message?: string }

export interface Recognizer {
  lang: string
  interimResults: boolean
  continuous: boolean
  maxAlternatives: number
  start(): void
  stop(): void
  abort(): void
  onresult: ((e: RecEvent) => void) | null
  onerror: ((e: RecErrorEvent) => void) | null
  onend: (() => void) | null
  onstart: (() => void) | null
}

type RecognizerCtor = new () => Recognizer

function getCtor(): RecognizerCtor | undefined {
  const w = window as unknown as { SpeechRecognition?: RecognizerCtor; webkitSpeechRecognition?: RecognizerCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

export function sttSupported(): boolean {
  return getCtor() !== undefined
}

export type Heard = { text: string; confidence: number; final: boolean }

export type ListenHandlers = {
  onHeard: (h: Heard) => void
  onError: (code: string) => void
  onEnd: () => void
}

export type ListenOptions = {
  lang?: string
  // Keep listening through pauses and stop after this much silence once something was heard.
  // Without it, Chrome stops at the first short pause, which cuts off someone thinking mid-sentence.
  silenceMs?: number
}

// Starts listening; returns a function that stops it.
export function listen(handlers: ListenHandlers, opts: ListenOptions = {}): () => void {
  const { lang = 'en-US', silenceMs } = opts
  const Ctor = getCtor()
  if (!Ctor) {
    handlers.onError('not-supported')
    handlers.onEnd()
    return () => {}
  }
  const rec = new Ctor()
  rec.lang = lang
  rec.interimResults = true
  rec.continuous = silenceMs !== undefined
  rec.maxAlternatives = 1

  let timer: ReturnType<typeof setTimeout> | undefined
  const stop = () => {
    clearTimeout(timer)
    rec.stop()
  }

  rec.onresult = (e) => {
    let text = ''
    let confidence = 0
    let final = true
    for (let i = 0; i < e.results.length; i++) {
      const r = e.results[i]
      const t = r[0].transcript.trim()
      // Some Android versions repeat earlier words in each new result; keep the longer one.
      if (text && t.toLowerCase().startsWith(text.toLowerCase())) text = t
      else text = `${text} ${t}`.trim()
      confidence = r[0].confidence
      if (!r.isFinal) final = false
    }
    handlers.onHeard({ text, confidence, final })
    if (silenceMs !== undefined) {
      clearTimeout(timer)
      timer = setTimeout(stop, silenceMs)
    }
  }
  rec.onerror = (e) => handlers.onError(e.error)
  rec.onend = () => {
    clearTimeout(timer)
    handlers.onEnd()
  }
  rec.start()
  return stop
}

export const sttErrorText: Record<string, string> = {
  'not-supported': 'เบราว์เซอร์นี้ไม่รองรับการฟังเสียงพูด',
  'not-allowed': 'ไม่ได้รับสิทธิ์ใช้ไมค์ (หรือหน้าเว็บไม่ได้เปิดผ่าน https)',
  'service-not-allowed': 'เบราว์เซอร์ไม่อนุญาตบริการฟังเสียงพูด',
  network: 'ต่ออินเทอร์เน็ตไม่ได้ การฟังเสียงพูดต้องใช้เน็ต',
  'no-speech': 'ไม่ได้ยินเสียงพูด ลองพูดใกล้ไมค์อีกครั้ง',
  'audio-capture': 'หาไมค์ไม่เจอ',
  aborted: 'ยกเลิกการฟัง',
  'language-not-supported': 'ไม่รองรับภาษาอังกฤษบนเครื่องนี้',
}
