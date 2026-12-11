// Listening practice: sentences come from the example sentences of words being learned,
// newest words first, so today's words come back in another skill.
import type { Level } from './content'
import { db, getSettings, startOfToday } from './db'
import { allWords } from './study'
import { sentencesOf } from './sentences'

export type ListenKind = 'meaning' | 'sentence' | 'dictation'
// Which question types a set uses; 'mix' alternates meaning and sentence.
export type ListenMode = 'meaning' | 'sentence' | 'mix'
export type ListenItem = {
  id: string // wordId#exampleIndex
  en: string
  th: string
  kind: ListenKind
  options?: string[] // Thai meanings ('meaning') or English sentences ('sentence')
  answer?: number
}

export const LISTEN_PER_SET = 8
// Dictation (type what you hear) is off for now at the user's request; the screen still supports it.
const WITH_DICTATION = false
export const LISTEN_MODES = ['listen-meaning', 'listen-sentence', 'listen-dictation']

function shuffle<T>(a: T[]): T[] {
  const b = [...a]
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[b[i], b[j]] = [b[j], b[i]]
  }
  return b
}

const tokens = (s: string) => s.toLowerCase().match(/[a-z']+/g) ?? []

// Wrong English choices that look and sound like the answer: sentences sharing
// words with it and of similar length, so the learner has to listen closely.
function similarSentences(target: string, pool: string[], count: number): string[] {
  const want = new Set(tokens(target).filter((t) => t.length > 2))
  const len = tokens(target).length
  const scored = shuffle(pool)
    .slice(0, 600)
    .filter((s) => s !== target)
    .map((s) => {
      const t = tokens(s)
      const shared = t.filter((x) => want.has(x)).length
      return { s, score: shared * 3 - Math.abs(t.length - len) }
    })
    .sort((a, b) => b.score - a.score)
  return shuffle(scored.slice(0, 10)).slice(0, count).map((x) => x.s)
}

export type Candidate = { id: string; wordId: string; word: string; en: string; th: string; order: number }

// Sentences from the words being learned, the ones done least often in the given
// practice modes first (never-done ones before anything repeated), one per word where possible.
// maxWords leaves out long sentences (for saying a sentence from memory).
export async function pickSentences(n: number, modes: string[], maxWords = Infinity): Promise<Candidate[]> {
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

  // Every candidate sentence, recent words first. Sentence ids are wordId#index, so
  // sentences in word packs added later are picked up automatically.
  const seen = new Set<string>()
  const candidates: Candidate[] = []
  for (const w of [...shuffle(recent), ...fallback]) {
    for (const ex of sentencesOf(w)) {
      if (ex.th && !seen.has(ex.en) && ex.en.split(/\s+/).length <= maxWords) {
        seen.add(ex.en)
        candidates.push({ id: ex.id, wordId: w.id, word: w.word, en: ex.en, th: ex.th, order: candidates.length })
      }
    }
  }

  const done = new Map<string, number>()
  const past = await db.attempts.where('mode').anyOf(modes).toArray()
  for (const a of past) done.set(a.itemId, (done.get(a.itemId) ?? 0) + 1)
  candidates.sort((a, b) => (done.get(a.id) ?? 0) - (done.get(b.id) ?? 0) || a.order - b.order)

  const picked: Candidate[] = []
  const usedWords = new Set<string>()
  for (const c of candidates) {
    if (picked.length >= n) break
    if (usedWords.has(c.wordId)) continue
    usedWords.add(c.wordId)
    picked.push(c)
  }
  for (const c of candidates) {
    if (picked.length >= n) break
    if (!picked.includes(c)) picked.push(c)
  }
  return picked
}

export async function buildListeningSet(mode: ListenMode = 'mix', n = LISTEN_PER_SET): Promise<ListenItem[]> {
  const level: Level = (await getSettings()).level ?? 'A1'
  const words = await allWords()
  const picked = await pickSentences(n, LISTEN_MODES)

  // Wrong choices: meanings of other sentences at the same level.
  const levelEx = words.filter((w) => w.level === level).flatMap((w) => sentencesOf(w))
  const pool = levelEx.map((e) => e.th).filter(Boolean)
  const enPool = [...new Set(levelEx.map((e) => e.en))]

  return picked.map((p, i) => {
    if (WITH_DICTATION && i % 2 === 1) return { id: p.id, en: p.en, th: p.th, kind: 'dictation' }
    if (mode === 'sentence' || (mode === 'mix' && i % 2 === 1)) {
      const options = shuffle([p.en, ...similarSentences(p.en, enPool, 3)])
      return { id: p.id, en: p.en, th: p.th, kind: 'sentence', options, answer: options.indexOf(p.en) }
    }
    const wrong = shuffle(pool.filter((t) => t !== p.th)).slice(0, 3)
    const options = shuffle([p.th, ...wrong])
    return { id: p.id, en: p.en, th: p.th, kind: 'meaning', options, answer: options.indexOf(p.th) }
  })
}

export async function listenedToday(): Promise<number> {
  const rows = await db.attempts.where('createdAt').aboveOrEqual(startOfToday()).toArray()
  return rows.filter((r) => LISTEN_MODES.includes(r.mode)).length
}
