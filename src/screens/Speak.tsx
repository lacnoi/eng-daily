// Repeat-after practice: the app says a sentence, the learner says it back, and each
// word is marked by whether speech recognition heard it.
import { useEffect, useRef, useState } from 'react'
import { db } from '../data/db'
import { buildSpeakSet, SPEAK_MODE, SPEAK_PASS, type SpeakItem } from '../data/speaking'
import { compareWords } from '../speech/compare'
import { say } from '../speech/say'
import { listen, sttErrorText, sttSupported } from '../speech/stt'
import { stopSpeaking, ttsSupported } from '../speech/tts'
import { TopBar } from './Placement'

const SPEEDS = [0.75, 1]
const HIDE_KEY = 'engdaily.speak.hide'

type Try = { heard: string; score: number }

export default function Speak({ onClose }: { onClose: () => void }) {
  const [items, setItems] = useState<SpeakItem[] | null>(null)
  const [i, setI] = useState(0)
  const [speed, setSpeed] = useState(1)
  const [hide, setHide] = useState(() => localStorage.getItem(HIDE_KEY) === '1')
  const [live, setLive] = useState('')
  const [listening, setListening] = useState(false)
  const [error, setError] = useState('')
  const [tries, setTries] = useState<Try[]>([])
  const [best, setBest] = useState<number[]>([])
  const stopRef = useRef<(() => void) | null>(null)
  const heardRef = useRef('')

  useEffect(() => {
    buildSpeakSet().then(setItems)
  }, [])

  useEffect(() => () => stopRef.current?.(), [])

  const item = items?.[i]

  useEffect(() => {
    if (item) say(item.en, speed)
    // Only when the sentence changes, not when the speed does.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [item])

  function toggleHide() {
    localStorage.setItem(HIDE_KEY, hide ? '0' : '1')
    setHide(!hide)
  }

  function startMic() {
    if (!item || listening) return
    stopSpeaking()
    setError('')
    setLive('')
    heardRef.current = ''
    setListening(true)
    stopRef.current = listen({
      onHeard: (h) => {
        heardRef.current = h.text
        setLive(h.text)
      },
      onError: (code) => {
        if (code !== 'aborted') setError(sttErrorText[code] ?? `ฟังไม่สำเร็จ (${code})`)
      },
      onEnd: () => {
        setListening(false)
        stopRef.current = null
        const heard = heardRef.current
        if (heard) setTries((t) => [...t, { heard, score: compareWords(item.en, heard).score }])
      },
    })
  }

  async function next() {
    if (!item) return
    stopRef.current?.()
    if (tries.length) {
      const top = Math.max(...tries.map((t) => t.score))
      setBest((b) => [...b, top])
      await db.attempts.add({
        mode: SPEAK_MODE,
        itemId: item.id,
        score: top,
        answer: tries[tries.length - 1].heard,
        createdAt: Date.now(),
      })
    }
    setTries([])
    setLive('')
    setError('')
    setI((n) => n + 1)
  }

  if (!ttsSupported() || !sttSupported())
    return (
      <div className="page">
        <TopBar onClose={onClose} progress={0} />
        <p className="bad">เบราว์เซอร์นี้{!ttsSupported() ? 'อ่านออกเสียง' : 'ฟังเสียงพูด'}ไม่ได้ จึงฝึกพูดตามไม่ได้ ลองเปิดด้วย Chrome</p>
      </div>
    )
  if (!items) return null

  if (!item) {
    const avg = best.length ? Math.round(best.reduce((a, b) => a + b, 0) / best.length) : 0
    return (
      <div className="page">
        <section className="card center">
          <p className="done-mark">✓</p>
          <h2>พูดตามครบ {items.length} ประโยค</h2>
          {best.length > 0 && <p className="small">ความแม่นยำเฉลี่ย {avg}%</p>}
          <button className="primary" onClick={onClose}>
            กลับ
          </button>
        </section>
      </div>
    )
  }

  const last = tries[tries.length - 1]
  const check = last ? compareWords(item.en, last.heard) : null
  const showText = !hide || tries.length > 0

  return (
    <div className="page">
      <TopBar onClose={onClose} progress={i / items.length} />
      <div className="speak-head">
        <p className="small">ฟังแล้วพูดตาม · ข้อ {i + 1}/{items.length}</p>
        <button className={hide ? 'chip on' : 'chip'} onClick={toggleHide}>
          ซ่อนประโยค
        </button>
      </div>

      <section className="card center">
        {showText ? (
          check ? (
            <p className="words speak-target">
              {check.marks.map((m, k) => (
                <span key={k} className={m.ok ? 'w ok' : 'w miss'}>
                  {m.word}
                </span>
              ))}
            </p>
          ) : (
            <p className="said speak-target">{item.en}</p>
          )
        ) : (
          <p className="small">ฟังให้ดี แล้วพูดตามโดยไม่ดูประโยค</p>
        )}
        {showText && <p className="small">{item.th}</p>}
        <div className="speak-play">
          <button onClick={() => say(item.en, speed)}>🔊 ฟังอีกครั้ง</button>
          {SPEEDS.map((s) => (
            <button key={s} className={s === speed ? 'chip on' : 'chip'} onClick={() => (setSpeed(s), say(item.en, s))}>
              {s === 1 ? 'ปกติ' : 'ช้า'}
            </button>
          ))}
        </div>
      </section>

      <button
        className={listening ? 'mic-big on' : 'mic-big'}
        onClick={() => (listening ? stopRef.current?.() : startMic())}
        aria-label={listening ? 'หยุดฟัง' : 'กดแล้วพูด'}
      >
        🎤
      </button>
      <p className="center-text small">{listening ? 'กำลังฟัง… พูดประโยคนี้ได้เลย' : tries.length ? 'กดไมค์เพื่อพูดอีกครั้ง' : 'กดไมค์ แล้วพูดตาม'}</p>
      {listening && live && <p className="center-text">{live}</p>}
      {error && !listening && <p className="bad center-text">{error}</p>}

      {last && !listening && (
        <section className="card">
          <p className={last.score >= SPEAK_PASS ? 'good' : ''}>
            {last.score === 100 ? 'ชัดทุกคำ เยี่ยมมาก' : last.score >= SPEAK_PASS ? `ดีมาก ถูก ${last.score}%` : `ได้ ${last.score}% คำที่ขีดเส้นแดง เครื่องยังฟังไม่ออก ลองฟังแล้วพูดอีกครั้ง`}
          </p>
          <p className="small">เครื่องได้ยินว่า: {last.heard}</p>
          {tries.length > 1 && <p className="small">พูดไปแล้ว {tries.length} ครั้ง ดีที่สุด {Math.max(...tries.map((t) => t.score))}%</p>}
        </section>
      )}

      <button className={tries.length ? 'primary big-bottom' : 'ghost big-bottom'} disabled={listening} onClick={next}>
        {tries.length ? 'ประโยคต่อไป' : 'ข้ามประโยคนี้'}
      </button>
    </div>
  )
}
