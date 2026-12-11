// Speaking practice, checked by speech recognition word by word.
// repeat: the app says a sentence and the learner says it back.
// translate: the learner sees a Thai sentence and says it in English from memory.
import { useEffect, useRef, useState } from 'react'
import { db } from '../data/db'
import { buildSpeakSet, modeOfTask, SPEAK_PASS, type SpeakItem, type SpeakTask } from '../data/speaking'
import { compareWords } from '../speech/compare'
import { say } from '../speech/say'
import { listen, sttErrorText, sttSupported } from '../speech/stt'
import { stopSpeaking, ttsSupported } from '../speech/tts'
import { TopBar } from './Placement'

const SPEEDS = [0.75, 1]
const HIDE_KEY = 'engdaily.speak.hide'

type Try = { heard: string; score: number }

export default function Speak({ task, onClose }: { task: SpeakTask; onClose: () => void }) {
  const translate = task === 'translate'
  const [items, setItems] = useState<SpeakItem[] | null>(null)
  const [i, setI] = useState(0)
  const [speed, setSpeed] = useState(1)
  const [hide, setHide] = useState(() => localStorage.getItem(HIDE_KEY) === '1')
  const [live, setLive] = useState('')
  const [listening, setListening] = useState(false)
  const [error, setError] = useState('')
  const [tries, setTries] = useState<Try[]>([])
  const [hint, setHint] = useState(false)
  const [gaveUp, setGaveUp] = useState(false)
  const [selfOk, setSelfOk] = useState(false)
  const [scores, setScores] = useState<number[]>([])
  const stopRef = useRef<(() => void) | null>(null)
  const heardRef = useRef('')

  useEffect(() => {
    buildSpeakSet(task).then(setItems)
  }, [task])

  useEffect(() => () => stopRef.current?.(), [])

  const item = items?.[i]

  // Repeat-after plays each sentence when it appears; translate keeps it hidden until answered.
  useEffect(() => {
    if (item && !translate) say(item.en, speed)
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
    // Translate counts the first answer (later tries are repeating the shown answer);
    // repeat-after counts the best try.
    const score = !tries.length
      ? gaveUp
        ? 0
        : null
      : translate
        ? selfOk
          ? 100
          : tries[0].score
        : Math.max(...tries.map((t) => t.score))
    if (score !== null) {
      setScores((s) => [...s, score])
      await db.attempts.add({
        mode: modeOfTask(task),
        itemId: item.id,
        score,
        answer: tries[0]?.heard ?? '',
        createdAt: Date.now(),
      })
    }
    setTries([])
    setLive('')
    setError('')
    setHint(false)
    setGaveUp(false)
    setSelfOk(false)
    setI((n) => n + 1)
  }

  if (!ttsSupported() || !sttSupported())
    return (
      <div className="page">
        <TopBar onClose={onClose} progress={0} />
        <p className="bad">
          เบราว์เซอร์นี้{!ttsSupported() ? 'อ่านออกเสียง' : 'ฟังเสียงพูด'}ไม่ได้ จึงฝึกพูดไม่ได้ ลองเปิดด้วย Chrome
        </p>
      </div>
    )
  if (!items) return null

  if (!item) {
    const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0
    return (
      <div className="page">
        <section className="card center">
          <p className="done-mark">✓</p>
          <h2>
            {translate ? 'แต่งประโยค' : 'พูดตาม'}ครบ {items.length} ประโยค
          </h2>
          {scores.length > 0 && <p className="small">คะแนนเฉลี่ย {avg}%</p>}
          <button className="primary" onClick={onClose}>
            กลับ
          </button>
        </section>
      </div>
    )
  }

  const first = tries[0]
  const last = tries[tries.length - 1]
  const check = last ? compareWords(item.en, last.heard) : null
  const answered = tries.length > 0 || gaveUp
  const showEnglish = translate ? answered : !hide || tries.length > 0
  const passed = translate ? selfOk || (first?.score ?? 0) >= SPEAK_PASS : (last?.score ?? 0) >= SPEAK_PASS

  return (
    <div className="page">
      <TopBar onClose={onClose} progress={i / items.length} />
      <div className="speak-head">
        <p className="small">
          {translate ? 'พูดเป็นภาษาอังกฤษ' : 'ฟังแล้วพูดตาม'} · ข้อ {i + 1}/{items.length}
        </p>
        {!translate && (
          <button className={hide ? 'chip on' : 'chip'} onClick={toggleHide}>
            ซ่อนประโยค
          </button>
        )}
      </div>

      <section className="card center">
        {translate && <p className="speak-th">{item.th}</p>}
        {translate && !answered && (
          <button className="chip" onClick={() => setHint(true)} disabled={hint}>
            {hint ? `คำที่ใช้: ${item.word}` : '💡 ใบ้คำ'}
          </button>
        )}
        {showEnglish ? (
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
          !translate && <p className="small">ฟังให้ดี แล้วพูดตามโดยไม่ดูประโยค</p>
        )}
        {!translate && showEnglish && <p className="small">{item.th}</p>}
        {(!translate || answered) && (
          <div className="speak-play">
            <button onClick={() => say(item.en, speed)}>🔊 {translate ? 'ฟังเฉลย' : 'ฟังอีกครั้ง'}</button>
            {SPEEDS.map((s) => (
              <button key={s} className={s === speed ? 'chip on' : 'chip'} onClick={() => (setSpeed(s), say(item.en, s))}>
                {s === 1 ? 'ปกติ' : 'ช้า'}
              </button>
            ))}
          </div>
        )}
      </section>

      <button
        className={listening ? 'mic-big on' : 'mic-big'}
        onClick={() => (listening ? stopRef.current?.() : startMic())}
        aria-label={listening ? 'หยุดฟัง' : 'กดแล้วพูด'}
      >
        🎤
      </button>
      <p className="center-text small">
        {listening
          ? 'กำลังฟัง… พูดได้เลย'
          : translate
            ? answered
              ? 'กดไมค์เพื่อพูดตามเฉลย'
              : 'กดไมค์ แล้วพูดประโยคนี้เป็นภาษาอังกฤษ'
            : tries.length
              ? 'กดไมค์เพื่อพูดอีกครั้ง'
              : 'กดไมค์ แล้วพูดตาม'}
      </p>
      {listening && live && <p className="center-text">{live}</p>}
      {error && !listening && <p className="bad center-text">{error}</p>}

      {translate && !answered && !listening && (
        <button className="ghost" onClick={() => setGaveUp(true)}>
          นึกไม่ออก ดูเฉลย
        </button>
      )}

      {last && !listening && (
        <section className="card">
          {translate ? (
            <>
              <p className={passed ? 'good' : ''}>
                {selfOk
                  ? 'นับว่าผ่าน'
                  : first.score === 100
                    ? 'ตรงกับเฉลยทุกคำ เยี่ยมมาก'
                    : first.score >= SPEAK_PASS
                      ? `ใกล้เคียงเฉลยมาก ${first.score}%`
                      : `ตรงกับเฉลย ${first.score}% คำที่ขีดเส้นแดงคือคำที่ต่างจากเฉลย`}
              </p>
              <p className="small">คุณพูดว่า: {first.heard}</p>
              {tries.length > 1 && <p className="small">พูดตามเฉลยล่าสุด: {last.heard}</p>}
              {!passed && (
                <>
                  <p className="small">ประโยคภาษาอังกฤษพูดได้หลายแบบ ถ้าความหมายเหมือนเฉลย นับว่าผ่านได้</p>
                  <button onClick={() => setSelfOk(true)}>ความหมายเหมือนกัน นับว่าผ่าน</button>
                </>
              )}
            </>
          ) : (
            <>
              <p className={passed ? 'good' : ''}>
                {last.score === 100
                  ? 'ชัดทุกคำ เยี่ยมมาก'
                  : passed
                    ? `ดีมาก ถูก ${last.score}%`
                    : `ได้ ${last.score}% คำที่ขีดเส้นแดง เครื่องยังฟังไม่ออก ลองฟังแล้วพูดอีกครั้ง`}
              </p>
              <p className="small">เครื่องได้ยินว่า: {last.heard}</p>
              {tries.length > 1 && (
                <p className="small">
                  พูดไปแล้ว {tries.length} ครั้ง ดีที่สุด {Math.max(...tries.map((t) => t.score))}%
                </p>
              )}
            </>
          )}
        </section>
      )}

      <button className={answered ? 'primary big-bottom' : 'ghost big-bottom'} disabled={listening} onClick={next}>
        {answered ? 'ประโยคต่อไป' : 'ข้ามประโยคนี้'}
      </button>
    </div>
  )
}
