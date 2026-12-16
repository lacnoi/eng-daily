// Word bank: every word with its status, search and filters, adding your own words, pausing a word,
// and marking words as known (one by one or several at once) so they never come up as new words.
import { useMemo, useState } from 'react'
import { CATEGORIES, CATEGORY_TH, LEVELS, POS_TH, type Category, type Word } from '../data/content'
import { db, getSettings, useLive, type CardRow } from '../data/db'
import { allWords, bringBackWord, intervalLabel, setKnown, statusOf, type WordStatus } from '../data/study'
import { SpeakButton } from './Session'

const STATUS_TH: Record<WordStatus, string> = { new: 'ยังไม่เรียน', learning: 'กำลังเรียน', known: 'จำได้' }
type Filter = WordStatus | 'later' | 'all'
const SHOW_MAX = 150

export default function WordBank() {
  const data = useLive(async () => {
    const [words, cards, settings] = await Promise.all([allWords(), db.cards.toArray(), getSettings()])
    return { words, cards: new Map(cards.map((c) => [c.wordId, c])), later: new Set(settings.later), now: Date.now() }
  })
  const [q, setQ] = useState('')
  const [status, setStatus] = useState<Filter>('all')
  const [cat, setCat] = useState<Category | 'all'>('all')
  const [level, setLevel] = useState<string>('all')
  const [selected, setSelected] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  // Select mode: tap words to tick them, then mark them all as known.
  const [picking, setPicking] = useState(false)
  const [ticked, setTicked] = useState<Set<string>>(new Set())

  const list = useMemo(() => {
    if (!data) return []
    const needle = q.trim().toLowerCase()
    return data.words.filter(
      (w) =>
        (status === 'all' ||
          (status === 'later'
            ? data.later.has(w.id) && !data.cards.has(w.id)
            : statusOf(data.cards.get(w.id)) === status)) &&
        (cat === 'all' || w.cat === cat) &&
        (level === 'all' || (level === 'mine' ? w.custom : w.level === level)) &&
        (!needle || w.word.toLowerCase().includes(needle) || w.th.includes(needle)),
    )
  }, [data, q, status, cat, level])

  if (!data) return null
  const word = selected ? data.words.find((w) => w.id === selected) : undefined

  if (adding) return <AddWord onDone={() => setAdding(false)} />
  if (word)
    return (
      <WordDetail
        word={word}
        card={data.cards.get(word.id)}
        later={data.later.has(word.id)}
        now={data.now}
        onBack={() => setSelected(null)}
      />
    )

  function tick(id: string) {
    setTicked((t) => {
      const n = new Set(t)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  }

  async function markTicked() {
    if (!data) return
    for (const id of ticked) {
      const w = data.words.find((x) => x.id === id)
      if (w) await setKnown(w, data.cards.get(id), true)
    }
    setTicked(new Set())
    setPicking(false)
  }

  function stopPicking() {
    setTicked(new Set())
    setPicking(false)
  }

  return (
    <div className="page">
      <header className="today-head">
        <h1>คลังคำ</h1>
        <button className="icon" aria-label="เพิ่มคำ" onClick={() => setAdding(true)}>
          ＋
        </button>
      </header>
      <input className="search" placeholder="ค้นหาคำอังกฤษหรือไทย" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="filters">
        <select value={status} onChange={(e) => setStatus(e.target.value as Filter)}>
          <option value="all">ทุกสถานะ</option>
          {(Object.keys(STATUS_TH) as WordStatus[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_TH[s]}
            </option>
          ))}
          <option value="later">ไว้ทีหลัง</option>
        </select>
        <select value={cat} onChange={(e) => setCat(e.target.value as Category | 'all')}>
          <option value="all">ทุกหมวด</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_TH[c]}
            </option>
          ))}
        </select>
        <select value={level} onChange={(e) => setLevel(e.target.value)}>
          <option value="all">ทุกระดับ</option>
          {LEVELS.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
          <option value="mine">คำที่เพิ่มเอง</option>
        </select>
      </div>
      <div className="bank-bar">
        <p className="small">{list.length} คำ</p>
        {!picking && (
          <button className="chip" onClick={() => setPicking(true)}>
            ✓ เลือกคำที่จำได้แล้ว
          </button>
        )}
      </div>
      {picking && <p className="small">แตะคำที่จำได้แล้ว แล้วกดปุ่มด้านล่าง คำเหล่านี้จะไม่มาเป็นคำใหม่อีก</p>}
      <ul className="word-list">
        {list.slice(0, SHOW_MAX).map((w) => {
          const card = data.cards.get(w.id)
          const st = statusOf(card)
          const label = card?.suspended ? 'พักไว้' : !card && data.later.has(w.id) ? 'ไว้ทีหลัง' : STATUS_TH[st]
          const on = ticked.has(w.id)
          return (
            <li key={w.id}>
              <button className={on ? 'ticked' : ''} onClick={() => (picking ? tick(w.id) : setSelected(w.id))}>
                <span>
                  {picking && <span className="tickbox">{on ? '☑' : '☐'} </span>}
                  <b>{w.word}</b>
                  <span className="small"> {w.th}</span>
                </span>
                <span className={`badge ${st}`}>{label}</span>
              </button>
            </li>
          )
        })}
      </ul>
      {picking && (
        <div className="pick-bar">
          <button className="ghost" onClick={stopPicking}>
            ยกเลิก
          </button>
          <button className="primary" disabled={ticked.size === 0} onClick={markTicked}>
            จำได้แล้ว {ticked.size} คำ
          </button>
        </div>
      )}
      {list.length > SHOW_MAX && <p className="small center-text">แสดง {SHOW_MAX} คำแรก ค้นหาเพื่อดูคำอื่น</p>}
    </div>
  )
}

