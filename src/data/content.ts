// The built-in word packs (written ahead of time and shipped with the app) plus their types.
import a1 from '../content/a1.json'
import a2 from '../content/a2.json'
import b1 from '../content/b1.json'

export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'] as const
export type Level = (typeof LEVELS)[number]
// Levels that have content in this version; B2 and C1 arrive in phase 4.
export const AVAILABLE_LEVELS: Level[] = ['A1', 'A2', 'B1']

export const CATEGORIES = ['work', 'travel', 'daily'] as const
export type Category = (typeof CATEGORIES)[number]
export const CATEGORY_TH: Record<Category, string> = { work: 'งาน', travel: 'ท่องเที่ยว', daily: 'ชีวิตประจำวัน' }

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

export const BUILTIN_WORDS: Word[] = [...a1, ...a2, ...b1] as Word[]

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
