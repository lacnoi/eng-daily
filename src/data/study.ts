// Spaced review (FSRS) and the daily plan: what is due, which new words come next, the streak.
import { createEmptyCard, fsrs, generatorParameters, Rating, State, type Card as FsrsCard, type Grade } from 'ts-fsrs'
import { AVAILABLE_LEVELS, BUILTIN_WORDS, CATEGORIES, type Level, type Word } from './content'
import { db, getSettings, saveSettings, startOfToday, today, type CardRow, type DayRow, type Settings } from './db'

export { Rating, State }
export type { Grade }

const scheduler = fsrs(generatorParameters({ enable_fuzz: true, enable_short_term: true }))

// A word counts as known after a correct meaning answer on this many different days in a row.
export const CORRECT_DAYS_TO_KNOW = 5
// Words already known after 5 right days still come back, this many a day.
export const MASTERED_PER_DAY = 10

export type WordStatus = 'new' | 'learning' | 'known'

export function statusOf(card: CardRow | undefined): WordStatus {
  if (!card) return 'new'
  // A word marked "already known" stays known until it is forgotten in a review.
  if (card.alreadyKnown && card.lapses === 0) return 'known'
  return card.mastered ? 'known' : 'learning'
}

function toFsrs(row: CardRow | undefined, now: Date): FsrsCard {
  if (!row) return createEmptyCard(now)
  return { ...row, due: new Date(row.due), last_review: row.last_review ? new Date(row.last_review) : undefined }
}

// When each of the four answers would bring the card back.
export function previewDue(row: CardRow | undefined, now = new Date()): Record<Grade, number> {
  // FSRS rejects a time before the last review, so never preview from the past.
  if (row?.last_review && now.getTime() < row.last_review) now = new Date(row.last_review)
  const preview = scheduler.repeat(toFsrs(row, now), now)
  const out = {} as Record<Grade, number>
  for (const g of [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy] as Grade[]) out[g] = preview[g].card.due.getTime()
  return out
}

export function intervalLabel(ms: number): string {
  const min = Math.round(ms / 60000)
  if (min < 1) return '< 1 นาที'
  if (min < 60) return `${min} นาที`
  const hours = Math.round(min / 60)
  if (hours < 24) return `${hours} ชม.`
  const days = Math.round(hours / 24)
  if (days < 31) return `${days} วัน`
  const months = Math.round(days / 30)
  if (months < 12) return `${months} เดือน`
  return `${(days / 365).toFixed(1)} ปี`
}

// Saves one answer: the card's next review, the log entry and today's tally.
function startOfDay(d: Date, addDays = 0): number {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  x.setDate(x.getDate() + addDays)
  return x.getTime()
}

// correct: the result of a meaning quiz (undefined when the word is only being introduced).
export async function rate(
  word: Word,
  row: CardRow | undefined,
  grade: Grade,
  durationMs: number,
  direction: string,
  correct?: boolean,
) {
  const now = new Date()
  const next = scheduler.next(toFsrs(row, now), now, grade).card
  const day = today()
  let correctDays = row?.correctDays ?? 0
  let lastCorrectDay = row?.lastCorrectDay
  let lastWrongDay = row?.lastWrongDay
  if (correct === true && lastCorrectDay !== day && lastWrongDay !== day) {
    correctDays += 1
    lastCorrectDay = day
  } else if (correct === false) {
    correctDays = 0
    lastWrongDay = day
  }
  // Words being learned come back every day until they are known: a correct answer
  // brings the word back tomorrow, a wrong one in a minute (again in this session).
  let due = next.due.getTime()
  if (correct === true) due = startOfDay(now, 1)
  else if (correct === false) due = now.getTime() + 60 * 1000
  const saved: CardRow = {
    ...next,
    wordId: word.id,
    due,
    last_review: next.last_review?.getTime(),
    addedAt: row?.addedAt ?? now.getTime(),
    suspended: row?.suspended,
    alreadyKnown: row?.alreadyKnown,
    correctDays,
    lastCorrectDay,
    lastWrongDay,
    mastered: correctDays >= CORRECT_DAYS_TO_KNOW,
  }
  await db.transaction('rw', db.cards, db.reviewLog, db.days, async () => {
    await db.cards.put(saved)
    await db.reviewLog.add({ wordId: word.id, rating: grade, time: now.getTime(), durationMs, direction })
  })
  await recordProgress()
  return saved
}

