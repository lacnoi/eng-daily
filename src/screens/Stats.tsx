// Basic stats for now; the full page (per-skill numbers, common mistakes) comes in phase 3.
import { db, today, useLive } from '../data/db'
import { allWords, dayMet, statusOf, streak } from '../data/study'

export default function Stats() {
  const data = useLive(async () => {
    const [words, cards, days, log] = await Promise.all([
      allWords(),
      db.cards.toArray(),
      db.days.toArray(),
      db.reviewLog.where('time').aboveOrEqual(Date.now() - 7 * 86400000).toArray(),
    ])
    const counts = { new: 0, learning: 0, known: 0 }
    const byId = new Map(cards.map((c) => [c.wordId, c]))
    for (const w of words) counts[statusOf(byId.get(w.id))]++
    return { counts, days, log, streak: streak(days) }
  })
  if (!data) return null

  // The last seven days, oldest first.
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date()
    d.setDate(d.getDate() - (6 - i))
    const key = today(d)
    const count = data.log.filter((r) => today(new Date(r.time)) === key).length
    const row = data.days.find((x) => x.date === key)
    return { key, label: d.toLocaleDateString('th-TH', { weekday: 'narrow' }), count, met: row ? dayMet(row) : false }
  })
  const max = Math.max(1, ...week.map((w) => w.count))

  return (
    <div className="page">
      <h1>สถิติ</h1>
      <div className="stat-row">
        <div className="stat">
          <b>{data.streak}</b>
          <span>วันติดต่อกัน</span>
        </div>
        <div className="stat">
          <b>{data.counts.known}</b>
          <span>จำได้</span>
        </div>
        <div className="stat">
          <b>{data.counts.learning}</b>
          <span>กำลังเรียน</span>
        </div>
      </div>
      <section className="card">
        <h2>บัตรที่ทำใน 7 วัน</h2>
        <div className="bars">
          {week.map((w) => (
            <div key={w.key} className="bar-col">
              <span className="small">{w.count || ''}</span>
              <div className={w.met ? 'bar met' : 'bar'} style={{ height: `${(w.count / max) * 100}%` }} />
              <span className="small">{w.label}</span>
            </div>
          ))}
        </div>
        <p className="small">แท่งสีเขียวคือวันที่ทำแผนได้อย่างน้อย 60% นับเป็นวันติดต่อกัน</p>
      </section>
      <p className="small center-text">สถิติแยกตามทักษะและจุดอ่อนที่พบบ่อยจะมาในเวอร์ชันถัดไป</p>
    </div>
  )
}
