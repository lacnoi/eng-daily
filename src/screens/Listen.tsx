// Listening practice: hear a sentence, then pick its meaning or type what you heard.
import { useEffect, useState } from 'react'
import { db } from '../data/db'
import { buildListeningSet, type ListenItem, type ListenMode } from '../data/listening'
import { compareWords } from '../speech/compare'
import { say } from '../speech/say'
import { ttsSupported } from '../speech/tts'
import { TopBar } from './Placement'
import { SpeakButton } from './Session'

const SPEEDS = [0.75, 1, 1.25]

type Result = { score: number; typed?: string; picked?: number }

export default function Listen({ mode, onClose }: { mode: ListenMode; onClose: () => void }) {
  const [items, setItems] = useState<ListenItem[] | null>(null)
  const [i, setI] = useState(0)
  const [speed, setSpeed] = useState(1)
  const [typed, setTyped] = useState('')
  const [result, setResult] = useState<Result | null>(null)
  const [scores, setScores] = useState<number[]>([])

  useEffect(() => {
    buildListeningSet(mode).then(setItems)
  }, [mode])

  const item = items?.[i]

  // Each sentence plays by itself when it appears.
  useEffect(() => {
    if (item) say(item.en, speed)
    // Only when the sentence changes, not when the speed does.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [item])

  async function submit(r: Result) {
    if (!item) return
    setResult(r)
    setScores((s) => [...s, r.score])
    await db.attempts.add({
      mode: `listen-${item.kind}`,
      itemId: item.id,
      score: r.score,
      answer: r.typed ?? String(r.picked ?? ''),
      createdAt: Date.now(),
    })
  }

  function next() {
    setResult(null)
    setTyped('')
    setI((n) => n + 1)
  }

  if (!ttsSupported())
    return (
      <div className="page">
        <TopBar onClose={onClose} progress={0} />
        <p className="bad">เบราว์เซอร์นี้อ่านออกเสียงไม่ได้ จึงฝึกฟังไม่ได้</p>
      </div>
    )
  if (!items) return null

  if (!item) {
    const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0
    return (
      <div className="page">
        <section className="card center">
          <p className="done-mark">✓</p>
          <h2>ฝึกฟังครบ {items.length} ประโยค</h2>
          <p className="small">คะแนนเฉลี่ย {avg}%</p>
          <button className="primary" onClick={onClose}>
            กลับ
          </button>
        </section>
      </div>
    )
  }

  const check = item.kind === 'dictation' && result ? compareWords(item.en, result.typed ?? '') : null

  return (
    <div className="page">
      <TopBar onClose={onClose} progress={i / items.length} />
      <p className="small">
        {item.kind === 'meaning' ? 'ฟังแล้วเลือกความหมาย' : item.kind === 'sentence' ? 'ฟังแล้วเลือกประโยคที่ได้ยิน' : 'ฟังแล้วพิมพ์ตาม'} · ข้อ {i + 1}/{items.length}
      </p>

      <section className="card center">
        <button className="play-big" onClick={() => say(item.en, speed)} aria-label="เล่นซ้ำ">
          🔊
        </button>
        <div className="chips">
          {SPEEDS.map((s) => (
            <button key={s} className={s === speed ? 'chip on' : 'chip'} onClick={() => setSpeed(s)}>
              {s}×
            </button>
          ))}
        </div>
        {result && (
          <div className="reveal">
            {check ? (
              <p className="words">
                {check.marks.map((m, k) => (
                  <span key={k} className={m.ok ? 'w ok' : 'w miss'}>
                    {m.word}
                  </span>
                ))}
              </p>
            ) : (
              <p className="said">{item.en}</p>
            )}
            <SpeakButton text={item.en} />
            <p className="small">{item.th}</p>
          </div>
        )}
      </section>

      {item.kind !== 'dictation' && (
        <div className={item.kind === 'sentence' ? 'options en' : 'options'}>
          {item.options!.map((o, n) => {
            const cls = !result ? '' : n === item.answer ? 'right' : n === result.picked ? 'wrong' : 'dim'
            return (
              <button key={n} className={cls} disabled={!!result} onClick={() => submit({ picked: n, score: n === item.answer ? 100 : 0 })}>
                {o}
              </button>
            )
          })}
        </div>
      )}

      {item.kind === 'dictation' && !result && (
        <div className="form dictation">
          <textarea
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="พิมพ์ประโยคที่ได้ยิน"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            rows={3}
          />
          <button className="primary" disabled={!typed.trim()} onClick={() => submit({ typed, score: compareWords(item.en, typed).score })}>
            ตรวจคำตอบ
          </button>
          <button className="ghost" onClick={() => submit({ typed: '', score: 0 })}>
            ฟังไม่ออก ดูเฉลย
          </button>
        </div>
      )}

      {result && (
        <>
          <p className={result.score === 100 ? 'good center-text' : 'center-text'}>
            {item.kind !== 'dictation'
              ? result.score === 100
                ? 'ถูกต้อง'
                : 'ยังไม่ถูก ดูคำตอบที่ถูกด้านบน'
              : result.score === 100
                ? 'ถูกทุกคำ'
                : `ถูก ${result.score}% คำสีแดงคือคำที่พลาด`}
          </p>
          {check && result.typed && <p className="small center-text">คุณพิมพ์: {result.typed}</p>}
          <button className="primary big-bottom" onClick={next}>
            ข้อต่อไป
          </button>
        </>
      )}
    </div>
  )
}
