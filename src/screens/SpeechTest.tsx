import { useEffect, useMemo, useRef, useState } from 'react'
import { englishVoices, loadVoices, speak, stopSpeaking, ttsSupported } from '../speech/tts'
import { listen, sttErrorText, sttSupported, type Heard } from '../speech/stt'
import { recorderSupported, startRecording, type Recording } from '../speech/recorder'
import { compareWords } from '../speech/compare'
import './SpeechTest.css'

// Phase 0: one page that checks the three audio features on the real phone
// before the rest of the app is built on top of them.

const SENTENCES = [
  { level: 'A1', text: 'Could I have a glass of water, please?' },
  { level: 'A2', text: 'What time does the train leave for the airport?' },
  { level: 'B1', text: "I'm afraid we need to postpone the meeting until Friday." },
  { level: 'B2', text: 'Would you mind sending me the updated figures before lunch?' },
]

type Verdict = 'pass' | 'fail'
type Results = Record<string, Verdict | undefined>

// Details that go into the copied report, so a test on the phone can be judged from here.
type Attempt = { level: string; score: number; heard: string }
type VoiceInfo = { total: number; english: number; langs: string[] }
type Diag = { attempts: Attempt[]; voices?: VoiceInfo }

const STORE_KEY = 'engdaily.phase0'
const DIAG_KEY = 'engdaily.phase0.diag'
// Clear speech counts as recognised well enough when the average over attempts reaches this.
const ACCURACY_PASS = 70

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function average(attempts: Attempt[]): number {
  return Math.round(attempts.reduce((sum, a) => sum + a.score, 0) / attempts.length)
}

export default function SpeechTest({ onClose }: { onClose: () => void }) {
  const [results, setResults] = useState<Results>(() => loadJson<Results>(STORE_KEY, {}))
  const mark = (key: string, v: Verdict) => setResults((r) => ({ ...r, [key]: v }))
  useEffect(() => localStorage.setItem(STORE_KEY, JSON.stringify(results)), [results])

  const [diag, setDiag] = useState<Diag>(() => loadJson<Diag>(DIAG_KEY, { attempts: [] }))
  useEffect(() => localStorage.setItem(DIAG_KEY, JSON.stringify(diag)), [diag])

  const [sentence, setSentence] = useState(0)
  const target = SENTENCES[sentence].text
  const level = SENTENCES[sentence].level

  function addAttempt(a: Attempt) {
    setDiag((d) => ({ ...d, attempts: [...d.attempts, a].slice(-10) }))
  }

  // Accuracy is judged over all attempts, so it is derived here rather than stored.
  const allResults: Results = {
    ...results,
    'stt.accurate': diag.attempts.length ? (average(diag.attempts) >= ACCURACY_PASS ? 'pass' : 'fail') : undefined,
  }

  function reset() {
    setResults({})
    setDiag((d) => ({ attempts: [], voices: d.voices }))
  }

  return (
    <main className="page">
      <header>
        <button className="link-back" onClick={onClose}>
          ← กลับ
        </button>
        <p className="eyebrow">EngDaily · ทดสอบเสียง</p>
        <h1>ทดสอบเสียงบนมือถือ</h1>
        <p className="lead">ลองทีละส่วนจากบนลงล่าง แล้วกดผลการทดสอบ ส่วนที่ระบบเช็กเองได้จะขึ้นผลให้อัตโนมัติ</p>
      </header>

      <section className="card">
        <h2>ประโยคที่ใช้ทดสอบ</h2>
        <div className="chips">
          {SENTENCES.map((s, i) => (
            <button key={s.level} className={i === sentence ? 'chip on' : 'chip'} onClick={() => setSentence(i)}>
              {s.level}
            </button>
          ))}
        </div>
        <p className="target">{target}</p>
      </section>

      <EnvCheck mark={mark} />
      <TtsTest target={target} results={results} mark={mark} onVoices={(voices) => setDiag((d) => ({ ...d, voices }))} />
      <SttTest target={target} level={level} results={results} mark={mark} attempts={diag.attempts} onAttempt={addAttempt} />
      <RecordTest target={target} results={results} mark={mark} />
      <Summary results={allResults} diag={diag} onReset={reset} />
    </main>
  )
}

type TestProps = { target: string; results: Results; mark: (key: string, v: Verdict) => void }

