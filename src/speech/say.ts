// Speaks English with the voice and speed chosen in Settings.
import { getSettings } from '../data/db'
import { englishVoices, loadVoices, speak, ttsSupported } from './tts'

let voices: SpeechSynthesisVoice[] = []

export async function englishVoiceList(): Promise<SpeechSynthesisVoice[]> {
  if (voices.length === 0) voices = englishVoices(await loadVoices())
  return voices
}

// speed: a multiplier on the speed set in Settings (0.75 = slower).
export async function say(text: string, speed = 1) {
  if (!ttsSupported()) return
  const s = await getSettings()
  const list = await englishVoiceList()
  // Without a saved choice, the device default English voice is used (some Android browsers list none).
  const voice = list.find((v) => v.name === s.voice) ?? list.find((v) => v.default) ?? null
  await speak(text, { voice, rate: s.rate * speed })
}

// Two-voice playback for dialogues: speaker 0 uses the chosen voice, speaker 1 another
// English voice when the device has one, otherwise the same voice at a higher pitch.
export async function sayLine(text: string, speaker: number, speed = 1) {
  if (!ttsSupported()) return
  const s = await getSettings()
  const list = await englishVoiceList()
  const main = list.find((v) => v.name === s.voice) ?? list.find((v) => v.default) ?? list[0] ?? null
  if (speaker === 0) return speak(text, { voice: main, rate: s.rate * speed })
  const other = list.find((v) => v !== main && v.lang.slice(0, 2) === 'en' && v.name !== main?.name)
  if (other) return speak(text, { voice: other, rate: s.rate * speed })
  return speak(text, { voice: main, rate: s.rate * speed, pitch: 1.35 })
}
