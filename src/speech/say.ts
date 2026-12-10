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

// Multi-voice playback for dialogues and meetings: speaker 0 uses the chosen voice, the
// others different English voices when the device has them; when voices run out, a voice
// is reused at a different pitch so speakers still sound apart.
const EXTRA_PITCH = [1.3, 0.8, 1.15, 0.9]

export async function sayLine(text: string, speaker: number, speed = 1) {
  if (!ttsSupported()) return
  const s = await getSettings()
  const list = await englishVoiceList()
  const main = list.find((v) => v.name === s.voice) ?? list.find((v) => v.default) ?? list[0] ?? null
  const voices = [main, ...list.filter((v) => v.name !== main?.name)].slice(0, 4)
  const voice = voices[speaker % voices.length]
  const pitch = speaker < voices.length ? 1 : EXTRA_PITCH[(speaker - voices.length) % EXTRA_PITCH.length]
  return speak(text, { voice, rate: s.rate * speed, pitch })
}
