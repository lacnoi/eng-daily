// Listen to a short dialogue, answer its questions, then read the transcript.
import { useEffect, useRef, useState } from 'react'
import { CATEGORY_TH } from '../data/content'
import { db } from '../data/db'
import { modeOf, pickDialogue, type Dialogue, type DialogueKind } from '../data/dialogues'
import { sayLine } from '../speech/say'
import { stopSpeaking, ttsSupported } from '../speech/tts'
import { TopBar } from './Placement'

const SPEEDS = [0.75, 1, 1.25]

export default function DialogueListen({ kind, onClose }: { kind: DialogueKind; onClose: () => void }) {
  const [dialogue, setDialogue] = useState<Dialogue | null | undefined>(null)
  const [speed, setSpeed] = useState(1)
  const [playing, setPlaying] = useState<number | null>(null) // index of the line being spoken
  const [picks, setPicks] = useState<(number | undefined)[]>([])
  const [plays, setPlays] = useState(0)
  const run = useRef(0) // bumps to cancel a playback in progress
  const picksRef = useRef<(number | undefined)[]>([]) // latest answers, safe against quick taps

  async function load(excludeId?: string) {
    const d = await pickDialogue(kind, excludeId)
    setDialogue(d)
    picksRef.current = []
    setPicks([])
    setPlays(0)
  }

  useEffect(() => {
    pickDialogue(kind).then(setDialogue)
    // Leaving the screen cancels any playback still running.
    const playback = run
    return () => {
      playback.current++
      stopSpeaking()
    }
  }, [kind])

  async function playAll(from = 0) {
    if (!dialogue) return
    const id = ++run.current
    setPlays((n) => n + 1)
    for (let i = from; i < dialogue.lines.length; i++) {
      if (run.current !== id) return
      setPlaying(i)
      await sayLine(dialogue.lines[i].en, dialogue.lines[i].speaker, speed)
    }
    if (run.current === id) setPlaying(null)
  }

  function stop() {
    run.current++
    stopSpeaking()
    setPlaying(null)
  }

  async function pick(qi: number, option: number) {
    if (!dialogue || picksRef.current[qi] !== undefined) return
    const next = [...picksRef.current]
    next[qi] = option
    picksRef.current = next
    setPicks(next)
    const answered = dialogue.questions.every((_, k) => next[k] !== undefined)
    if (answered) {
      const right = dialogue.questions.filter((q, k) => next[k] === q.answer).length
      await db.attempts.add({
        mode: modeOf(kind),
        itemId: dialogue.id,
        score: Math.round((right / dialogue.questions.length) * 100),
        answer: next.join(','),
        createdAt: Date.now(),
      })
    }
  }

  if (!ttsSupported())
    return (
      <div className="page">
        <TopBar onClose={onClose} progress={0} />
        <p className="bad">เบราว์เซอร์นี้อ่านออกเสียงไม่ได้ จึงฝึกฟังไม่ได้</p>
      </div>
    )
  if (dialogue === null) return null
  if (dialogue === undefined)
    return (
      <div className="page">
        <TopBar onClose={onClose} progress={0} />
        <p className="small">ยังไม่มี{kind === 'meeting' ? 'บทประชุม' : 'บทสนทนา'}สำหรับระดับและหมวดที่เลือก</p>
      </div>
    )

  const answeredCount = picks.filter((p) => p !== undefined).length
  const finished = answeredCount === dialogue.questions.length
  const right = dialogue.questions.filter((q, k) => picks[k] === q.answer).length

  return (
    <div className="page">
      <TopBar onClose={onClose} progress={answeredCount / dialogue.questions.length} />
      <p className="small">
        {kind === 'meeting' ? 'ฟังประชุม' : 'ฟังบทสนทนา'} · {dialogue.level} · {CATEGORY_TH[dialogue.cat]}
      </p>

      <section className="card center">
        <h2>{dialogue.title}</h2>
        <p className="small">
          {dialogue.speakers.join(', ')} · {dialogue.lines.length} บรรทัด
        </p>
        {playing === null ? (
          <button className="play-big" onClick={() => playAll()} aria-label="ฟังบทสนทนา">
            ▶
          </button>
        ) : (
          <button className="play-big" onClick={stop} aria-label="หยุด">
            ■
          </button>
        )}
        <p className="small">
          {playing !== null
            ? `กำลังเล่นบรรทัดที่ ${playing + 1}/${dialogue.lines.length}`
            : plays === 0
              ? 'กดฟัง แล้วตอบคำถามด้านล่าง ฟังซ้ำได้หลายรอบ'
              : `ฟังไปแล้ว ${plays} รอบ`}
        </p>
        <div className="chips">
          {SPEEDS.map((s) => (
            <button key={s} className={s === speed ? 'chip on' : 'chip'} onClick={() => setSpeed(s)}>
              {s}×
            </button>
          ))}
        </div>
      </section>

      {dialogue.questions.map((q, qi) => (
        <section key={qi} className="card">
          <p className="question">
            {qi + 1}. {q.q}
          </p>
          <div className="options">
            {q.options.map((o, n) => {
              const picked = picks[qi]
              const cls = picked === undefined ? '' : n === q.answer ? 'right' : n === picked ? 'wrong' : 'dim'
              return (
                <button key={n} className={cls} disabled={picked !== undefined} onClick={() => pick(qi, n)}>
                  {o}
                </button>
              )
            })}
          </div>
        </section>
      ))}

      {finished && (
        <>
          <p className={right === dialogue.questions.length ? 'good center-text' : 'center-text'}>
            ตอบถูก {right}/{dialogue.questions.length} ข้อ
          </p>
          <section className="card transcript">
            <h2>บทสนทนา</h2>
            {dialogue.lines.map((l, i) => (
              <button key={i} className={playing === i ? 'line on' : 'line'} onClick={() => sayLine(l.en, l.speaker, speed)}>
                <b>{dialogue.speakers[l.speaker]}:</b> {l.en}
                <span className="small">{l.th}</span>
              </button>
            ))}
            <p className="small">แตะบรรทัดเพื่อฟังซ้ำทีละบรรทัด</p>
          </section>
          <button className="primary big-bottom" onClick={() => (stop(), load(dialogue.id))}>
            บทถัดไป
          </button>
        </>
      )}
    </div>
  )
}
