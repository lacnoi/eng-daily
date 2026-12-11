import type { Open } from '../App'
import { addExtraNew } from '../data/study'
import { MEETINGS } from '../data/dialogues'

// Modes from the design doc, in the phase each one arrives.
const LATER = [
  { name: 'อ่านจับใจความ', phase: 3 },
  { name: 'เติมคำในช่องว่าง', phase: 3 },
  { name: 'เรียงคำเป็นประโยค', phase: 3 },
  { name: 'สมุดจุดอ่อน', phase: 3 },
  { name: 'บทสนทนาตามสถานการณ์', phase: 4 },
]

export default function Practice({ open }: { open: Open }) {
  return (
    <div className="page">
      <h1>ฝึก</h1>
      <section className="card">
        <h2>ท่องศัพท์</h2>
        <p className="small">ทบทวนคำที่ถึงรอบ แล้วต่อด้วยคำใหม่ที่เหลือของวันนี้</p>
        <button className="primary" onClick={() => open({ kind: 'session', mode: 'all' })}>
          เริ่มท่องบัตรคำ
        </button>
        <p className="small">ท่องครบแล้วอยากได้คำใหม่อีก กดได้เรื่อย ๆ เมื่อคำระดับนี้หมด จะต่อด้วยระดับถัดไปเอง</p>
        <button
          onClick={async () => {
            await addExtraNew(5)
            open({ kind: 'session', mode: 'new' })
          }}
        >
          เรียนคำใหม่เพิ่มอีก 5 คำ
        </button>
      </section>
      <section className="card">
        <h2>ฝึกฟัง</h2>
        <p className="small">ฟังประโยคจากคำที่กำลังเรียน ชุดละ 8 ประโยค</p>
        <button className="primary" onClick={() => open({ kind: 'listen', mode: 'sentence' })}>
          ฟังแล้วเลือกประโยคที่ได้ยิน
        </button>
        <button onClick={() => open({ kind: 'listen', mode: 'meaning' })}>ฟังแล้วเลือกความหมาย</button>
        <p className="small">ฟังบทสนทนาสั้นระหว่างสองคน แล้วตอบคำถาม 2–3 ข้อ</p>
        <button onClick={() => open({ kind: 'dialogue' })}>ฟังบทสนทนา</button>
        {MEETINGS.length > 0 && (
          <>
            <p className="small">ฟังประชุมงาน 3–4 คน แล้วตอบว่าตกลงอะไรกัน ใครทำอะไร เมื่อไหร่</p>
            <button onClick={() => open({ kind: 'meeting' })}>ฟังประชุมงาน</button>
          </>
        )}
      </section>
      <section className="card">
        <h2>ฝึกพูด</h2>
        <p className="small">ฟังประโยคจากคำที่กำลังเรียน แล้วพูดตาม เครื่องจะบอกว่าคำไหนยังฟังไม่ออก ชุดละ 5 ประโยค (ต้องต่อเน็ต)</p>
        <button className="primary" onClick={() => open({ kind: 'speak', task: 'repeat' })}>
          ฟังแล้วพูดตาม
        </button>
        <p className="small">ดูประโยคภาษาไทย แล้วพูดเป็นภาษาอังกฤษเอง เทียบกับเฉลยทีละคำ</p>
        <button onClick={() => open({ kind: 'speak', task: 'translate' })}>แต่งประโยคด้วยการพูด</button>
      </section>
      <section className="card">
        <h2>เร็ว ๆ นี้</h2>
        <ul className="later-list">
          {LATER.map((m) => (
            <li key={m.name}>
              {m.name}
              <span className="small">เฟส {m.phase}</span>
            </li>
          ))}
        </ul>
      </section>
      <section className="card">
        <h2>ทดสอบเสียงบนมือถือ</h2>
        <p className="small">เช็กว่าเครื่องอ่านออกเสียง ฟังเสียงพูด และอัดเสียงได้</p>
        <button onClick={() => open({ kind: 'speech' })}>เปิดหน้าทดสอบเสียง</button>
      </section>
    </div>
  )
}
