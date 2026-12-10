import type { Open } from '../App'
import { AVAILABLE_LEVELS, LEVEL_TH } from '../data/content'
import { saveSettings } from '../data/db'

export default function Welcome({ open }: { open: Open }) {
  return (
    <div className="page">
      <header>
        <p className="eyebrow">EngDaily</p>
        <h1>ยินดีต้อนรับ</h1>
        <p className="lead">
          ฝึกภาษาอังกฤษวันละ 30 นาที หมวดงาน ท่องเที่ยว และชีวิตประจำวัน แอปจัดแผนของแต่ละวันให้ ข้อมูลทั้งหมดเก็บในมือถือเครื่องนี้
        </p>
      </header>

      <section className="card">
        <h2>เริ่มจากระดับที่เหมาะกับคุณ</h2>
        <p className="small">
          แบบทดสอบมีคำศัพท์และการฟัง ไล่จากง่ายไปยาก ใช้เวลาประมาณ 5 นาที แอปจะหยุดเองเมื่อเจอระดับที่ยากเกินไป
        </p>
        <button className="primary" onClick={() => open({ kind: 'placement' })}>
          ทำแบบทดสอบวัดระดับ
        </button>
      </section>

      <section className="card">
        <h2>หรือเลือกระดับเอง</h2>
        <div className="level-picks">
          {AVAILABLE_LEVELS.map((l) => (
            <button key={l} onClick={() => saveSettings({ level: l })}>
              <b>{l}</b> {LEVEL_TH[l]}
            </button>
          ))}
        </div>
        <p className="small">ระดับที่สูงกว่านี้จะมาในเวอร์ชันถัดไป เปลี่ยนระดับได้ทุกเมื่อในหน้าตั้งค่า</p>
      </section>
    </div>
  )
}