function EnvCheck({ mark }: { mark: TestProps['mark'] }) {
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const secure = window.isSecureContext
  const installed = window.matchMedia('(display-mode: standalone)').matches

  useEffect(() => {
    mark('env.https', secure ? 'pass' : 'fail')
    // Ask the browser not to clear our data under storage pressure (works best once installed).
    navigator.storage?.persist?.().then((ok) => {
      setPersisted(ok)
      mark('env.persist', ok ? 'pass' : 'fail')
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <section className="card">
      <h2>0. สภาพแวดล้อม</h2>
      <ul className="facts">
        <li>
          <Dot ok={secure} /> เปิดผ่าน https {secure ? '' : '(ไมค์จะใช้ไม่ได้)'}
        </li>
        <li>
          <Dot ok={installed ? true : null} /> {installed ? 'เปิดจากแอปที่ติดตั้งแล้ว' : 'ยังเปิดในเบราว์เซอร์ (ยังไม่ได้ติดตั้ง)'}
        </li>
        <li>
          <Dot ok={persisted} /> ขอเก็บข้อมูลถาวร:{' '}
          {persisted === null ? 'กำลังเช็ก' : persisted ? 'ได้รับอนุญาต' : 'ยังไม่ได้ (มักได้หลังติดตั้งแอป)'}
        </li>
      </ul>
      <p className="small">{navigator.userAgent}</p>
    </section>
  )
}

function TtsTest({ target, results, mark, onVoices }: TestProps & { onVoices: (v: VoiceInfo) => void }) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [voiceName, setVoiceName] = useState('')
  const [rate, setRate] = useState(1)
  const [status, setStatus] = useState('')
  const supported = ttsSupported()

  // Android browsers often report no voices at first and fill the list later (sometimes only
  // after the first sentence is spoken), so the list is read again whenever it may have changed.
  function applyVoices(all: SpeechSynthesisVoice[]) {
    const en = englishVoices(all)
    onVoices({ total: all.length, english: en.length, langs: [...new Set(all.map((v) => v.lang))].slice(0, 8) })
    if (en.length === 0) return
    setVoices(en)
    mark('tts.voices', 'pass')
    // Prefer the system default English voice, then a Google voice (the usual ones on Android).
    const best = en.find((v) => v.default) ?? en.find((v) => v.name.includes('Google')) ?? en[0]
    setVoiceName((current) => current || best.name)
  }

  useEffect(() => {
    if (!supported) return
    loadVoices().then((all) => {
      applyVoices(all)
      if (englishVoices(all).length === 0) mark('tts.voices', 'fail')
    })
    const onChange = () => applyVoices(window.speechSynthesis.getVoices())
    window.speechSynthesis.addEventListener('voiceschanged', onChange)
    return () => window.speechSynthesis.removeEventListener('voiceschanged', onChange)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const voice = voices.find((v) => v.name === voiceName) ?? null

  async function play() {
    setStatus('กำลังอ่าน…')
    const r = await speak(target, { voice, rate })
    applyVoices(window.speechSynthesis.getVoices())
    if (r.ended && r.started) {
      setStatus(`อ่านจบใน ${(r.ms / 1000).toFixed(1)} วินาที`)
      mark('tts.speaks', 'pass')
    } else {
      setStatus(`อ่านไม่สำเร็จ${r.error ? ` (${r.error})` : ''}`)
      mark('tts.speaks', 'fail')
    }
  }

  return (
    <section className="card">
      <h2>1. อ่านออกเสียง</h2>
      {!supported && <p className="bad">เบราว์เซอร์นี้ไม่รองรับการอ่านออกเสียง</p>}
      {voices.length > 0 ? (
        <label className="field">
          เสียง ({voices.length} เสียงภาษาอังกฤษ)
          <select value={voiceName} onChange={(e) => setVoiceName(e.target.value)}>
            {voices.map((v) => (
              <option key={v.name} value={v.name}>
                {v.name} · {v.lang} {v.localService ? '· ในเครื่อง' : '· ออนไลน์'}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p className="small">เครื่องยังไม่ส่งรายชื่อเสียงมา จะอ่านด้วยเสียงภาษาอังกฤษเริ่มต้นของเครื่อง</p>
      )}
      <label className="field">
        ความเร็ว {rate.toFixed(2)}x
        <input type="range" min="0.6" max="1.2" step="0.05" value={rate} onChange={(e) => setRate(Number(e.target.value))} />
      </label>
      <div className="row">
        <button className="primary" onClick={play} disabled={!supported}>
          ▶ ฟังประโยค
        </button>
        <button onClick={stopSpeaking}>หยุด</button>
      </div>
      {status && <p className="small">{status}</p>}
      <Ask
        q="เสียงชัดและฟังเป็นธรรมชาติพอไหม"
        value={results['tts.clear']}
        onPick={(v) => mark('tts.clear', v)}
      />
    </section>
  )
}

function SttTest({
  target,
  level,
  results,
  mark,
  attempts,
  onAttempt,
}: TestProps & { level: string; attempts: Attempt[]; onAttempt: (a: Attempt) => void }) {
  const [heard, setHeard] = useState<Heard | null>(null)
  const [error, setError] = useState('')
  const [listening, setListening] = useState(false)
  const stopRef = useRef<() => void>(() => {})
  const supported = sttSupported()
  const t0 = useRef(0)
  const [latency, setLatency] = useState<number | null>(null)

  const cmp = useMemo(() => (heard ? compareWords(target, heard.text) : null), [heard, target])

  function start() {
    setHeard(null)
    setError('')
    setLatency(null)
    setListening(true)
    t0.current = performance.now()
    stopRef.current = listen({
      onHeard: (h) => {
        setHeard(h)
        if (h.final) {
          setLatency(performance.now() - t0.current)
          mark('stt.works', 'pass')
          onAttempt({ level, score: compareWords(target, h.text).score, heard: h.text })
        }
      },
      onError: (code) => {
        setError(sttErrorText[code] ?? code)
        if (code !== 'no-speech' && code !== 'aborted') mark('stt.works', 'fail')
      },
      onEnd: () => setListening(false),
    })
  }

  return (
    <section className="card">
      <h2>2. ฟังเสียงพูด</h2>
      {!supported && <p className="bad">{sttErrorText['not-supported']}</p>}
      <p className="small">
        กดปุ่ม แล้วอ่านประโยคด้านบนออกเสียง แอปจะหยุดฟังเองเมื่อพูดจบ ลองอย่างน้อย 4 รอบ สลับประโยคหลาย ๆ ระดับ
      </p>
      {attempts.length > 0 && (
        <p className="small">
          ลองไปแล้ว {attempts.length} รอบ · ตรงเฉลี่ย {average(attempts)}% (ผ่านที่ {ACCURACY_PASS}%)
        </p>
      )}
      <div className="row">
        <button className={listening ? 'primary live' : 'primary'} onClick={listening ? () => stopRef.current() : start} disabled={!supported}>
          {listening ? '● กำลังฟัง… แตะเพื่อหยุด' : '🎤 กดแล้วพูด'}
        </button>
      </div>
      {error && <p className="bad">{error}</p>}
      {heard && (
        <div className="heard">
          <p className="small">เครื่องได้ยิน{heard.final ? '' : ' (ยังไม่จบ)'}</p>
          <p className="said">“{heard.text}”</p>
          {cmp && (
            <>
              <p className="words">
                {cmp.marks.map((m, i) => (
                  <span key={i} className={m.ok ? 'w ok' : 'w miss'}>
                    {m.word}
                  </span>
                ))}
              </p>
              <p className="small">
                ตรงกับประโยค {cmp.score}%
                {heard.confidence > 0 && ` · ความมั่นใจ ${Math.round(heard.confidence * 100)}%`}
                {latency !== null && ` · ใช้เวลา ${(latency / 1000).toFixed(1)} วินาที`}
              </p>
            </>
          )}
        </div>
      )}
      <Ask
        q="ลองปิดเน็ตแล้วกดพูดอีกครั้ง ยังฟังได้ไหม"
        value={results['stt.offline']}
        onPick={(v) => mark('stt.offline', v)}
        yes="ฟังได้"
        no="ฟังไม่ได้"
      />
    </section>
  )
}

function RecordTest({ target, results, mark }: TestProps) {
  const [rec, setRec] = useState<Recording | null>(null)
  const [recording, setRecording] = useState(false)
  const [error, setError] = useState('')
  const stopRef = useRef<null | (() => Promise<Recording>)>(null)
  const audioRef = useRef<HTMLAudioElement>(null)
  const supported = recorderSupported()

  async function toggle() {
    setError('')
    if (recording && stopRef.current) {
      const r = await stopRef.current()
      setRecording(false)
      if (rec) URL.revokeObjectURL(rec.url)
      setRec(r)
      mark('rec.records', r.blob.size > 0 ? 'pass' : 'fail')
      return
    }
    try {
      const handle = await startRecording()
      stopRef.current = handle.stop
      setRecording(true)
    } catch (e) {
      setError(e instanceof Error ? `${e.name}: ${e.message}` : String(e))
      mark('rec.records', 'fail')
    }
  }

  async function compare() {
    await speak(target)
    audioRef.current?.play()
  }

  return (
    <section className="card">
      <h2>3. อัดเสียงตัวเอง</h2>
      {!supported && <p className="bad">เบราว์เซอร์นี้อัดเสียงไม่ได้</p>}
      <div className="row">
        <button className={recording ? 'primary live' : 'primary'} onClick={toggle} disabled={!supported}>
          {recording ? '■ หยุดอัด' : '● เริ่มอัดเสียง'}
        </button>
        <button onClick={compare} disabled={!rec}>
          ฟังเทียบ
        </button>
      </div>
      {error && <p className="bad">{error}</p>}
      {rec && (
        <>
          <audio ref={audioRef} src={rec.url} controls className="player" />
          <p className="small">
            ยาว {(rec.ms / 1000).toFixed(1)} วินาที · {(rec.blob.size / 1024).toFixed(0)} KB · {rec.mimeType}
          </p>
        </>
      )}
      <p className="small">“ฟังเทียบ” จะเล่นเสียงต้นฉบับก่อน แล้วต่อด้วยเสียงที่อัดไว้</p>
      <Ask q="เสียงที่อัดเล่นได้และฟังชัดไหม" value={results['rec.playback']} onPick={(v) => mark('rec.playback', v)} />
    </section>
  )
}

const LABELS: Record<string, string> = {
  'env.https': 'เปิดผ่าน https',
  'env.persist': 'ขอเก็บข้อมูลถาวร',
  'tts.voices': 'มีเสียงภาษาอังกฤษ',
  'tts.speaks': 'อ่านออกเสียงได้',
  'tts.clear': 'เสียงอ่านชัด',
  'stt.works': 'ฟังเสียงพูดได้',
  'stt.accurate': `ฟังได้ตรงเฉลี่ย ${ACCURACY_PASS}% ขึ้นไป`,
  'stt.offline': 'ฟังได้ตอนออฟไลน์',
  'rec.records': 'อัดเสียงได้',
  'rec.playback': 'เล่นเสียงที่อัดได้',
}

// The phase 0 gate: these must pass before building the rest on the web stack.
const MUST_PASS = ['env.https', 'tts.speaks', 'tts.clear', 'stt.works', 'stt.accurate', 'rec.records', 'rec.playback']

function Summary({ results, diag, onReset }: { results: Results; diag: Diag; onReset: () => void }) {
  const [copied, setCopied] = useState(false)
  const done = MUST_PASS.every((k) => results[k])
  const passed = MUST_PASS.every((k) => results[k] === 'pass')
  const installed = window.matchMedia('(display-mode: standalone)').matches
  const v = diag.voices

  const report = [
    'EngDaily เฟส 0',
    ...Object.keys(LABELS).map((k) => `${results[k] === 'pass' ? '✅' : results[k] === 'fail' ? '❌' : '⬜'} ${LABELS[k]}`),
    '',
    `ฟังเสียงพูด ${diag.attempts.length} รอบ${diag.attempts.length ? ` · เฉลี่ย ${average(diag.attempts)}%` : ''}`,
    ...diag.attempts.map((a) => `- ${a.level} ${a.score}%: ${a.heard}`),
    `เสียงในเครื่อง: ${v ? `ทั้งหมด ${v.total} · อังกฤษ ${v.english} · ${v.langs.join(', ') || '-'}` : 'ยังไม่ได้เช็ก'}`,
    `ติดตั้งเป็นแอป: ${installed ? 'ใช่' : 'ไม่ (เปิดในเบราว์เซอร์)'}`,
    navigator.userAgent,
  ].join('\n')

  async function copy() {
    await navigator.clipboard.writeText(report)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <section className="card summary">
      <h2>สรุปผล</h2>
      <ul className="facts">
        {Object.keys(LABELS).map((k) => (
          <li key={k}>
            <Dot ok={results[k] === undefined ? null : results[k] === 'pass'} /> {LABELS[k]}
            {!MUST_PASS.includes(k) && <span className="small"> (ไม่บังคับ)</span>}
          </li>
        ))}
      </ul>
      <p className={done ? (passed ? 'good' : 'bad') : 'small'}>
        {!done
          ? 'ยังทดสอบไม่ครบ'
          : passed
            ? 'ผ่าน: ไปเฟส 1 ด้วยเว็บแอป (PWA) ได้เลย'
            : 'มีข้อที่ไม่ผ่าน: ส่งผลมาให้ดู อาจต้องเปลี่ยนไปทำด้วย Expo'}
      </p>
      <div className="row">
        <button className="primary" onClick={copy}>
          {copied ? 'คัดลอกแล้ว' : 'คัดลอกผลการทดสอบ'}
        </button>
        <button onClick={onReset}>เริ่มใหม่</button>
      </div>
    </section>
  )
}

function Ask({
  q,
  value,
  onPick,
  yes = 'ใช่',
  no = 'ไม่',
}: {
  q: string
  value: Verdict | undefined
  onPick: (v: Verdict) => void
  yes?: string
  no?: string
}) {
  return (
    <div className="ask">
      <p>{q}</p>
      <div className="row">
        <button className={value === 'pass' ? 'pick on' : 'pick'} onClick={() => onPick('pass')}>
          {yes}
        </button>
        <button className={value === 'fail' ? 'pick on no' : 'pick'} onClick={() => onPick('fail')}>
          {no}
        </button>
      </div>
    </div>
  )
}

function Dot({ ok }: { ok: boolean | null }) {
  return <span className={ok === null ? 'dot' : ok ? 'dot ok' : 'dot no'} aria-hidden />
}
