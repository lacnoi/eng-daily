// Repeat-after practice: hear a sentence from the words being learned, then say it.
import { db, startOfToday } from './db'
import { pickSentences } from './listening'

export const SPEAK_MODE = 'speak-repeat'
export const SPEAK_PER_SET = 5
// A try counts as good when at least this share of the words were recognised.
export const SPEAK_PASS = 80

export type SpeakItem = { id: string; en: string; th: string }

export async function buildSpeakSet(n = SPEAK_PER_SET): Promise<SpeakItem[]> {
  const picked = await pickSentences(n, [SPEAK_MODE])
  return picked.map(({ id, en, th }) => ({ id, en, th }))
}

export async function spokenToday(): Promise<number> {
  const rows = await db.attempts.where('createdAt').aboveOrEqual(startOfToday()).toArray()
  return rows.filter((r) => r.mode === SPEAK_MODE).length
}
