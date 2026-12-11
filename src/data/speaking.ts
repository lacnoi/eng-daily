// Repeat-after practice: hear a sentence from the words being learned, then say it.
import { db, startOfToday } from './db'
import { pickSentences } from './listening'

export const SPEAK_MODE = 'speak-repeat'
// Say a Thai sentence in English, from memory.
export const TRANSLATE_MODE = 'speak-translate'
export type SpeakTask = 'repeat' | 'translate'
export const modeOfTask = (t: SpeakTask) => (t === 'repeat' ? SPEAK_MODE : TRANSLATE_MODE)
// Sentences longer than this are too hard to build from a Thai prompt.
const TRANSLATE_MAX_WORDS = 10
export const SPEAK_PER_SET = 5
// A try counts as good when at least this share of the words were recognised.
export const SPEAK_PASS = 80

export type SpeakItem = { id: string; en: string; th: string; word: string }

export async function buildSpeakSet(task: SpeakTask, n = SPEAK_PER_SET): Promise<SpeakItem[]> {
  const picked = await pickSentences(n, [modeOfTask(task)], task === 'translate' ? TRANSLATE_MAX_WORDS : Infinity)
  return picked.map(({ id, en, th, word }) => ({ id, en, th, word }))
}

export async function spokenToday(task: SpeakTask = 'repeat'): Promise<number> {
  const rows = await db.attempts.where('createdAt').aboveOrEqual(startOfToday()).toArray()
  return rows.filter((r) => r.mode === modeOfTask(task)).length
}
