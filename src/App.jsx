import { useMemo, useState } from 'react'
import './App.css'

const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

const symptoms = [
  { id: 'flow', label: 'Flow', icon: 'drop' },
  { id: 'pain', label: 'Pain', icon: 'bolt' },
  { id: 'mood', label: 'Mood', icon: 'face' },
]

function Icon({ name, size = 20 }) {
  const paths = {
    calendar: <><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M16 3v4M8 3v4M3 10h18"/></>,
    chart: <><path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/></>,
    gear: <><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.8 1.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-2.6V20a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L7.6 17l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.6-1H6v-2.6h.4a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L7.6 8l1.8-1.8.1.1A1.7 1.7 0 0 0 11.4 6a1.7 1.7 0 0 0 1-1.6V4H15v.4A1.7 1.7 0 0 0 16 6a1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 8l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2V14H21a1.7 1.7 0 0 0-1.6 1Z"/></>,
    drop: <path d="M12 3S6 10.2 6 14a6 6 0 0 0 12 0c0-3.8-6-11-6-11Z"/>,
    bolt: <path d="m13 2-8 12h7l-1 8 8-12h-7l1-8Z"/>,
    face: <><circle cx="12" cy="12" r="9"/><path d="M8.5 14.5c1 1.5 2.1 2.2 3.5 2.2s2.5-.7 3.5-2.2M9 10h.01M15 10h.01"/></>,
    plus: <path d="M12 5v14M5 12h14"/>,
  }

  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  )
}

function getInitialMonth() {
  const saved = localStorage.getItem('periodTrackerSettings')
  if (!saved) return new Date(2026, 8, 1)
  try {
    const settings = JSON.parse(saved)
    return new Date(settings.year || 2026, settings.month || 8, 1)
  } catch {
    return new Date(2026, 8, 1)
  }
}

function App() {
  const [month, setMonth] = useState(getInitialMonth)
  const [selectedDay, setSelectedDay] = useState(18)
  const [activeNav, setActiveNav] = useState('Today')
  const [selectedSymptoms, setSelectedSymptoms] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('periodTrackerSymptoms') || '[]')
    } catch {
      return []
    }
  })

  const days = useMemo(() => {
    const year = month.getFullYear()
    const monthIndex = month.getMonth()
    const firstDay = new Date(year, monthIndex, 1)
    const mondayOffset = (firstDay.getDay() + 6) % 7
    const numberOfDays = new Date(year, monthIndex + 1, 0).getDate()
    const previousMonthDays = new Date(year, monthIndex, 0).getDate()

    return Array.from({ length: 42 }, (_, index) => {
      const inMonthIndex = index - mondayOffset
      if (inMonthIndex < 0) return { day: previousMonthDays + inMonthIndex + 1, muted: true }
      if (inMonthIndex >= numberOfDays) return { day: inMonthIndex - numberOfDays + 1, muted: true }
      return { day: inMonthIndex + 1, muted: false }
    })
  }, [month])

  const monthLabel = month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })

  function changeMonth(delta) {
    setMonth(current => new Date(current.getFullYear(), current.getMonth() + delta, 1))
  }

  function toggleSymptom(id) {
    setSelectedSymptoms(current => {
      const next = current.includes(id) ? current.filter(item => item !== id) : [...current, id]
      localStorage.setItem('periodTrackerSymptoms', JSON.stringify(next))
      return next
    })
  }

  function logPeriod() {
    const settings = { year: month.getFullYear(), month: month.getMonth(), day: selectedDay }
    localStorage.setItem('periodTrackerSettings', JSON.stringify(settings))
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand" aria-label="Flo period tracker">
          <span className="brand-mark">F</span>
          <span>flo</span>
        </div>

        <nav className="main-nav" aria-label="Primary navigation">
          {[
            ['Today', 'drop'],
            ['Calendar', 'calendar'],
            ['Insights', 'chart'],
          ].map(([label, icon]) => (
            <button key={label} className={activeNav === label ? 'active' : ''} onClick={() => setActiveNav(label)}>
              <Icon name={icon} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <button className="settings-link" onClick={() => setActiveNav('Settings')}>
          <Icon name="gear" />
          <span>Settings</span>
        </button>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <p className="eyebrow">FRIDAY, SEPTEMBER 18</p>
            <h1>Good morning, Maya</h1>
          </div>
          <button className="avatar" aria-label="Open profile">M</button>
        </header>

        {activeNav === 'Today' ? (
          <div className="dashboard">
            <section className="cycle-card">
              <div className="cycle-ring">
                <svg viewBox="0 0 220 220" aria-hidden="true">
                  <circle className="ring-track" cx="110" cy="110" r="92"/>
                  <circle className="ring-progress" cx="110" cy="110" r="92"/>
                </svg>
                <div className="ring-content">
                  <span>Day</span>
                  <strong>18</strong>
                  <small>of cycle</small>
                </div>
              </div>
              <div className="cycle-info">
                <span className="status-pill">OVULATION WINDOW</span>
                <h2>Peak fertility in 2 days</h2>
                <p>You're in your most fertile phase. Your next period is estimated for October 2.</p>
                <button className="primary-button" onClick={logPeriod}>
                  <Icon name="plus" size={18} />
                  Log period
                </button>
              </div>
            </section>

            <section className="calendar-card">
              <div className="card-heading">
                <h2>{monthLabel}</h2>
                <div className="month-controls">
                  <button onClick={() => changeMonth(-1)} aria-label="Previous month">‹</button>
                  <button onClick={() => changeMonth(1)} aria-label="Next month">›</button>
                </div>
              </div>
              <div className="weekdays">
                {weekdays.map(day => <span key={day}>{day}</span>)}
              </div>
              <div className="calendar-grid">
                {days.map((date, index) => (
                  <button
                    key={`${date.day}-${index}`}
                    className={[
                      date.muted ? 'muted' : '',
                      !date.muted && date.day === selectedDay ? 'selected' : '',
                      !date.muted && date.day >= 16 && date.day <= 20 ? 'fertile' : '',
                    ].join(' ').trim()}
                    onClick={() => !date.muted && setSelectedDay(date.day)}
                    disabled={date.muted}
                  >
                    {date.day}
                  </button>
                ))}
              </div>
              <div className="calendar-legend">
                <span><i className="legend-period"></i>Period</span>
                <span><i className="legend-fertile"></i>Fertile</span>
                <span><i className="legend-ovulation"></i>Ovulation</span>
              </div>
            </section>

            <section className="symptoms-card">
              <div className="card-heading">
                <div>
                  <p className="eyebrow">DAILY CHECK-IN</p>
                  <h2>How are you feeling?</h2>
                </div>
              </div>
              <div className="symptom-grid">
                {symptoms.map(symptom => (
                  <button
                    key={symptom.id}
                    className={selectedSymptoms.includes(symptom.id) ? 'selected' : ''}
                    onClick={() => toggleSymptom(symptom.id)}
                  >
                    <Icon name={symptom.icon} size={22} />
                    <span>{symptom.label}</span>
                  </button>
                ))}
              </div>
            </section>
          </div>
        ) : (
          <section className="placeholder-card">
            <p className="eyebrow">{activeNav.toUpperCase()}</p>
            <h2>{activeNav} view</h2>
            <p>Your {activeNav.toLowerCase()} tools will live here.</p>
          </section>
        )}
      </main>
    </div>
  )
}

export default App
