// Text-to-speech using the voices built into the device (Web Speech API).

export function ttsSupported(): boolean {
  return 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window
}

// Voices load asynchronously on Android Chrome: the first getVoices() call is often empty.
export function loadVoices(timeoutMs = 3000): Promise<SpeechSynthesisVoice[]> {
  return new Promise((resolve) => {
    if (!ttsSupported()) return resolve([])
    const synth = window.speechSynthesis
    const first = synth.getVoices()
    if (first.length > 0) return resolve(first)

    const done = () => {
      synth.removeEventListener('voiceschanged', done)
      clearTimeout(timer)
      resolve(synth.getVoices())
    }
    const timer = setTimeout(done, timeoutMs)
    synth.addEventListener('voiceschanged', done)
  })
}

export function englishVoices(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice[] {
  return voices
    .filter((v) => v.lang.toLowerCase().startsWith('en'))
    .sort((a, b) => Number(b.localService) - Number(a.localService) || a.name.localeCompare(b.name))
}

export type SpeakResult = { started: boolean; ended: boolean; error?: string; ms: number }

export function speak(
  text: string,
  opts: { voice?: SpeechSynthesisVoice | null; rate?: number; pitch?: number } = {},
): Promise<SpeakResult> {
  return new Promise((resolve) => {
    const synth = window.speechSynthesis
    synth.cancel()
    const u = new SpeechSynthesisUtterance(text)
    u.lang = opts.voice?.lang ?? 'en-US'
    if (opts.voice) u.voice = opts.voice
    u.rate = opts.rate ?? 1
    u.pitch = opts.pitch ?? 1
    const t0 = performance.now()
    let started = false
    u.onstart = () => {
      started = true
    }
    u.onend = () => resolve({ started, ended: true, ms: performance.now() - t0 })
    u.onerror = (e) => resolve({ started, ended: false, error: e.error, ms: performance.now() - t0 })
    synth.speak(u)
  })
}

export function stopSpeaking() {
  if (ttsSupported()) window.speechSynthesis.cancel()
}
