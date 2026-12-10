// Short dialogues for listening practice: two speakers, then multiple-choice questions in Thai.
import { LEVELS, type Category, type Level } from './content'
import { db, getSettings } from './db'

export type DialogueLine = { speaker: number; en: string; th: string }
export type DialogueQuestion = { q: string; options: string[]; answer: number }
export type Dialogue = {
  id: string
  level: Level
  cat: Category
  title: string
  speakers: string[]
  lines: DialogueLine[]
  questions: DialogueQuestion[]
}

const files = import.meta.glob<Dialogue[]>('../dialogues/*.json', { eager: true, import: 'default' })
export const DIALOGUES: Dialogue[] = Object.values(files).flat()

// Work meetings: the same shape with 3-4 speakers.
const meetingFiles = import.meta.glob<Dialogue[]>('../meetings/*.json', { eager: true, import: 'default' })
export const MEETINGS: Dialogue[] = Object.values(meetingFiles).flat()

export type DialogueKind = 'dialogue' | 'meeting'
export const DIALOGUE_MODE = 'listen-dialogue'
export const MEETING_MODE = 'listen-meeting'
export const modeOf = (kind: DialogueKind) => (kind === 'meeting' ? MEETING_MODE : DIALOGUE_MODE)

// A dialogue at the learner's level (or the nearest level below that has some),
// preferring ones heard the fewest times.
export async function pickDialogue(kind: DialogueKind, excludeId?: string): Promise<Dialogue | undefined> {
  const s = await getSettings()
  const at = LEVELS.indexOf(s.level ?? 'A1')
  let pool: Dialogue[] = []
  for (let i = at; i >= 0 && pool.length === 0; i--) {
    pool = (kind === 'meeting' ? MEETINGS : DIALOGUES).filter(
      (d) => d.level === LEVELS[i] && (kind === 'meeting' || s.categories.includes(d.cat)) && d.id !== excludeId,
    )
  }
  if (pool.length === 0) return undefined
  const done = await db.attempts.where('mode').equals(modeOf(kind)).toArray()
  const count = (id: string) => done.filter((a) => a.itemId === id).length
  const fewest = Math.min(...pool.map((d) => count(d.id)))
  const fresh = pool.filter((d) => count(d.id) === fewest)
  return fresh[Math.floor(Math.random() * fresh.length)]
}