function WordDetail({
  word,
  card,
  later,
  now,
  onBack,
}: {
  word: Word
  card?: CardRow
  later: boolean
  now: number
  onBack: () => void
}) {
  const st = statusOf(card)
  async function toggleSuspend() {
    if (card) await db.cards.update(word.id, { suspended: !card.suspended })
  }
  async function remove() {
    if (!confirm(`ลบคำ "${word.word}" และประวัติการทบทวนของคำนี้?`)) return
    await db.transaction('rw', db.customWords, db.cards, db.reviewLog, async () => {
      await db.customWords.delete(word.id)
      await db.cards.delete(word.id)
      await db.reviewLog.where('wordId').equals(word.id).delete()
    })
    onBack()
  }
  return (
    <div className="page">
      <button className="link-back" onClick={onBack}>
        ← คลังคำ
      </button>
      <section className="card">
        <p className="back-word">
          {word.word} <SpeakButton text={word.word} />
        </p>
        <p className="small">
          {[word.ipa, POS_TH[word.pos] ?? word.pos, word.custom ? 'เพิ่มเอง' : word.level, CATEGORY_TH[word.cat]]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <p className="back-th">{word.th}</p>
        {word.ex.map((ex) => (
          <div key={ex.en} className="example">
            <p>
              {ex.en} <SpeakButton text={ex.en} />
            </p>
            {ex.th && <p className="small">{ex.th}</p>}
          </div>
        ))}
      </section>
      <section className="card">
        <p>
          สถานะ: <b>{STATUS_TH[st]}</b>
          {card && !card.suspended && ` · ทบทวนครั้งถัดไปอีก ${intervalLabel(Math.max(0, card.due - now))}`}
        </p>
        {card && (
          <p className="small">
            ทบทวนแล้ว {card.reps} ครั้ง · ลืม {card.lapses} ครั้ง
          </p>
        )}
        {!card && later && <p className="small">เก็บไว้ทีหลัง: จะมาเป็นคำใหม่หลังคำอื่นทั้งหมด</p>}
        <div className="row">
          {st === 'known' ? (
            <button onClick={() => setKnown(word, card, false)}>ยังจำไม่ได้ เอากลับมาเรียน</button>
          ) : (
            <button className="primary" onClick={() => setKnown(word, card, true)}>
              จำได้แล้ว
            </button>
          )}
          {!card && later && <button onClick={() => bringBackWord(word.id)}>เอากลับมาเป็นคำใหม่ตามปกติ</button>}
          {card && <button onClick={toggleSuspend}>{card.suspended ? 'เลิกพักคำนี้' : 'พักคำนี้ไว้'}</button>}
          {word.custom && (
            <button className="danger" onClick={remove}>
              ลบคำนี้
            </button>
          )}
        </div>
      </section>
    </div>
  )
}

function AddWord({ onDone }: { onDone: () => void }) {
  const [form, setForm] = useState({ word: '', th: '', pos: 'noun', cat: 'daily' as Category, ex: '', exTh: '' })
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value })
  const ready = form.word.trim() && form.th.trim()

  async function save() {
    const w: Word = {
      id: `my-${Date.now()}`,
      word: form.word.trim(),
      th: form.th.trim(),
      pos: form.pos,
      ipa: '',
      level: 'A1',
      cat: form.cat,
      ex: form.ex.trim() ? [{ en: form.ex.trim(), th: form.exTh.trim() }] : [],
      custom: true,
    }
    await db.customWords.add(w)
    onDone()
  }

  return (
    <div className="page">
      <button className="link-back" onClick={onDone}>
        ← คลังคำ
      </button>
      <h1>เพิ่มคำเอง</h1>
      <section className="card form">
        <label>
          คำภาษาอังกฤษ
          <input value={form.word} onChange={set('word')} autoCapitalize="none" placeholder="เช่น deadline" />
        </label>
        <label>
          ความหมาย
          <input value={form.th} onChange={set('th')} placeholder="เช่น กำหนดส่ง" />
        </label>
        <div className="row">
          <label>
            ชนิดของคำ
            <select value={form.pos} onChange={set('pos')}>
              {Object.entries(POS_TH).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label>
            หมวด
            <select value={form.cat} onChange={set('cat')}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_TH[c]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          ประโยคตัวอย่าง (ไม่บังคับ)
          <input value={form.ex} onChange={set('ex')} autoCapitalize="none" />
        </label>
        <label>
          คำแปลประโยค (ไม่บังคับ)
          <input value={form.exTh} onChange={set('exTh')} />
        </label>
        <p className="small">คำที่เพิ่มเองจะมาเป็นคำใหม่ลำดับแรกในแผนวันถัดไป</p>
        <button className="primary" disabled={!ready} onClick={save}>
          บันทึก
        </button>
      </section>
    </div>
  )
}
