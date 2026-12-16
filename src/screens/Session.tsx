// Flashcard session: reviews due today, today's new words, or both.
import { useEffect, useRef, useState } from 'react'
import { POS_TH, type Word } from '../data/content'
import type { CardRow } from '../data/db'
import { allWords, buildPlan, CORRECT_DAYS_TO_KNOW, markAlreadyKnown, putOffWord, rate, Rating, State } from '../data/study'
import { say } from '../speech/say'
import { ttsSupported } from '../speech/tts'
import { TopBar } from './Placement'

export type SessionMode = 'review' | 'new' | 'all'

type Direction = 'en-th' | 'audio'
type Item = { word: Word; card?: CardRow; direction: Direction; options?: string[] }

// A card that comes back within this time is shown again before the session ends.
const REQUEUE_MS = 20 * 60 * 1000

function shuffle<T>(a: T[]): T[] {
  const b = [...a]
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[b[i], b[j]] = [b[j], b[i]]
  }
  return b
}

// Four Thai meanings: the right one and three from other words, same level and part of
// speech where possible so the answer can't be guessed from the form.
function meaningOptions(word: Word, all: Word[]): string[] {
  const others = all.filter((w) => w.id !== word.id && w.th !== word.th)
  const close = shuffle(others.filter((w) => w.level === word.level && w.pos === word.pos))
  const rest = shuffle(others)
  const wrong: string[] = []
  for (const w of [...close, ...rest]) {
    if (wrong.length === 3) break
    if (!wrong.includes(w.th)) wrong.push(w.th)
  }
  return shuffle([word.th, ...wrong])
}

// Words still being learned are shown in English; ones already reviewed on another day
// sometimes as audio only.
function pickDirection(card?: CardRow): Direction {
  if (!card || card.state !== State.Review || !ttsSupported()) return 'en-th'
  return Math.random() < 0.5 ? 'en-th' : 'audio'
}

