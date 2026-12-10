import { useEffect, useRef, useState } from 'react'
import type { Open } from '../App'
import { AVAILABLE_LEVELS, CATEGORIES, CATEGORY_TH, LEVELS, LEVEL_TH, type Category, type Level } from '../data/content'
import { db, getSettings, saveSettings, today, useLive } from '../data/db'
import { englishVoiceList, say } from '../speech/say'

const BACKUP_VERSION = 1

export default function SettingsScreen({ open, onClose }: { open: Open; onClose: () => void }) {
  const s = useLive(getSettings)
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [message, setMessage] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    englishVoiceList().then(setVoices)
    navigator.storage?.persisted?.().then(setPersisted)
  }, [])

  if (!s) return null

  function toggleCategory(c: Category) {
    const next = s!.categories.includes(c) ? s!.categories.filter((x) => x !== c) : [...s!.categories, c]
    if (next.length) saveSettings({ categories: next })
  }

  async function exportData() {
    const data = {
      app: 'engdaily',
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      settings: await getSettings(),
      cards: await db.cards.toArray(),
      reviewLog: await db.reviewLog.toArray(),
      customWords: await db.customWords.toArray(),
      levelTests: await db.levelTests.toArray(),
      days: await db.days.toArray(),
      attempts: await db.attempts.toArray(),
    }
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `engdaily-backup-${today()}.json`
    a.click()
    URL.revokeObjectURL(a.href)
    await saveSettings({ lastBackup: Date.now() })
    setMessage('บันทึกไฟล์สำรองแล้ว ดูได้ในโฟลเดอร์ Downloads')
  }

  async function importData(file: File) {
    try {
      const data = JSON.parse(await file.text())
      if (data.app !== 'engdaily' || data.version !== BACKUP_VERSION) throw new Error('not an EngDaily backup')
      if (!confirm(`แทนที่ข้อมูลทั้งหมดในเครื่องด้วยไฟล์สำรองวันที่ ${String(data.exportedAt).slice(0, 10)}?`)) return
      await db.transaction('rw', [db.cards, db.reviewLog, db.customWords, db.levelTests, db.days, db.settings, db.attempts], async () => {
        for (const t of [db.cards, db.reviewLog, db.customWords, db.levelTests, db.days, db.settings, db.attempts])
          await t.clear()
        await db.cards.bulkPut(data.cards)
        await db.reviewLog.bulkPut(data.reviewLog)
        await db.customWords.bulkPut(data.customWords)
        await db.levelTests.bulkPut(data.levelTests)
        await db.days.bulkPut(data.days)
        await db.attempts.bulkPut(data.attempts ?? [])
        await db.settings.put({ ...data.settings, id: 'main' })
      })
      setMessage('กู้ข้อมูลจากไฟล์สำรองแล้ว')
    } catch {
      setMessage('อ่านไฟล์นี้ไม่ได้ ต้องเป็นไฟล์ที่ได้จากปุ่มสำรองข้อมูลของ EngDaily')
    }
  }

  return (
    <div className="page">
      <button className="link-back" onClick={onClose}>
        ← กลับ
      </button>
      <h1>ตั้งค่า</h1>

      <section className="card form">
        <h2>ระดับภาษา</h2>
        <select value={s.level ?? ''} onChange={(e) => saveSettings({ level: e.target.value as Level })}>
          {LEVELS.map((l) => (
            <option key={l} value={l} disabled={!AVAILABLE_LEVELS.includes(l)}>
              {l} {LEVEL_TH[l]}
              {AVAILABLE_LEVELS.includes(l) ? '' : ' (เร็ว ๆ นี้)'}
            </option>
          ))}
        </select>
        <p className="small">คำใหม่มาจากระดับนี้ คำเก่าทุกระดับยังทบทวนต่อตามรอบ</p>
        <button onClick={() => open({ kind: 'placement' })}>ทำแบบทดสอบวัดระดับใหม่</button>
      </section>

      <section className="card form">
        <h2>แผนของแต่ละวัน</h2>
        <label>
          เวลาฝึกต่อวัน
          <select
            value={s.dailyMinutes}
            onChange={(e) => saveSettings({ dailyMinutes: Number(e.target.value) as 10 | 20 | 30 })}
          >
            <option value={30}>30 นาที</option>
            <option value={20}>20 นาที</option>
            <option value={10}>10 นาที</option>
          </select>
        </label>
        <label>
          คำใหม่ต่อวัน (เมื่อฝึก 30 นาที): {s.newPerDay} คำ
          <input
            type="range"
            min="5"
            max="30"
            step="5"
            value={s.newPerDay}
            onChange={(e) => saveSettings({ newPerDay: Number(e.target.value) })}
          />
        </label>
        <div>
          หมวดคำศัพท์
          <div className="chips">
            {CATEGORIES.map((c) => (
              <button key={c} className={s.categories.includes(c) ? 'chip on' : 'chip'} onClick={() => toggleCategory(c)}>
                {CATEGORY_TH[c]}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="card form">
        <h2>เสียงอ่าน</h2>
        {voices.length > 0 ? (
          <select value={s.voice} onChange={(e) => saveSettings({ voice: e.target.value })}>
            <option value="">เสียงเริ่มต้นของเครื่อง</option>
            {voices.map((v) => (
              <option key={v.name} value={v.name}>
                {v.name} · {v.lang}
              </option>
            ))}
          </select>
        ) : (
          <p className="small">ใช้เสียงภาษาอังกฤษเริ่มต้นของเครื่อง</p>
        )}
        <label>
          ความเร็ว {s.rate.toFixed(2)}x
          <input
            type="range"
            min="0.6"
            max="1.2"
            step="0.05"
            value={s.rate}
            onChange={(e) => saveSettings({ rate: Number(e.target.value) })}
          />
        </label>
        <button onClick={() => say('Could I have a glass of water, please?')}>▶ ลองฟัง</button>
      </section>

      <section className="card form">
        <h2>ข้อมูลในเครื่อง</h2>
        <p className="small">
          สำรองครั้งล่าสุด:{' '}
          {s.lastBackup ? new Date(s.lastBackup).toLocaleDateString('th-TH', { dateStyle: 'medium' }) : 'ยังไม่เคย'}
        </p>
        <div className="row">
          <button className="primary" onClick={exportData}>
            สำรองข้อมูล (export)
          </button>
          <button onClick={() => fileRef.current?.click()}>กู้ข้อมูล (import)</button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) importData(f)
            e.target.value = ''
          }}
        />
        {message && <p className="small">{message}</p>}
        <p className="small">
          {persisted
            ? 'เบราว์เซอร์จะไม่ลบข้อมูลนี้เองแม้พื้นที่เครื่องใกล้เต็ม'
            : 'ถ้าพื้นที่เครื่องใกล้เต็ม เบราว์เซอร์อาจลบข้อมูลได้ ติดตั้งแอปลงหน้าจอหลักแล้วกดปุ่มด้านล่าง'}
        </p>
        {!persisted && navigator.storage?.persist && (
          <button onClick={() => navigator.storage.persist().then(setPersisted)}>ขอเก็บข้อมูลถาวร</button>
        )}
      </section>

      <section className="card form">
        <h2>อื่น ๆ</h2>
        <button onClick={() => open({ kind: 'speech' })}>ทดสอบเสียงบนมือถือ</button>
      </section>
    </div>
  )
}