// "I already know this word": skip it as a new word. It is scheduled as if answered "easy",
// so it comes back once for a check about a week later, and stays in the normal review cycle after that.
export async function markAlreadyKnown(word: Word) {
  const now = new Date()
  const next = scheduler.next(createEmptyCard(now), now, Rating.Easy).card
  await db.cards.put({
    ...next,
    wordId: word.id,
    due: next.due.getTime(),
    last_review: next.last_review?.getTime(),
    addedAt: now.getTime(),
    alreadyKnown: true,
  })
  await recordProgress()
}

export async function allWords(): Promise<Word[]> {
  const custom = await db.customWords.toArray()
  return [...custom.map((w) => ({ ...w, custom: true })), ...BUILTIN_WORDS]
}

// Scales the daily amounts to the chosen practice time (the full amounts are for 30 minutes).
function scale(s: Settings) {
  return s.dailyMinutes === 30 ? 1 : s.dailyMinutes === 20 ? 2 / 3 : 1 / 3
}

export type Plan = {
  due: { word: Word; card: CardRow }[] // reviews left for today, oldest first
  fresh: Word[] // new words left for today
  spare: Word[] // further unseen words, to replace ones marked "already known"
  reviewsDone: number
  learnedToday: number
  dueTotal: number // everything due, before today's cap
  newTarget: number
}

export async function buildPlan(): Promise<Plan> {
  const s = await getSettings()
  const words = await allWords()
  const byId = new Map(words.map((w) => [w.id, w]))
  const cards = await db.cards.toArray()
  const known = new Set(cards.map((c) => c.wordId))
  const start = startOfToday()
  const now = Date.now()

  const todayLog = await db.reviewLog.where('time').aboveOrEqual(start).toArray()
  const addedToday = new Set(cards.filter((c) => c.addedAt >= start).map((c) => c.wordId))
  const learnedToday = cards.filter((c) => c.addedAt >= start && !c.alreadyKnown).length
  // Answers on words first met today are part of learning them, not reviews.
  const reviewsDone = new Set(todayLog.filter((r) => !addedToday.has(r.wordId)).map((r) => r.wordId)).size

  // Reviews, as the user asked for them:
  // - words still being learned (not yet right on 5 days) come every day until answered right
  //   that day; after a wrong answer they come back a minute later;
  // - words marked "already known" do not come;
  // - words known after 5 right days: a few each day, the ones not seen for longest first.
  const td = today()
  // Everything except paused words and words marked "already known" (which are known without being mastered).
  const active = cards.filter((c) => !c.suspended && byId.has(c.wordId) && (c.mastered || statusOf(c) !== 'known'))
  const learningDue = active
    .filter((c) => !c.mastered)
    .filter((c) => c.due <= now || (c.lastCorrectDay !== td && c.lastWrongDay !== td))
    .sort((a, b) => a.due - b.due)
  // Known words reviewed today that were already known before today (6th right day or more).
  const masteredDone = cards.filter((c) => c.mastered && c.lastCorrectDay === td && (c.correctDays ?? 0) > CORRECT_DAYS_TO_KNOW).length
  const masteredDue = active
    .filter((c) => c.mastered && c.lastCorrectDay !== td)
    .sort((a, b) => (a.last_review ?? 0) - (b.last_review ?? 0))
    .slice(0, Math.max(0, MASTERED_PER_DAY - masteredDone))
  const dueAll = [...learningDue, ...masteredDue]

  const k = scale(s)
  const reviewCap = Math.round(s.maxReviews * k)
  // A big backlog means fewer new words, so the work does not pile up.
  const baseNew = learningDue.length > 50 ? Math.min(5, Math.round(s.newPerDay * k)) : Math.round(s.newPerDay * k)
  // Extra new words asked for today with "learn more", on top of the plan.
  const extraNew = (await db.days.get(today()))?.extraNew ?? 0
  const newTarget = baseNew + extraNew

  const due = dueAll.slice(0, reviewCap).map((card) => ({ word: byId.get(card.wordId)!, card }))
  const queue = newWordQueue(words, known, s)
  const freshCount = Math.max(0, newTarget - learnedToday)
  const fresh = queue.slice(0, freshCount)
  const spare = queue.slice(freshCount)

  return { due, fresh, spare, reviewsDone, learnedToday, dueTotal: dueAll.length, newTarget }
}