export default function Session({ mode, onClose }: { mode: SessionMode; onClose: () => void }) {
  const [queue, setQueue] = useState<Item[] | null>(null)
  const [total, setTotal] = useState(0)
  const [doneCount, setDoneCount] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const [saved, setSaved] = useState<CardRow | null>(null)
  const shownAt = useRef(0)
  const spare = useRef<Word[]>([])
  const words = useRef<Word[]>([])
  const [skipped, setSkipped] = useState(0)
  const [putOff, setPutOff] = useState(0)

  const quizItem = (word: Word, card: CardRow): Item => ({
    word,
    card,
    direction: pickDirection(card),
    options: meaningOptions(word, words.current),
  })

  useEffect(() => {
    Promise.all([buildPlan(), allWords()]).then(([p, all]) => {
      words.current = all
      const reviews: Item[] = mode === 'new' ? [] : p.due.map((d) => quizItem(d.word, d.card))
      const fresh: Item[] = mode === 'review' ? [] : p.fresh.map((word) => ({ word, direction: 'en-th' }))
      const items = [...reviews, ...fresh]
      setQueue(items)
      setTotal(items.length)
      spare.current = p.spare
    })
    // quizItem only reads refs.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [mode])

  const item = queue?.[0]

  // Speak the word when a card appears.
  useEffect(() => {
    if (!item) return
    shownAt.current = Date.now()
    say(item.word.word)
  }, [item])

  // The next unseen word in line takes the place of one that was skipped.
  function replaceCurrent() {
    if (!queue) return
    const rest = queue.slice(1)
    const replacement = spare.current.shift()
    setQueue(replacement ? [...rest, { word: replacement, direction: 'en-th' }] : rest)
    if (!replacement) setTotal((t) => t - 1)
  }

  // "Already know it": not counted as a new word.
  async function alreadyKnown() {
    if (!item || item.card) return
    await markAlreadyKnown(item.word)
    replaceCurrent()
    setSkipped((n) => n + 1)
  }

  // "Later": too hard or not useful now; it comes back after every other new word.
  async function later() {
    if (!item || item.card) return
    await putOffWord(item.word.id)
    replaceCurrent()
    setPutOff((n) => n + 1)
  }

  // Move on, bringing the word back later in this session if it is due again soon.
  function advance(card: CardRow) {
    if (!item || !queue) return
    const rest = queue.slice(1)
    const again = card.due - Date.now() < REQUEUE_MS
    setQueue(again ? [...rest, quizItem(item.word, card)] : rest)
    if (!again) setDoneCount((n) => n + 1)
    setPicked(null)
    setSaved(null)
  }

  // A new word: seen with its meaning, then quizzed later in the session.
  async function learned() {
    if (!item) return
    const card = await rate(item.word, item.card, Rating.Good, Date.now() - shownAt.current, 'intro')
    advance(card)
  }

  async function pick(n: number) {
    if (!item?.options || picked !== null) return
    setPicked(n)
    const correct = item.options[n] === item.word.th
    const card = await rate(
      item.word,
      item.card,
      correct ? Rating.Good : Rating.Again,
      Date.now() - shownAt.current,
      item.direction,
      correct,
    )
    setSaved(card)
  }

  if (!queue) return null

  if (!item) {
    return (
      <div className="page">
        <section className="card center">
          <p className="done-mark">✓</p>
          <h2>{total === 0 ? 'ไม่มีบัตรที่ต้องทำตอนนี้' : 'เสร็จชุดนี้แล้ว'}</h2>
          <p className="small">
            {total === 0
              ? 'กลับมาใหม่เมื่อถึงรอบทบทวน หรือเรียนคำใหม่จากหน้าวันนี้'
              : `ทำไป ${total} คำ${skipped ? ` ข้ามคำที่รู้จักแล้ว ${skipped} คำ` : ''}${putOff ? ` เก็บไว้ทีหลัง ${putOff} คำ` : ''} คำที่ตอบผิดจะกลับมาเร็วขึ้น`}
          </p>
          <button className="primary" onClick={onClose}>
            กลับหน้าวันนี้
          </button>
        </section>
      </div>
    )
  }

  const { word, direction, card, options } = item
  const isNew = !card
  const answered = picked !== null
  const rightIndex = options?.indexOf(word.th) ?? -1
  const days = saved?.correctDays ?? card?.correctDays ?? 0

  return (
    <div className="page session">
      <TopBar onClose={onClose} progress={total ? doneCount / total : 0} />
      <p className="small">
        {isNew ? 'คำใหม่' : 'เลือกความหมาย'} · เหลือ {queue.length} บัตร
        {!isNew && ` · ตอบถูกแล้ว ${days}/${CORRECT_DAYS_TO_KNOW} วัน`}
      </p>

      {isNew ? (
        <>
          <section className="flashcard flipped">
            <Back word={word} />
          </section>
          <button className="primary big-bottom" onClick={learned}>
            จำแล้ว ไปต่อ
          </button>
          <div className="row">
            <button className="ghost" onClick={alreadyKnown}>
              รู้จักคำนี้แล้ว
            </button>
            <button className="ghost" onClick={later}>
              ไว้ทีหลัง
            </button>
          </div>
          <p className="small center-text">"ไว้ทีหลัง" คือคำที่ยากไปหรือยังไม่ได้ใช้ จะกลับมาหลังคำอื่นทั้งหมด</p>
        </>
      ) : (
        <>
          <section className={answered ? 'flashcard flipped' : 'flashcard'}>
            {answered ? <Back word={word} /> : <Front word={word} direction={direction} />}
          </section>
          <div className="options">
            {options!.map((o, n) => {
              const cls = !answered ? '' : n === rightIndex ? 'right' : n === picked ? 'wrong' : 'dim'
              return (
                <button key={n} className={cls} disabled={answered} onClick={() => pick(n)}>
                  {o}
                </button>
              )
            })}
          </div>
          {answered && (
            <>
              <p className={picked === rightIndex ? 'good center-text' : 'center-text'}>
                {picked === rightIndex
                  ? saved?.mastered
                    ? `ถูกครบ ${CORRECT_DAYS_TO_KNOW} วันแล้ว ถือว่ารู้คำนี้แล้ว`
                    : 'ถูกต้อง'
                  : 'ยังไม่ถูก นับวันใหม่ตั้งแต่ศูนย์'}
              </p>
              <button className="primary big-bottom" disabled={!saved} onClick={() => saved && advance(saved)}>
                ต่อไป
              </button>
            </>
          )}
        </>
      )}
    </div>
  )
}

function Front({ word, direction }: { word: Word; direction: Direction }) {
  if (direction === 'audio')
    return (
      <div className="front">
        <p className="small">ฟังแล้วเลือกความหมาย</p>
        <button
          className="play-big"
          onClick={(e) => {
            e.stopPropagation()
            say(word.word)
          }}
        >
          🔊
        </button>
      </div>
    )
  return (
    <div className="front">
      <p className="prompt-word">{word.word}</p>
      <SpeakButton text={word.word} />
    </div>
  )
}

function Back({ word }: { word: Word }) {
  return (
    <div className="back">
      <p className="back-word">
        {word.word} <SpeakButton text={word.word} />
      </p>
      <p className="small">
        {word.ipa} · {POS_TH[word.pos] ?? word.pos}
      </p>
      <p className="back-th">{word.th}</p>
      {word.ex.map((ex) => (
        <div key={ex.en} className="example">
          <p>
            {ex.en} <SpeakButton text={ex.en} />
          </p>
          <p className="small">{ex.th}</p>
        </div>
      ))}
    </div>
  )
}

export function SpeakButton({ text }: { text: string }) {
  if (!ttsSupported()) return null
  return (
    <button
      className="speak"
      aria-label="ฟังเสียง"
      onClick={(e) => {
        e.stopPropagation()
        say(text)
      }}
    >
      🔊
    </button>
  )
}
