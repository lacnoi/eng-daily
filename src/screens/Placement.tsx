// Placement test: vocabulary and listening questions, one level at a time from A1 up.
// It stops at the first level where more than half the answers are wrong and places the learner there.
import { useEffect, useMemo, useState } from 'react'
import { AVAILABLE_LEVELS, BUILTIN_WORDS, LEVEL_TH, type Level, type Word } from '../data/content'
import { db, saveSettings } from '../data/db'
import { say } from '../speech/say'
import { ttsSupported } from '../speech/tts'

const VOCAB_PER_LEVEL = 10
const LISTEN_PER_LEVEL = 3

type Question = { level: Level; kind: 'vocab' | 'listen'; prompt: string; options: string[]; answer: number }

function shuffle<T>(a: T[]): T[] {
  const b = [...a]
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[b[i], b[j]] = [b[j], b[i]]
  }
  return b
}

function withOptions(level: Level, kind: Question['kind'], prompt: string, right: string, pool: string[]): Question {
  const wrong = shuffle(pool.filter((p) => p !== right)).slice(0, 3)
  const options = shuffle([right, ...wrong])
  return { level, kind, prompt, options, answer: options.indexOf(right) }
}

function questionsFor(level: Level): Question[] {
  const words = shuffle(BUILTIN_WORDS.filter((w) => w.level === level))
  const meanings = words.map((w) => w.th)
  const vocab = words
    .slice(0, VOCAB_PER_LEVEL)
    .map((w) => withOptions(level, 'vocab', w.word, w.th, meanings))
  if (!ttsSupported()) return vocab
  // Listening: hear an example sentence, pick its meaning.
  const sentences = words.slice(VOCAB_PER_LEVEL).map((w: Word) => w.ex[0])
  const thai = sentences.map((s) => s.th)
  const listen = sentences
    .slice(0, LISTEN_PER_LEVEL)
    .map((s) => withOptions(level, 'listen', s.en, s.th, thai))
  return [...vocab, ...listen]
}

export default function Placement({ onClose }: { onClose: () => void }) {
  const [levelIndex, setLevelIndex] = useState(0)
  const level = AVAILABLE_LEVELS[levelIndex]
  const questions = useMemo(() => questionsFor(level), [level])
  const [i, setI] = useState(0)
  const [wrong, setWrong] = useState(0)
  const [right, setRight] = useState(0)
  const [result, setResult] = useState<Level | null>(null)
  const [started, setStarted] = useState(false)

  const q = questions[i]

  // Listening questions play by themselves; the button replays.
  useEffect(() => {
    if (started && q?.kind === 'listen') say(q.prompt)
  }, [started, q])

  const total = AVAILABLE_LEVELS.length * questions.length
  const asked = levelIndex * questions.length + i

  async function finish(placed: Level, score: number) {
    await db.levelTests.add({ kind: 'placement', level: placed, score, total: asked + 1, createdAt: Date.now() })
    setResult(placed)
  }

  function pick(choice: number) {
    const ok = choice === q.answer
    const w = wrong + (ok ? 0 : 1)
    const r = right + (ok ? 1 : 0)
    setWrong(w)
    setRight(r)
    if (w > questions.length / 2) return finish(level, r) // too hard: learn at this level
    if (i + 1 < questions.length) return setI(i + 1)
    // Passed this level: move up, or stop at the highest level available.
    if (levelIndex + 1 < AVAILABLE_LEVELS.length) {
      setLevelIndex(levelIndex + 1)
      setI(0)
      setWrong(0)
      return
    }
    finish(level, r)
  }

  if (result) {
    const top = result === AVAILABLE_LEVELS[AVAILABLE_LEVELS.length - 1]
    return (
      <div className="page">
        <section className="card center">
          <p className="eyebrow">ผลแบบทดสอบ</p>
          <p className="big-level">{result}</p>
          <h2>{LEVEL_TH[result]}</h2>
          <p className="small">
            ตอบถูก {right} ข้อ แอปจะเริ่มคำใหม่จากระดับ {result}
            {top && ' ซึ่งเป็นระดับสูงสุดที่มีในเวอร์ชันนี้ (ระดับที่สูงกว่านี้จะตามมา)'}
          </p>
          <button
            className="primary"
            onClick={async () => {
              await saveSettings({ level: result })
              onClose()
            }}
          >
            เริ่มเรียนระดับ {result}
          </button>
        </section>
      </div>
    )
  }

  if (!started) {
    return (
      <div className="page">
        <TopBar onClose={onClose} progress={0} />
        <section className="card">
          <h2>แบบทดสอบวัดระดับ</h2>
          <p className="small">
            มีทั้งคำศัพท์และการฟัง ข้อไหนไม่รู้ให้กด "ไม่รู้" ดีกว่าเดา ผลจะได้ตรงกับระดับจริง เปิดเสียงมือถือไว้ด้วย
          </p>
          <button className="primary" onClick={() => setStarted(true)}>
            เริ่มทำ
          </button>
        </section>
      </div>
    )
  }

  return (
    <div className="page">
      <TopBar onClose={onClose} progress={asked / total} />
      <p className="small">
        ระดับ {level} · ข้อ {i + 1}/{questions.length}
      </p>
      <section className="card">
        {q.kind === 'vocab' ? (
          <>
            <p className="small">คำนี้แปลว่าอะไร</p>
            <p className="prompt-word">{q.prompt}</p>
          </>
        ) : (
          <>
            <p className="small">ฟังประโยค แล้วเลือกความหมาย</p>
            <button className="play-big" onClick={() => say(q.prompt)}>
              ▶ ฟัง
            </button>
          </>
        )}
      </section>
      <div className="options">
        {q.options.map((o, n) => (
          <button key={`${i}-${n}`} onClick={() => pick(n)}>
            {o}
          </button>
        ))}
        <button className="ghost" onClick={() => pick(-1)}>
          ไม่รู้
        </button>
      </div>
    </div>
  )
}

export function TopBar({ onClose, progress }: { onClose: () => void; progress: number }) {
  return (
    <div className="topbar">
      <button className="icon" onClick={onClose} aria-label="ปิด">
        ✕
      </button>
      <div className="progress">
        <div style={{ width: `${Math.round(progress * 100)}%` }} />
      </div>
    </div>
  )
}
