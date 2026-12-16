// Everything the user does is stored on the phone in IndexedDB (through Dexie).
// The word packs themselves are not stored here: they ship with the app.
import Dexie, { liveQuery, type EntityTable } from 'dexie'
import { useEffect, useState } from 'react'
import type { Card as FsrsCard } from 'ts-fsrs'
import type { Category, Level, Word } from './content'

// One card per word. Its direction (English → Thai, Thai → English, audio → Thai) rotates at review time.
export type CardRow = Omit<FsrsCard, 'due' | 'last_review'> & {
  wordId: string
  due: number
  last_review?: number
  addedAt: number
  suspended?: boolean
  // Marked "already known" when first shown: not counted as a word learned that day.
  alreadyKnown?: boolean
  // Meaning quiz: days in a row with a correct answer (one per day), and whether it reached
  // CORRECT_DAYS_TO_KNOW, after which the word counts as known and leaves the review queue.
  correctDays?: number
  lastCorrectDay?: string
  lastWrongDay?: string // a wrong answer means that day doesn't count, even if right later
  mastered?: boolean
}

export type ReviewRow = { id?: number; wordId: string; rating: number; time: number; durationMs: number; direction: string }

// One answer in a practice mode other than flashcards (listening now; reading and writing later).
export type AttemptRow = { id?: number; mode: string; itemId: string; score: number; answer: string; createdAt: number }

export type LevelTestRow = { id?: number; kind: 'placement'; level: Level; score: number; total: number; createdAt: number }

// Each day's planned and finished items, for the streak.
export type DayRow = { date: string; planned: number; done: number; extraNew?: number }

export type Settings = {
  id: 'main'
  level: Level | null // null until the placement test (or a manual pick) sets it
  dailyMinutes: 10 | 20 | 30
  newPerDay: number
  maxReviews: number
  voice: string
  rate: number
  categories: Category[]
  lastBackup: number
  // New words put off with "later": they come after every other new word.
  later: string[]
}

export const DEFAULT_SETTINGS: Settings = {
  id: 'main',
  level: null,
  dailyMinutes: 30,
  newPerDay: 5,
  maxReviews: 150,
  voice: '',
  rate: 0.9,
  categories: ['work', 'travel', 'daily', 'general'],
  lastBackup: 0,
  later: [],
}

export const db = new Dexie('engdaily') as Dexie & {
  cards: EntityTable<CardRow, 'wordId'>
  reviewLog: EntityTable<ReviewRow, 'id'>
  customWords: EntityTable<Word, 'id'>
  settings: EntityTable<Settings, 'id'>
  levelTests: EntityTable<LevelTestRow, 'id'>
  attempts: EntityTable<AttemptRow, 'id'>
  days: EntityTable<DayRow, 'date'>
}

const STORES = {
  cards: 'wordId, due, addedAt',
  reviewLog: '++id, wordId, time',
  customWords: 'id, word',
  settings: 'id',
  levelTests: '++id, createdAt',
  days: 'date',
}
db.version(1).stores(STORES)
// Version 2 added the "general" category: switch it on for people who already have settings.
db.version(2)
  .stores(STORES)
  .upgrade((tx) =>
    tx
      .table('settings')
      .toCollection()
      .modify((s: Settings) => {
        if (!s.categories.includes('general')) s.categories.push('general')
      }),
  )
// Version 3 added practice attempts (listening).
db.version(3).stores({ ...STORES, attempts: '++id, mode, createdAt' })
// Version 4: new words per day went from 15 to 5 (more on request with "learn more").
db.version(4)
  .stores({ ...STORES, attempts: '++id, mode, createdAt' })
  .upgrade((tx) =>
    tx
      .table('settings')
      .toCollection()
      .modify((s: Settings) => {
        s.newPerDay = 5
      }),
  )

export async function getSettings(): Promise<Settings> {
  return { ...DEFAULT_SETTINGS, ...(await db.settings.get('main')) }
}

export async function saveSettings(patch: Partial<Settings>) {
  await db.settings.put({ ...(await getSettings()), ...patch })
}

// Re-runs the query whenever the tables it reads change. The query is fixed when the component mounts.
export function useLive<T>(query: () => Promise<T>): T | undefined {
  const [value, setValue] = useState<T>()
  useEffect(() => {
    const sub = liveQuery(query).subscribe({ next: setValue, error: (e) => console.error(e) })
    return () => sub.unsubscribe()
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return value
}

// The local calendar date, as YYYY-MM-DD.
export function today(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function startOfToday(): number {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}
