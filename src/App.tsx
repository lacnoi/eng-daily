import { useEffect, useState } from 'react'
import { getSettings, useLive } from './data/db'
import Today from './screens/Today'
import Practice from './screens/Practice'
import WordBank from './screens/WordBank'
import Stats from './screens/Stats'
import SettingsScreen from './screens/Settings'
import Session, { type SessionMode } from './screens/Session'
import Placement from './screens/Placement'
import Welcome from './screens/Welcome'
import SpeechTest from './screens/SpeechTest'
import Listen from './screens/Listen'
import type { ListenMode } from './data/listening'
import DialogueListen from './screens/DialogueListen'
import Speak from './screens/Speak'
import type { SpeakTask } from './data/speaking'
import './styles.css'

type Tab = 'today' | 'practice' | 'words' | 'stats'
export type Overlay =
  | { kind: 'session'; mode: SessionMode }
  | { kind: 'placement' }
  | { kind: 'settings' }
  | { kind: 'speech' }
  | { kind: 'listen'; mode: ListenMode }
  | { kind: 'dialogue' }
  | { kind: 'meeting' }
  | { kind: 'speak'; task: SpeakTask }

export type Open = (o: Overlay) => void

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'today', label: 'วันนี้', icon: '☀️' },
  { id: 'practice', label: 'ฝึก', icon: '🎯' },
  { id: 'words', label: 'คลังคำ', icon: '📚' },
  { id: 'stats', label: 'สถิติ', icon: '📈' },
]

export default function App() {
  const settings = useLive(getSettings)
  const [tab, setTab] = useState<Tab>('today')
  // Full-screen pages stack on top of the tabs. Each one adds a browser history entry,
  // so the Android back button closes it instead of leaving the app.
  const [stack, setStack] = useState<Overlay[]>([])

  // Ask the browser not to clear the study data when the phone runs low on space.
  // Chrome decides by itself (it usually agrees once the app is installed).
  useEffect(() => {
    navigator.storage?.persist?.()
  }, [])

  useEffect(() => {
    const onPop = () => setStack((s) => s.slice(0, -1))
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const open: Open = (o) => {
    history.pushState({ overlay: o.kind }, '')
    setStack((s) => [...s, o])
  }
  const close = () => history.back()

  if (!settings) return null

  const top = stack[stack.length - 1]
  if (top) {
    switch (top.kind) {
      case 'session':
        return <Session mode={top.mode} onClose={close} />
      case 'placement':
        return <Placement onClose={close} />
      case 'settings':
        return <SettingsScreen open={open} onClose={close} />
      case 'speech':
        return <SpeechTest onClose={close} />
      case 'listen':
        return <Listen mode={top.mode} onClose={close} />
      case 'dialogue':
        return <DialogueListen kind="dialogue" onClose={close} />
      case 'meeting':
        return <DialogueListen kind="meeting" onClose={close} />
      case 'speak':
        return <Speak task={top.task} onClose={close} />
    }
  }

  if (!settings.level) return <Welcome open={open} />

  return (
    <div className="shell">
      <main className="screen">
        {tab === 'today' && <Today open={open} />}
        {tab === 'practice' && <Practice open={open} />}
        {tab === 'words' && <WordBank />}
        {tab === 'stats' && <Stats />}
      </main>
      <nav className="tabbar">
        {TABS.map((t) => (
          <button key={t.id} className={t.id === tab ? 'tab on' : 'tab'} onClick={() => setTab(t.id)}>
            <span className="tab-icon">{t.icon}</span>
            {t.label}
          </button>
        ))}
      </nav>
    </div>
  )
}
