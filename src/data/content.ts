// The built-in word packs (written ahead of time and shipped with the app) plus their types.

export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'] as const
export type Level = (typeof LEVELS)[number]

// general: common words from the Oxford 3000 that belong to no one topic (although, decide, the …)
export const CATEGORIES = ['work', 'travel', 'daily', 'general'] as const
export type Category = (typeof CATEGORIES)[number]
export const CATEGORY_TH: Record<Category, string> = { work: 'งาน', travel: 'ท่องเที่ยว', daily: 'ชีวิตประจำวัน', general: 'ทั่วไป' }

export const LEVEL_TH: Record<Level, string> = {
  A1: 'เริ่มต้น',
  A2: 'พื้นฐาน',
  B1: 'กลาง',
  B2: 'กลางค่อนสูง',
  C1: 'สูง',
}

export type Example = { en: string; th: string }

export type Word = {
  id: string
  word: string
  ipa: string
  pos: string
  th: string
  level: Level
  cat: Category
  ex: Example[]
  custom?: boolean
}

// Every pack in src/content is picked up at build time: a1.json, a1-work.json, a2.json …
// Order: by level, and within a level the core pack (a1.json) before the topic packs,
// so the most basic words come first as new words.
const packs = import.meta.glob<Word[]>('../content/*.json', { eager: true, import: 'default' })

function packOrder(path: string): [string, number, string] {
  const name = path.split('/').pop()!.replace('.json', '')
  const level = name.split('-')[0]
  return [level, name === level ? 0 : 1, name]
}

export const BUILTIN_WORDS: Word[] = Object.keys(packs)
  .sort((a, b) => {
    const [la, ca, na] = packOrder(a)
    const [lb, cb, nb] = packOrder(b)
    return la.localeCompare(lb) || ca - cb || na.localeCompare(nb)
  })
  .flatMap((path) => packs[path])

// Levels that have words in this version (C1 arrives in phase 4).
export const AVAILABLE_LEVELS: Level[] = LEVELS.filter((l) => BUILTIN_WORDS.some((w) => w.level === l))

export const POS_TH: Record<string, string> = {
  noun: 'คำนาม',
  verb: 'คำกริยา',
  adjective: 'คำคุณศัพท์',
  adverb: 'คำวิเศษณ์',
  phrase: 'วลี',
  preposition: 'คำบุพบท',
  pronoun: 'คำสรรพนาม',
  determiner: 'คำนำหน้านาม',
  conjunction: 'คำสันธาน',
  interjection: 'คำอุทาน',
}
