// Listening practice: sentences come from the example sentences of words being learned,
// newest words first, so today's words come back in another skill.
import type { Level } from './content'
import { db, getSettings, startOfToday } from './db'
import { allWords } from './study'

export type ListenKind = 'meaning' | 'dictation'
export type ListenItem = {
  id: string // wordId#exampleIndex
  en: string
  th: string
  kind: ListenKind
  options?: string[] // Thai meanings, for 'meaning'
  answer?: number
}

export const LISTEN_PER_SET = 8
// Dictation (type what you hear) is off for now at the user's request; the screen still supports it.
const WITH_DICTATION = false
export const LISTEN_MODES = ['listen-meaning', 'listen-dictation']

function shuffle<T>(a: T[]): T[] {
  const b = [...a]
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[b[i], b[j]] = [b[j], b[i]]
  }
  return b
}

export async function buildListeningSet(n = LISTEN_PER_SET): Promise<ListenItem[]> {
  const s = await getSettings()
  const words = await allWords()
  const cards = await db.cards.toArray()
  const byId = new Map(words.map((w) => [w.id, w]))

  // The 30 most recently started words; then the rest of the current level as a fallback.
  const recent = cards
    .filter((c) => !c.suspended && byId.has(c.wordId))
    .sort((a, b) => b.addedAt - a.addedAt)
    .slice(0, 30)
    .map((c) => byId.get(c.wordId)!)
  const level: Level = s.level ?? 'A1'
  const fallback = shuffle(words.filter((w) => !w.custom && w.level === level))

  const seen = new Set<string>()
  const sentences: { id: string; en: string; th: string; level: Level }[] = []
  for (const w of [...shuffle(recent), ...fallback]) {
    w.ex.forEach((ex, k) => {
      if (ex.th && !seen.has(ex.en)) {
        seen.add(ex.en)
        sentences.push({ id: `${w.id}#${k}`, en: ex.en, th: ex.th, level: w.level })
      }
    })
    if (sentences.length >= n * 2) break
  }
  // One example per word keeps the set varied; pick every other sentence first.
  const picked = [...sentences.filter((_, i) => i % 2 === 0), ...sentences.filter((_, i) => i % 2 === 1)].slice(0, n)

  // Wrong choices: meanings of other sentences at the same level.
  const pool = words.filter((w) => w.level === level).flatMap((w) => w.ex.map((e) => e.th)).filter(Boolean)

  return picked.map((p, i) => {
    if (WITH_DICTATION && i % 2 === 1) return { id: p.id, en: p.en, th: p.th, kind: 'dictation' }
    const wrong = shuffle(pool.filter((t) => t !== p.th)).slice(0, 3)
    const options = shuffle([p.th, ...wrong])
    return { id: p.id, en: p.en, th: p.th, kind: 'meaning', options, answer: options.indexOf(p.th) }
  })
}

export async function listenedToday(): Promise<number> {
  const rows = await db.attempts.where('createdAt').aboveOrEqual(startOfToday()).toArray()
  return rows.filter((r) => LISTEN_MODES.includes(r.mode)).length
}
