import { useEffect, useMemo, useRef, useState } from 'react'
import { englishVoices, loadVoices, speak, stopSpeaking, ttsSupported } from './speech/tts'
import { listen, sttErrorText, sttSupported, type Heard } from './speech/stt'
import { recorderSupported, startRecording, type Recording } from './speech/recorder'
import { compareWords } from './speech/compare'
import './App.css'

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

const STORE_KEY = 'engdaily.phase0'

function loadResults(): Results {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}') as Results
  } catch {
    return {}
  }
}

export default function App() {
  const [results, setResults] = useState<Results>(loadResults)
  const mark = (key: string, v: Verdict) => setResults((r) => ({ ...r, [key]: v }))
  useEffect(() => localStorage.setItem(STORE_KEY, JSON.stringify(results)), [results])

  const [sentence, setSentence] = useState(0)
  const target = SENTENCES[sentence].text

  return (
    <main className="page">
      <header>
        <p className="eyebrow">EngDaily · เฟส 0</p>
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
      <TtsTest target={target} results={results} mark={mark} />
      <SttTest target={target} results={results} mark={mark} />
      <RecordTest target={target} results={results} mark={mark} />
      <Summary results={results} onReset={() => setResults({})} />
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

function TtsTest({ target, results, mark }: TestProps) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [voiceName, setVoiceName] = useState('')
  const [rate, setRate] = useState(1)
  const [status, setStatus] = useState('')
  const supported = ttsSupported()

  useEffect(() => {
    loadVoices().then((all) => {
      const en = englishVoices(all)
      setVoices(en)
      // Prefer the system default English voice, then a Google voice (the usual ones on Android).
      const best = en.find((v) => v.default) ?? en.find((v) => v.name.includes('Google')) ?? en[0]
      if (best) setVoiceName(best.name)
      mark('tts.voices', en.length > 0 ? 'pass' : 'fail')
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const voice = voices.find((v) => v.name === voiceName) ?? null

  async function play() {
    setStatus('กำลังอ่าน…')
    const r = await speak(target, { voice, rate })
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

function SttTest({ target, results, mark }: TestProps) {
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
        }
      },
      onError: (code) => {
        setError(sttErrorText[code] ?? code)
        if (code !== 'no-speech' && code !== 'aborted') mark('stt.works', 'fail')
      },
      onEnd: () => setListening(false),
    })
  }

  useEffect(() => {
    if (cmp && heard?.final) mark('stt.accurate', cmp.score >= 80 ? 'pass' : 'fail')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cmp, heard?.final])

  return (
    <section className="card">
      <h2>2. ฟังเสียงพูด</h2>
      {!supported && <p className="bad">{sttErrorText['not-supported']}</p>}
      <p className="small">กดปุ่ม แล้วอ่านประโยคด้านบนออกเสียง แอปจะหยุดฟังเองเมื่อพูดจบ</p>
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
  'stt.accurate': 'ฟังได้ตรง 80% ขึ้นไป',
  'stt.offline': 'ฟังได้ตอนออฟไลน์',
  'rec.records': 'อัดเสียงได้',
  'rec.playback': 'เล่นเสียงที่อัดได้',
}

// The phase 0 gate: these must pass before building the rest on the web stack.
const MUST_PASS = ['env.https', 'tts.speaks', 'tts.clear', 'stt.works', 'stt.accurate', 'rec.records', 'rec.playback']

function Summary({ results, onReset }: { results: Results; onReset: () => void }) {
  const [copied, setCopied] = useState(false)
  const done = MUST_PASS.every((k) => results[k])
  const passed = MUST_PASS.every((k) => results[k] === 'pass')

  const report = [
    'EngDaily เฟส 0',
    ...Object.keys(LABELS).map((k) => `${results[k] === 'pass' ? '✅' : results[k] === 'fail' ? '❌' : '⬜'} ${LABELS[k]}`),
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
