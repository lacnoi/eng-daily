// Speaking practice, checked by speech recognition word by word.
// repeat: the app says a sentence and the learner says it back.
// translate: the learner sees a Thai sentence and says it in English from memory.
// They may try again before looking at the answer; tries after the answer is shown
// are repeat practice and do not count towards the score.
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
// Stop listening after this much silence, so a pause to think does not cut the sentence off.
const SILENCE_MS = 2500

type Try = { heard: string; score: number }

const best = (tries: Try[]) => (tries.length ? Math.max(...tries.map((t) => t.score)) : 0)

export default function Speak({ task, onClose }: { task: SpeakTask; onClose: () => void }) {
  const translate = task === 'translate'
  const [items, setItems] = useState<SpeakItem[] | null>(null)
  const [i, setI] = useState(0)
  const [speed, setSpeed] = useState(1)
  const [hide, setHide] = useState(() => localStorage.getItem(HIDE_KEY) === '1')
  const [live, setLive] = useState('')
  const [listening, setListening] = useState(false)
  const [error, setError] = useState('')
  // answers: tries before the English is shown (these are scored); repeats: tries after.
  const [answers, setAnswers] = useState<Try[]>([])
  const [repeats, setRepeats] = useState<Try[]>([])
  const [revealed, setRevealed] = useState(false)
  const [hint, setHint] = useState(false)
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
    const isRepeat = translate && revealed
    stopRef.current = listen(
      {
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
          if (!heard) return
          const t = { heard, score: compareWords(item.en, heard).score }
          if (isRepeat) setRepeats((r) => [...r, t])
          else {
            setAnswers((a) => [...a, t])
            // A good answer shows the English right away; otherwise they may try again first.
            if (translate && t.score >= SPEAK_PASS) setRevealed(true)
          }
        },
      },
      { silenceMs: SILENCE_MS },
    )
  }

  async function next() {
    if (!item) return
    stopRef.current?.()
    const done = answers.length > 0 || (translate && revealed)
    if (done) {
      const score = translate && selfOk ? 100 : best(answers)
      setScores((s) => [...s, score])
      await db.attempts.add({
        mode: modeOfTask(task),
        itemId: item.id,
        score,
        answer: answers[answers.length - 1]?.heard ?? '',
        createdAt: Date.now(),
      })
    }
    setAnswers([])
    setRepeats([])
    setRevealed(false)
    setLive('')
    setError('')
    setHint(false)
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

  const lastAnswer = answers[answers.length - 1]
  const lastRepeat = repeats[repeats.length - 1]
  // The coloured sentence always belongs to the try described right under it.
  const shown = lastRepeat ?? lastAnswer
  const check = shown ? compareWords(item.en, shown.heard) : null
  const showEnglish = translate ? revealed : !hide || answers.length > 0
  const answerScore = best(answers)
  const passed = translate ? selfOk || answerScore >= SPEAK_PASS : (lastAnswer?.score ?? 0) >= SPEAK_PASS
  const canMoveOn = answers.length > 0 || (translate && revealed)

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
        {translate && !revealed && (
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
        {(!translate || revealed) && (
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
          ? 'กำลังฟัง… พูดจบแล้วรอสักครู่ หรือกดไมค์อีกครั้งเพื่อจบ'
          : translate
            ? revealed
              ? 'กดไมค์เพื่อพูดตามเฉลย'
              : answers.length
                ? 'กดไมค์เพื่อพูดใหม่'
                : 'กดไมค์ แล้วพูดประโยคนี้เป็นภาษาอังกฤษ'
            : answers.length
              ? 'กดไมค์เพื่อพูดอีกครั้ง'
              : 'กดไมค์ แล้วพูดตาม'}
      </p>
      {listening && live && <p className="center-text">{live}</p>}
      {error && !listening && <p className="bad center-text">{error}</p>}

      {translate && !revealed && !listening && (
        <button className="ghost" onClick={() => setRevealed(true)}>
          {answers.length ? 'ดูเฉลย' : 'นึกไม่ออก ดูเฉลย'}
        </button>
      )}

      {lastAnswer && !listening && (
        <section className="card">
          {translate ? (
            <>
              {!revealed ? (
                <p>ยังไม่ตรงกับเฉลย ({lastAnswer.score}%) ลองพูดใหม่ หรือกดดูเฉลย</p>
              ) : (
                <p className={passed ? 'good' : ''}>
                  {selfOk
                    ? 'นับว่าผ่าน'
                    : answerScore === 100
                      ? 'ตรงกับเฉลยทุกคำ เยี่ยมมาก'
                      : passed
                        ? `ใกล้เคียงเฉลยมาก ${answerScore}%`
                        : `คำตอบของคุณตรงกับเฉลย ${answerScore}%`}
                </p>
              )}
              <p className="small">
                คำตอบของคุณ: {lastAnswer.heard} ({lastAnswer.score}%)
              </p>
              {lastRepeat && (
                <p className="small">
                  พูดตามเฉลย: {lastRepeat.heard} ({lastRepeat.score}%)
                </p>
              )}
              {revealed && (
                <p className="small">
                  {lastRepeat ? 'สีบนประโยคคือผลของการพูดตามเฉลยครั้งล่าสุด' : 'คำที่ขีดเส้นแดงคือคำที่ไม่ตรงกับเฉลย'}
                </p>
              )}
              {revealed && !passed && (
                <>
                  <p className="small">ประโยคภาษาอังกฤษพูดได้หลายแบบ ถ้าความหมายเหมือนเฉลย นับว่าผ่านได้</p>
                  <button onClick={() => setSelfOk(true)}>ความหมายเหมือนกัน นับว่าผ่าน</button>
                </>
              )}
            </>
          ) : (
            <>
              <p className={passed ? 'good' : ''}>
                {lastAnswer.score === 100
                  ? 'ชัดทุกคำ เยี่ยมมาก'
                  : passed
                    ? `ดีมาก ถูก ${lastAnswer.score}%`
                    : `ได้ ${lastAnswer.score}% คำที่ขีดเส้นแดง เครื่องยังฟังไม่ออก ลองฟังแล้วพูดอีกครั้ง`}
              </p>
              <p className="small">เครื่องได้ยินว่า: {lastAnswer.heard}</p>
              {answers.length > 1 && (
                <p className="small">
                  พูดไปแล้ว {answers.length} ครั้ง ดีที่สุด {answerScore}%
                </p>
              )}
            </>
          )}
        </section>
      )}

      {translate && revealed && !lastAnswer && lastRepeat && !listening && (
        <section className="card">
          <p className="small">
            พูดตามเฉลย: {lastRepeat.heard} ({lastRepeat.score}%)
          </p>
        </section>
      )}

      <button className={canMoveOn ? 'primary big-bottom' : 'ghost big-bottom'} disabled={listening} onClick={next}>
        {canMoveOn ? 'ประโยคต่อไป' : 'ข้ามประโยคนี้'}
      </button>
    </div>
  )
}
