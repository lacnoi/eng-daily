// Flashcard session: reviews due today, today's new words, or both.
import { useEffect, useRef, useState } from 'react'
import { POS_TH, type Word } from '../data/content'
import type { CardRow } from '../data/db'
import { buildPlan, intervalLabel, markAlreadyKnown, previewDue, rate, Rating, State, type Grade } from '../data/study'
import { say } from '../speech/say'
import { ttsSupported } from '../speech/tts'
import { TopBar } from './Placement'

export type SessionMode = 'review' | 'new' | 'all'

type Direction = 'en-th' | 'th-en' | 'audio'
type Item = { word: Word; card?: CardRow; direction: Direction }

// A card that comes back within this time is shown again before the session ends.
const REQUEUE_MS = 20 * 60 * 1000

const GRADES: { grade: Grade; label: string; cls: string }[] = [
  { grade: Rating.Again, label: 'ลืม', cls: 'again' },
  { grade: Rating.Hard, label: 'ยาก', cls: 'hard' },
  { grade: Rating.Good, label: 'จำได้', cls: 'good' },
  { grade: Rating.Easy, label: 'ง่าย', cls: 'easy' },
]

// New and still-learning words are always shown in English first;
// well-learned ones rotate between the three directions.
function pickDirection(card?: CardRow): Direction {
  if (!card || card.state !== State.Review) return 'en-th'
  const dirs: Direction[] = ttsSupported() ? ['en-th', 'th-en', 'audio'] : ['en-th', 'th-en']
  return dirs[Math.floor(Math.random() * dirs.length)]
}

export default function Session({ mode, onClose }: { mode: SessionMode; onClose: () => void }) {
  const [queue, setQueue] = useState<Item[] | null>(null)
  const [total, setTotal] = useState(0)
  const [doneCount, setDoneCount] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const shownAt = useRef(0)
  const spare = useRef<Word[]>([])
  const [skipped, setSkipped] = useState(0)
  const [shownNow, setShownNow] = useState(() => Date.now())

  useEffect(() => {
    buildPlan().then((p) => {
      const reviews: Item[] = mode === 'new' ? [] : p.due.map((d) => ({ ...d, direction: pickDirection(d.card) }))
      const fresh: Item[] = mode === 'review' ? [] : p.fresh.map((word) => ({ word, direction: 'en-th' }))
      const items = [...reviews, ...fresh]
      setQueue(items)
      setTotal(items.length)
      spare.current = p.spare
    })
  }, [mode])

  const item = queue?.[0]

  // Speak the word when a card appears (English-first and audio cards).
  useEffect(() => {
    if (!item) return
    shownAt.current = Date.now()
    setShownNow(shownAt.current)
    if (item.direction !== 'th-en') say(item.word.word)
  }, [item])

  // "Already know it": not counted as a new word; a random unseen word takes its place.
  async function alreadyKnown() {
    if (!item || item.card || !queue) return
    await markAlreadyKnown(item.word)
    const rest = queue.slice(1)
    const pool = spare.current
    const replacement = pool.length ? pool.splice(Math.floor(Math.random() * pool.length), 1)[0] : undefined
    setQueue(replacement ? [...rest, { word: replacement, direction: 'en-th' }] : rest)
    if (!replacement) setTotal((t) => t - 1)
    setSkipped((n) => n + 1)
    setFlipped(false)
  }

  async function answer(grade: Grade) {
    if (!item || !queue) return
    const saved = await rate(item.word, item.card, grade, Date.now() - shownAt.current, item.direction)
    const rest = queue.slice(1)
    const again = saved.due - Date.now() < REQUEUE_MS
    setQueue(again ? [...rest, { word: item.word, card: saved, direction: 'en-th' }] : rest)
    if (!again) setDoneCount((n) => n + 1)
    setFlipped(false)
  }

  // Swipe a turned card: right = remembered, left = forgot.
  const touchX = useRef<number | null>(null)
  const onTouchStart = (e: React.TouchEvent) => (touchX.current = e.touches[0].clientX)
  const onTouchEnd = (e: React.TouchEvent) => {
    if (touchX.current === null || !flipped) return
    const dx = e.changedTouches[0].clientX - touchX.current
    touchX.current = null
    if (dx > 80) answer(Rating.Good)
    else if (dx < -80) answer(Rating.Again)
  }

  if (!queue) return null

  if (!item) {
    return (
      <div className="page">
        <section className="card center">
          <p className="done-mark">✓</p>
          <h2>{total === 0 ? 'ไม่มีบัตรที่ต้องทำตอนนี้' : 'เสร็จชุดนี้แล้ว'}</h2>
          <p className="small">
            {total === 0 ? 'กลับมาใหม่เมื่อถึงรอบทบทวน หรือเรียนคำใหม่จากหน้าวันนี้' : `ทำไป ${total} คำ${skipped ? ` และข้ามคำที่รู้จักแล้ว ${skipped} คำ` : ''} คำที่ตอบ "ลืม" จะกลับมาเร็วขึ้น`}
          </p>
          <button className="primary" onClick={onClose}>
            กลับหน้าวันนี้
          </button>
        </section>
      </div>
    )
  }

  const { word, direction, card } = item
  const previews = previewDue(card, new Date(shownNow))
  const isNew = !card

  return (
    <div className="page session">
      <TopBar onClose={onClose} progress={total ? doneCount / total : 0} />
      <p className="small">
        {isNew ? 'คำใหม่' : card.state === State.Review ? 'ทบทวน' : 'กำลังจำ'} · เหลือ {queue.length} บัตร
      </p>

      <section
        className={flipped ? 'flashcard flipped' : 'flashcard'}
        onClick={() => !flipped && setFlipped(true)}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        <Front word={word} direction={direction} />
        {flipped ? <Back word={word} /> : <p className="hint">แตะเพื่อดูคำตอบ</p>}
      </section>

      {flipped ? (
        <div className="grades">
          {GRADES.map((g) => (
            <button key={g.grade} className={`grade ${g.cls}`} onClick={() => answer(g.grade)}>
              {g.label}
              <span>{intervalLabel(previews[g.grade] - shownNow)}</span>
            </button>
          ))}
        </div>
      ) : (
        <button className="primary big-bottom" onClick={() => setFlipped(true)}>
          ดูคำตอบ
        </button>
      )}
      {isNew && (
        <button className="ghost" onClick={alreadyKnown}>
          รู้จักคำนี้แล้ว ข้ามไปคำอื่น
        </button>
      )}
    </div>
  )
}

function Front({ word, direction }: { word: Word; direction: Direction }) {
  if (direction === 'th-en')
    return (
      <div className="front">
        <p className="small">คำภาษาอังกฤษของ</p>
        <p className="prompt-th">{word.th}</p>
      </div>
    )
  if (direction === 'audio')
    return (
      <div className="front">
        <p className="small">ฟังแล้วนึกความหมาย</p>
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
