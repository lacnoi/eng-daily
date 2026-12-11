import { useEffect, useState } from 'react'
import type { Open } from '../App'
import { LEVEL_TH } from '../data/content'
import { db, getSettings, saveSettings, useLive } from '../data/db'
import { addExtraNew, advanceLevelIfDone, buildPlan, statusOf, streak } from '../data/study'
import { LISTEN_PER_SET, listenedToday } from '../data/listening'
import { SPEAK_PER_SET, spokenToday } from '../data/speaking'

const BACKUP_EVERY_DAYS = 7
const EXTRA_NEW = 5

export default function Today({ open }: { open: Open }) {
  // Moves up a level by itself once every word of the current level has been started.
  const [levelUp, setLevelUp] = useState<string | null>(null)
  useEffect(() => {
    advanceLevelIfDone().then((l) => l && setLevelUp(l))
  }, [])
  const data = useLive(async () => {
    const [plan, settings, cards, days, listened, spoken, built] = await Promise.all([
      buildPlan(),
      getSettings(),
      db.cards.toArray(),
      db.days.toArray(),
      listenedToday(),
      spokenToday('repeat'),
      spokenToday('translate'),
    ])
    return {
      plan,
      settings,
      known: cards.filter((c) => statusOf(c) === 'known').length,
      studied: cards.length,
      firstStudied: Math.min(...cards.map((c) => c.addedAt)),
      streak: streak(days),
      listened,
      spoken,
      built,
      now: Date.now(),
    }
  })
  if (!data) return null
  const { plan, settings, known, studied } = data

  const reviewLeft = plan.due.length
  const newLeft = plan.fresh.length
  const steps = [
    {
      key: 'review',
      title: 'ทบทวนคำที่ถึงรอบ',
      detail: reviewLeft ? `${reviewLeft} คำ` : plan.reviewsDone ? `ทำแล้ว ${plan.reviewsDone} คำ` : 'วันนี้ไม่มีคำถึงรอบ',
      done: reviewLeft === 0,
      start: () => open({ kind: 'session', mode: 'review' }),
    },
    {
      key: 'new',
      title: 'เรียนคำใหม่',
      detail: newLeft
        ? `${newLeft} คำ ระดับ ${plan.fresh[0].level}`
        : plan.learnedToday
          ? `เรียนแล้ว ${plan.learnedToday} คำ`
          : 'คำระดับนี้ครบแล้ว',
      done: newLeft === 0,
      start: () => open({ kind: 'session', mode: 'new' }),
    },
    {
      key: 'listen',
      title: 'ฝึกฟังประโยค',
      detail:
        data.listened >= LISTEN_PER_SET
          ? `ฟังแล้ว ${data.listened} ประโยค`
          : `${LISTEN_PER_SET} ประโยคจากคำที่กำลังเรียน`,
      done: data.listened >= LISTEN_PER_SET,
      start: () => open({ kind: 'listen', mode: 'mix' }),
    },
    {
      key: 'speak',
      title: 'ฝึกพูดตาม',
      detail: data.spoken >= SPEAK_PER_SET ? `พูดแล้ว ${data.spoken} ประโยค` : `${SPEAK_PER_SET} ประโยค ฟังแล้วพูดตาม`,
      done: data.spoken >= SPEAK_PER_SET,
      start: () => open({ kind: 'speak', task: 'repeat' }),
    },
    {
      key: 'translate',
      title: 'แต่งประโยคด้วยการพูด',
      detail: data.built >= SPEAK_PER_SET ? `แต่งแล้ว ${data.built} ประโยค` : `${SPEAK_PER_SET} ประโยค ดูภาษาไทยแล้วพูดเป็นอังกฤษ`,
      done: data.built >= SPEAK_PER_SET,
      start: () => open({ kind: 'speak', task: 'translate' }),
    },
  ]
  const next = steps.find((s) => !s.done)
  // Remind once the oldest unsaved study is a week old.
  const backupDue =
    studied > 0 && data.now - Math.max(settings.lastBackup, data.firstStudied) > BACKUP_EVERY_DAYS * 86400000

  return (
    <div className="page">
      <header className="today-head">
        <div>
          <p className="eyebrow">
            {new Date(data.now).toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long' })}
          </p>
          <h1>วันนี้</h1>
        </div>
        <button className="icon" aria-label="ตั้งค่า" onClick={() => open({ kind: 'settings' })}>
          ⚙️
        </button>
      </header>

      <div className="stat-row">
        <div className="stat">
          <b>{data.streak}</b>
          <span>วันติดต่อกัน</span>
        </div>
        <div className="stat">
          <b>{known}</b>
          <span>คำที่จำได้</span>
        </div>
        <div className="stat">
          <b>{settings.level}</b>
          <span>{LEVEL_TH[settings.level!]}</span>
        </div>
      </div>

      {levelUp && (
        <div className="notice">
          เรียนคำระดับก่อนหน้าครบแล้ว แอปเลื่อนขึ้นเป็นระดับ {levelUp} ให้เอง คำเดิมยังกลับมาทบทวนตามรอบ
        </div>
      )}

      {backupDue && (
        <div className="notice">
          ไม่ได้สำรองข้อมูลมาเกิน {BACKUP_EVERY_DAYS} วัน{' '}
          <button className="link" onClick={() => open({ kind: 'settings' })}>
            ไปสำรองข้อมูล
          </button>
        </div>
      )}

      <section className="card">
        <div className="plan-head">
          <h2>แผนวันนี้</h2>
          <select
            value={settings.dailyMinutes}
            onChange={(e) => saveSettings({ dailyMinutes: Number(e.target.value) as 10 | 20 | 30 })}
          >
            <option value={30}>30 นาที</option>
            <option value={20}>20 นาที</option>
            <option value={10}>10 นาที</option>
          </select>
        </div>
        <ol className="plan">
          {steps.map((s) => (
            <li key={s.key} className={s.done ? 'step done' : 'step'}>
              <button onClick={s.start} disabled={s.done}>
                <span className="step-title">
                  {s.done ? '✓ ' : ''}
                  {s.title}
                </span>
                <span className="small">{s.detail}</span>
              </button>
            </li>
          ))}
          <li className="step later">
            <span className="step-title">อ่าน เติมคำ เรียงประโยค</span>
            <span className="small">จะเพิ่มเข้าแผนในเวอร์ชันถัดไป</span>
          </li>
        </ol>
      </section>

      <div className="bottom-action">
        {next ? (
          <button className="primary" onClick={next.start}>
            เริ่ม: {next.title}
          </button>
        ) : (
          <div className="finished">
            <p className="good center-text">เสร็จแผนวันนี้แล้ว เก่งมาก 🎉</p>
            {plan.spare.length > 0 && (
              <button
                onClick={async () => {
                  await addExtraNew(EXTRA_NEW)
                  open({ kind: 'session', mode: 'new' })
                }}
              >
                เรียนคำใหม่เพิ่มอีก {Math.min(EXTRA_NEW, plan.spare.length)} คำ
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