// Words never studied: the user's own words first, then the current level, taking the categories
// in turn. Once a level runs out, the next levels follow, so there are always new words to learn.
export function newWordQueue(words: Word[], known: Set<string>, s: Settings): Word[] {
  const later = new Set(s.later)
  const unseen = words.filter((w) => !known.has(w.id) && !later.has(w.id) && s.categories.includes(w.cat))
  const custom = unseen.filter((w) => w.custom)
  const from = Math.max(0, AVAILABLE_LEVELS.indexOf(s.level ?? 'A1'))
  const mixed: Word[] = []
  for (const lvl of AVAILABLE_LEVELS.slice(from)) {
    const level = unseen.filter((w) => !w.custom && w.level === lvl)
    const lanes = CATEGORIES.map((c) => level.filter((w) => w.cat === c))
    const start = mixed.length
    for (let i = 0; mixed.length - start < level.length; i++) for (const lane of lanes) if (lane[i]) mixed.push(lane[i])
  }
  // Words put off with "later", oldest first, after everything else.
  const byId = new Map(words.map((w) => [w.id, w]))
  const putOff = s.later.map((id) => byId.get(id)).filter((w): w is Word => !!w && !known.has(w.id))
  return [...custom, ...mixed, ...putOff]
}

// Puts a new word off: it comes back only after every other new word.
export async function putOffWord(id: string) {
  const s = await getSettings()
  await saveSettings({ later: [...s.later.filter((x) => x !== id), id] })
}

export async function bringBackWord(id: string) {
  const s = await getSettings()
  await saveSettings({ later: s.later.filter((x) => x !== id) })
}

// Word bank: "I know this" for any word, and undo.
export async function setKnown(word: Word, card: CardRow | undefined, known: boolean) {
  if (known) {
    if (!card) await markAlreadyKnown(word)
    else await db.cards.update(word.id, { mastered: true, suspended: false })
    await bringBackWord(word.id)
  } else if (card) {
    // Marked known without ever being studied: back to a new word. Otherwise back to learning.
    if (card.alreadyKnown && card.reps <= 1) await db.cards.delete(word.id)
    else await db.cards.update(word.id, { mastered: false, alreadyKnown: false, correctDays: 0, due: Date.now() })
    await recordProgress()
  }
}

// When every word of the current level (in the chosen categories) has been started, move the
// level up by itself, so listening, speaking and dialogues follow too. Returns the new level.
export async function advanceLevelIfDone(): Promise<Level | null> {
  const s = await getSettings()
  if (!s.level) return null
  const known = new Set((await db.cards.toArray()).map((c) => c.wordId))
  const left = (lvl: Level) => BUILTIN_WORDS.some((w) => w.level === lvl && !known.has(w.id) && s.categories.includes(w.cat))
  if (left(s.level)) return null
  const next = AVAILABLE_LEVELS.slice(AVAILABLE_LEVELS.indexOf(s.level) + 1).find(left)
  if (!next) return null
  await saveSettings({ level: next })
  return next
}

// Keeps today's row up to date: what was done and how much the plan held in total.
export async function recordProgress() {
  const p = await buildPlan()
  const done = p.reviewsDone + p.learnedToday
  const prev = await db.days.get(today())
  const row: DayRow = { ...prev, date: today(), done, planned: done + p.due.length + p.fresh.length }
  await db.days.put(row)
}

// Adds more new words to today, beyond the daily plan.
export async function addExtraNew(count: number) {
  const date = today()
  const prev = (await db.days.get(date)) ?? { date, planned: 0, done: 0 }
  await db.days.put({ ...prev, extraNew: (prev.extraNew ?? 0) + count })
}

// A day counts towards the streak when at least 60% of its plan was done.
export function dayMet(d: DayRow) {
  return d.done > 0 && d.done >= 0.6 * d.planned
}

export function streak(days: DayRow[]): number {
  const met = new Set(days.filter(dayMet).map((d) => d.date))
  const d = new Date()
  if (!met.has(today(d))) d.setDate(d.getDate() - 1)
  let n = 0
  while (met.has(today(d))) {
    n++
    d.setDate(d.getDate() - 1)
  }
  return n
}
