// Short dialogues for listening practice: two speakers, then multiple-choice questions in Thai.
import { LEVELS, type Category, type Level } from './content'
import { db, getSettings } from './db'

export type DialogueLine = { speaker: 0 | 1; en: string; th: string }
export type DialogueQuestion = { q: string; options: string[]; answer: number }
export type Dialogue = {
  id: string
  level: Level
  cat: Category
  title: string
  speakers: [string, string]
  lines: DialogueLine[]
  questions: DialogueQuestion[]
}

const files = import.meta.glob<Dialogue[]>('../dialogues/*.json', { eager: true, import: 'default' })
export const DIALOGUES: Dialogue[] = Object.values(files).flat()

export const DIALOGUE_MODE = 'listen-dialogue'

// A dialogue at the learner's level (or the nearest level below that has some),
// preferring ones heard the fewest times.
export async function pickDialogue(excludeId?: string): Promise<Dialogue | undefined> {
  const s = await getSettings()
  const at = LEVELS.indexOf(s.level ?? 'A1')
  let pool: Dialogue[] = []
  for (let i = at; i >= 0 && pool.length === 0; i--) {
    pool = DIALOGUES.filter((d) => d.level === LEVELS[i] && s.categories.includes(d.cat) && d.id !== excludeId)
  }
  if (pool.length === 0) return undefined
  const done = await db.attempts.where('mode').equals(DIALOGUE_MODE).toArray()
  const count = (id: string) => done.filter((a) => a.itemId === id).length
  const fewest = Math.min(...pool.map((d) => count(d.id)))
  const fresh = pool.filter((d) => count(d.id) === fewest)
  return fresh[Math.floor(Math.random() * fresh.length)]
}
