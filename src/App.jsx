import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  addDays,
  daysBetween,
  formatDate,
  getCalendarDays,
  getCycleInsights,
  getPregnancyProgress,
  toDateKey,
} from './dateUtils.js'
import {
  clearTrackerData,
  DEFAULT_SETTINGS,
  deleteDailyLog,
  deletePeriod,
  endPeriod,
  loadTrackerData,
  markPeriodStart,
  restoreTrackerData,
  saveDailyLog,
  saveSettings,
  validateBackup,
} from './storage.js'
import {
  clearCloudTrackerData,
  deleteCloudDailyLog,
  deleteCloudPeriod,
  endCloudPeriod,
  loadCloudTrackerData,
  restoreCloudTrackerData,
  saveCloudDailyLog,
  saveCloudSettings,
  startCloudPeriod,
} from './cloudStorage.js'
import { supabase, supabaseConfigError, supabaseConfigured } from './supabaseClient.js'
import './App.css'

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const SYMPTOMS = [
  'Cramps',
  'Headache',
  'Bloating',
  'Fatigue',
  'Backache',
  'Tender breasts',
  'Acne',
  'Cravings',
]
const ACTIVITIES = [
  ['rest', 'Rest'],
  ['light_movement', 'Light movement'],
  ['exercise', 'Exercise'],
  ['other', 'Other activity'],
]
const MOODS = ['Calm', 'Happy', 'Tired', 'Anxious', 'Irritable', 'Low', 'Energetic']
const FLOW_OPTIONS = [
  ['none', 'No flow'],
  ['spotting', 'Spotting'],
  ['light', 'Light'],
  ['medium', 'Medium'],
  ['heavy', 'Heavy'],
]
const MUCUS_OPTIONS = [
  ['', 'Not recorded'],
  ['dry', 'Dry'],
  ['sticky', 'Sticky'],
  ['creamy', 'Creamy'],
  ['watery', 'Watery'],
  ['egg_white', 'Clear and stretchy'],
]

function createLogDraft(log) {
  return {
    flow: log?.flow || 'none',
    mood: log?.mood || '',
    symptoms: log?.symptoms || [],
    painLevel: log?.painLevel ?? '',
    activity: log?.activity || '',
    sleepHours: log?.sleepHours ?? '',
    medications: log?.medications || [],
    cervicalMucus: log?.cervicalMucus || '',
    basalTemperature: log?.basalTemperature ?? '',
    note: log?.note || '',
  }
}

function csvCell(value) {
  let text = String(value ?? '')
  if (/^[=+\-@]/.test(text)) text = `'${text}`
  return `"${text.replaceAll('"', '""')}"`
}

function downloadCsvReport(data, today) {
  const headers = ['Date', 'Flow', 'Mood', 'Symptoms', 'Pain level', 'Activity', 'Sleep hours', 'Medications', 'Cervical mucus', 'Basal temperature (C)', 'Notes']
  const rows = [...data.logs]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(log => [
      log.date,
      log.flow,
      log.mood,
      (log.symptoms || []).join('; '),
      log.painLevel ?? '',
      log.activity || '',
      log.sleepHours ?? '',
      (log.medications || []).join('; '),
      log.cervicalMucus || '',
      log.basalTemperature ?? '',
      log.note || '',
    ])
  const csv = [headers, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.style.display = 'none'
  document.body.appendChild(link)
  link.href = url
  link.download = `cycle-tracker-report-${today}.csv`
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

function downloadJsonBackup(data, today) {
  const blob = new Blob([JSON.stringify({
    format: 'cycle-care-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: data.settings,
    periods: data.periods,
    dailyLogs: data.logs,
  }, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.style.display = 'none'
  document.body.appendChild(link)
  link.href = url
  link.download = `period-tracker-${today}.json`
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

const HEALTH_TOPICS = [
  {
    category: 'Cycle basics',
    title: 'How cycle timing works',
    text: 'Cycle day one is the first day of menstrual bleeding. Cycle length is counted from that day to the day before the next period starts. Length and symptoms can vary from cycle to cycle.',
  },
  {
    category: 'Cycle basics',
    title: 'What to record',
    text: 'Recording period start dates, flow, symptoms, pain, mood, sleep, activity, and notes can help you look back for patterns. A few cycles are more informative than a single month, but patterns still do not predict exactly what will happen next.',
  },
  {
    category: 'Understanding your body',
    title: 'Why symptoms can change',
    text: 'People can notice different physical or emotional symptoms at different points in a cycle. Stress, sleep, medication, health conditions, and many other factors can also affect how you feel.',
  },
  {
    category: 'Understanding your body',
    title: 'Ovulation estimates',
    text: 'Ovulation timing varies and cannot be confirmed by a calendar estimate alone. This tracker’s fertile-window dates are estimates based on past cycle starts, not a way to prevent pregnancy.',
  },
  {
    category: 'Understanding your body',
    title: 'Cycle variation',
    text: 'Cycles do not always arrive on the same day. A change in pattern can have many causes. If a change concerns you or continues, a healthcare professional can help assess it in context.',
  },
  {
    category: 'Understanding your body',
    title: 'Fertility observations',
    text: 'Cervical mucus and waking basal body temperature can be recorded as personal observations. They are affected by many factors and do not confirm ovulation on their own. Calendar estimates and these logs should not be used as contraception.',
  },
  {
    category: 'Comfort and wellbeing',
    title: 'Tracking pain and symptoms',
    text: 'A brief daily record of pain level, symptoms, medication taken, sleep, and activity may help you describe changes during a healthcare appointment. The tracker does not recommend medication or assess symptoms.',
  },
  {
    category: 'Privacy',
    title: 'Backups and shared devices',
    text: 'A downloaded data report can contain sensitive health information. Keep it somewhere private, and delete copies you no longer need. Browser data can also be visible to others who use this device profile.',
  },
  {
    category: 'Using the tracker',
    title: 'Reminder limits',
    text: 'Browser reminders are generated on this device only while the tracker is open and permission is allowed. A reminder date is an estimate based on recorded cycle history, not a medical prediction.',
  },
  {
    category: 'Care and support',
    title: 'When to contact a clinician',
    text: 'Consider seeking medical advice for very heavy bleeding, severe or worsening pain, bleeding between periods, fainting, or symptoms that interfere with daily activities.',
  },
  {
    category: 'Pregnancy',
    title: 'Due-date estimates',
    text: 'Pregnancy tracking uses the due date you enter and estimates gestational age from a 40-week pregnancy. Due dates and week counts are estimates, not confirmation of pregnancy or a substitute for prenatal care.',
  },
  {
    category: 'Privacy',
    title: 'Your tracker data',
    text: 'In local mode, cycle dates, notes, symptoms, and settings stay in this browser. In Supabase mode, they are stored in your signed-in account and protected by database access policies. Use a private device and keep exported backups secure.',
  },
]

function greetingForTime(hour) {
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

function isWithinRange(date, start, end) {
  return Boolean(start && end && date >= start && date <= end)
}

function App() {
  const [activeNav, setActiveNav] = useState('Today')
  const [today] = useState(() => toDateKey(new Date()))
  const [selectedDate, setSelectedDate] = useState(() => toDateKey(new Date()))
  const [visibleMonth, setVisibleMonth] = useState(() => {
    const now = new Date()
    return new Date(now.getFullYear(), now.getMonth(), 1)
  })
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [search, setSearch] = useState('')
  const [logEdits, setLogEdits] = useState({})
  const [settingsEdits, setSettingsEdits] = useState(null)
  const [greeting] = useState(() => greetingForTime(new Date().getHours()))
  const [session, setSession] = useState(null)
  const [authReady, setAuthReady] = useState(!supabaseConfigured)
  const userId = session?.user?.id

  const loadCurrentTrackerData = useCallback(() => {
    return userId ? loadCloudTrackerData(userId) : loadTrackerData()
  }, [userId])

  const saveCurrentSettings = useCallback(settings => {
    return userId ? saveCloudSettings(userId, settings) : saveSettings(settings)
  }, [userId])

  function saveCurrentDailyLog(log) {
    return userId ? saveCloudDailyLog(userId, log) : saveDailyLog(log)
  }

  function deleteCurrentDailyLog(date) {
    return userId ? deleteCloudDailyLog(userId, date) : deleteDailyLog(date)
  }

  function startCurrentPeriod(date) {
    return userId ? startCloudPeriod(date) : markPeriodStart(date)
  }

  function endCurrentPeriod(date) {
    return userId ? endCloudPeriod(date) : endPeriod(date)
  }

  function deleteCurrentPeriod(date) {
    return userId ? deleteCloudPeriod(userId, date) : deletePeriod(date)
  }

  useEffect(() => {
    if (!supabaseConfigured) return undefined
    let active = true
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (active) {
        setSession(nextSession)
        if (!nextSession) setData(null)
      }
    })
    supabase.auth.getSession()
      .then(result => {
        if (result.error) throw result.error
        if (active) {
          setSession(result.data.session)
          setAuthReady(true)
        }
      })
      .catch(authError => {
        if (active) {
          setError(`Could not check your Supabase sign-in: ${authError.message}`)
          setAuthReady(true)
        }
      })
    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!authReady) return undefined
    if (supabaseConfigured && !userId) {
      return undefined
    }

    let active = true
    loadCurrentTrackerData()
      .then(result => {
        if (active) setData(result)
      })
      .catch(loadError => {
        if (active) {
          setError(`Could not load your ${userId ? 'cloud' : 'local'} tracker data: ${loadError.message}`)
          setData(null)
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [authReady, userId, loadCurrentTrackerData])

  const selectedLog = data?.logs.find(log => log.date === selectedDate)
  const logDraft = logEdits[selectedDate] || createLogDraft(selectedLog)
  const settingsDraft = settingsEdits || data?.settings || DEFAULT_SETTINGS

  const insights = useMemo(
    () => data ? getCycleInsights(data.periods, data.settings, today) : null,
    [data, today],
  )

  async function performAction(action, successMessage) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
      const refreshedData = await loadCurrentTrackerData()
      setData(refreshedData)
      setNotice(successMessage)
      return true
    } catch (actionError) {
      setError(actionError.message || 'The change could not be saved.')
      return false
    } finally {
      setBusy(false)
    }
  }

  async function authenticate(email, password, mode) {
    setBusy(true)
    setLoading(true)
    setError('')
    setNotice('')
    try {
      const result = mode === 'signup'
      ? await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: window.location.href },
      })
        : await supabase.auth.signInWithPassword({ email, password })
      if (result.error) throw result.error
      if (mode === 'signup' && !result.data.session) {
        setNotice('Check your email to confirm your account, then sign in.')
      }
    } catch (authError) {
      setError(authError.message || 'Could not sign in.')
    } finally {
      setBusy(false)
    }
  }

  async function signOut() {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const { error: signOutError } = await supabase.auth.signOut()
      if (signOutError) throw signOutError
      setSession(null)
      setData(null)
      setNotice('You have signed out.')
    } catch (signOutError) {
      setError(signOutError.message || 'Could not sign out.')
    } finally {
      setBusy(false)
    }
  }

  async function exportLocalBackup() {
    setError('')
    setNotice('')
    try {
      const localData = await loadTrackerData()
      downloadJsonBackup(localData, today)
      setNotice('Your local device backup was downloaded.')
    } catch (exportError) {
      setError(`Could not export local tracker data: ${exportError.message}`)
    }
  }

  function changeMonth(delta) {
    setVisibleMonth(current => new Date(current.getFullYear(), current.getMonth() + delta, 1))
  }

  function selectCalendarDate(date) {
    setSelectedDate(date)
    const selected = new Date(`${date}T00:00:00`)
    setVisibleMonth(new Date(selected.getFullYear(), selected.getMonth(), 1))
  }

  function updateLog(date, field, value) {
    setLogEdits(current => {
      const currentDraft = current[date] || createLogDraft(data.logs.find(log => log.date === date))
      return { ...current, [date]: { ...currentDraft, [field]: value } }
    })
  }

  function toggleSymptom(date, symptom) {
    setLogEdits(current => {
      const currentDraft = current[date] || createLogDraft(data.logs.find(log => log.date === date))
      return {
        ...current,
        [date]: {
          ...currentDraft,
          symptoms: currentDraft.symptoms.includes(symptom)
            ? currentDraft.symptoms.filter(item => item !== symptom)
            : [...currentDraft.symptoms, symptom],
        },
      }
    })
  }

  async function saveLog(date) {
    const draft = logEdits[date] || createLogDraft(data.logs.find(log => log.date === date))
    const saved = await performAction(
      () => saveCurrentDailyLog({ ...draft, date }),
      `Saved check-in for ${formatDate(date)}.`,
    )
    if (saved) {
      setLogEdits(current => {
        const next = { ...current }
        delete next[date]
        return next
      })
    }
  }

  async function clearLog(date) {
    await performAction(
      () => deleteCurrentDailyLog(date),
      `Removed check-in for ${formatDate(date)}.`,
    )
  }

  async function saveCycleSettings(event) {
    event?.preventDefault()
    const cycleLength = Number(settingsDraft.cycleLength)
    const periodLength = Number(settingsDraft.periodLength)
    const reminderDaysBefore = Number(settingsDraft.reminderDaysBefore)
    if (!Number.isInteger(cycleLength) || cycleLength < 15 || cycleLength > 60) {
      setError('Cycle length must be a whole number from 15 to 60 days.')
      return
    }
    if (!Number.isInteger(periodLength) || periodLength < 1 || periodLength > 15) {
      setError('Period length must be a whole number from 1 to 15 days.')
      return
    }
    if (!Number.isInteger(reminderDaysBefore) || reminderDaysBefore < 0 || reminderDaysBefore > 7) {
      setError('Reminder lead time must be between 0 and 7 days.')
      return
    }
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(settingsDraft.reminderTime)
      || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(settingsDraft.dailyReminderTime)) {
      setError('Choose a valid time for each reminder.')
      return
    }
    const customSymptoms = [...new Set(
      (Array.isArray(settingsDraft.customSymptoms) ? settingsDraft.customSymptoms : [])
        .filter(symptom => typeof symptom === 'string')
        .map(symptom => symptom.trim())
        .filter(Boolean),
    )]
    if (customSymptoms.length > 20 || customSymptoms.some(symptom => symptom.length > 40)) {
      setError('Use up to 20 custom symptoms, each no longer than 40 characters.')
      return
    }
    if (settingsDraft.pregnancyMode && !settingsDraft.pregnancyDueDate) {
      setError('Enter the due date provided by your clinician to enable pregnancy tracking.')
      return
    }
    if (settingsDraft.pregnancyDueDate) {
      try {
        getPregnancyProgress(settingsDraft.pregnancyDueDate, today)
      } catch (dateError) {
        if (!(dateError instanceof RangeError)) throw dateError
        setError('Enter a valid pregnancy due date.')
        return
      }
    }
    const saved = await performAction(
      () => saveCurrentSettings({
        ...settingsDraft,
        cycleLength,
        periodLength,
        reminderDaysBefore,
        customSymptoms,
        pregnancyDueDate: settingsDraft.pregnancyDueDate || null,
      }),
      `Settings saved ${userId ? 'to your account' : 'on this device'}.`,
    )
    if (saved) setSettingsEdits(null)
  }

  async function toggleReminders(enabled) {
    if (enabled) {
      if (!('Notification' in window)) {
        setError('This browser does not support notifications.')
        return
      }
      try {
        const permission = await Notification.requestPermission()
        if (permission !== 'granted') {
          setError('Allow notifications in your browser to turn on reminders.')
          return
        }
      } catch (permissionError) {
        setError(`Could not enable notifications: ${permissionError.message}`)
        return
      }
    }
    const nextSettings = { ...settingsDraft, reminderEnabled: enabled }
    setSettingsEdits(nextSettings)
    const saved = await performAction(
      () => saveCurrentSettings(nextSettings),
      enabled ? 'Browser reminders are enabled.' : 'Browser reminders are turned off.',
    )
    if (saved) setSettingsEdits(null)
  }

  async function toggleDailyReminders(enabled) {
    if (enabled) {
      if (!('Notification' in window)) {
        setError('This browser does not support notifications.')
        return
      }
      try {
        const permission = await Notification.requestPermission()
        if (permission !== 'granted') {
          setError('Allow notifications in your browser to turn on reminders.')
          return
        }
      } catch (permissionError) {
        setError(`Could not enable notifications: ${permissionError.message}`)
        return
      }
    }
    const nextSettings = { ...settingsDraft, dailyReminderEnabled: enabled }
    setSettingsEdits(nextSettings)
    const saved = await performAction(
      () => saveCurrentSettings(nextSettings),
      enabled ? 'Daily reminders are enabled.' : 'Daily reminders are turned off.',
    )
    if (saved) setSettingsEdits(null)
  }

  useEffect(() => {
    if (!data?.settings.reminderEnabled || !insights?.nextPeriodStart) return undefined
    if (!('Notification' in window) || Notification.permission !== 'granted') return undefined

    let checking = false
    async function checkReminder() {
      if (checking) return
      const settings = data.settings
      const currentDate = toDateKey(new Date())
      const daysUntilPeriod = daysBetween(currentDate, insights.nextPeriodStart)
      const [hour, minute] = settings.reminderTime.split(':').map(Number)
      const now = new Date()
      const reminderTimePassed = now.getHours() * 60 + now.getMinutes() >= hour * 60 + minute

      if (
        daysUntilPeriod < 0
        || daysUntilPeriod > settings.reminderDaysBefore
        || !reminderTimePassed
        || settings.lastReminderDate === currentDate
      ) return

      checking = true
      try {
        new Notification('Period tracker reminder', {
          body: `Your next period is estimated around ${formatDate(insights.nextPeriodStart)}. This is only an estimate.`,
        })
        const nextSettings = { ...settings, lastReminderDate: currentDate }
        await saveCurrentSettings(nextSettings)
        setData(current => current ? { ...current, settings: nextSettings } : current)
      } catch (reminderError) {
        setError(`Could not show a reminder: ${reminderError.message}`)
      } finally {
        checking = false
      }
    }

    checkReminder()
    const interval = window.setInterval(checkReminder, 60_000)
    window.addEventListener('focus', checkReminder)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', checkReminder)
    }
  }, [data, insights, saveCurrentSettings])

  useEffect(() => {
    if (!data?.settings.dailyReminderEnabled) return undefined
    if (!('Notification' in window) || Notification.permission !== 'granted') return undefined

    let checking = false
    async function checkDailyReminder() {
      if (checking) return
      const settings = data.settings
      const currentDate = toDateKey(new Date())
      const [hour, minute] = settings.dailyReminderTime.split(':').map(Number)
      const now = new Date()
      if (
        settings.lastDailyReminderDate === currentDate
        || now.getHours() * 60 + now.getMinutes() < hour * 60 + minute
      ) return

      checking = true
      try {
        new Notification('Daily check-in reminder', {
          body: 'Your optional daily tracker check-in is ready.',
        })
        const nextSettings = { ...settings, lastDailyReminderDate: currentDate }
        await saveCurrentSettings(nextSettings)
        setData(current => current ? { ...current, settings: nextSettings } : current)
      } catch (reminderError) {
        setError(`Could not show a reminder: ${reminderError.message}`)
      } finally {
        checking = false
      }
    }

    checkDailyReminder()
    const interval = window.setInterval(checkDailyReminder, 60_000)
    window.addEventListener('focus', checkDailyReminder)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', checkDailyReminder)
    }
  }, [data, saveCurrentSettings])

  function exportData() {
    if (!data) return
    downloadJsonBackup(data, today)
    setNotice('Your data export was downloaded.')
  }

  async function importBackup(event) {
    const input = event.currentTarget
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    if (file.size > 25 * 1024 * 1024) {
      setError('Backup files must be 25 MB or smaller.')
      return
    }

    setError('')
    setNotice('')
    let backup
    try {
      backup = JSON.parse(await file.text())
      validateBackup(backup)
    } catch (backupError) {
      setError(backupError.message || 'This file is not a valid tracker backup.')
      return
    }

    const destination = userId ? 'your cloud account' : 'this device'
    if (!window.confirm(`Replace all periods, daily logs, and settings in ${destination} with the selected backup? This cannot be undone.`)) return
    const restored = await performAction(
      () => userId ? restoreCloudTrackerData(backup) : restoreTrackerData(backup),
      `Backup restored to ${userId ? 'your cloud account' : 'this device'}.`,
    )
    if (restored) {
      setSettingsEdits(null)
      setLogEdits({})
    }
  }

  async function eraseData() {
    const destination = userId ? 'your cloud account' : 'this browser'
    if (!window.confirm(`Delete all periods, daily logs, and settings from ${destination}? This cannot be undone.`)) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (userId) await clearCloudTrackerData()
      else await clearTrackerData()
      const emptyData = {
        settings: { ...DEFAULT_SETTINGS },
        periods: [],
        logs: [],
      }
      setData(emptyData)
      setSettingsEdits(null)
      setLogEdits({})
      setNotice(`All tracker data was deleted from ${userId ? 'your cloud account' : 'this browser'}.`)
    } catch (deleteError) {
      setError(deleteError.message || 'Your data could not be deleted.')
    } finally {
      setBusy(false)
    }
  }

  async function removePeriod(startDate) {
    await performAction(
      () => deleteCurrentPeriod(startDate),
      `Removed the period starting ${formatDate(startDate)}.`,
    )
  }

  const pageTitles = {
    Today: 'Your daily check-in',
    Calendar: 'Your cycle calendar',
    Insights: 'Your cycle insights',
    Learn: 'Cycle health guide',
    Settings: 'Your tracker settings',
  }
  function openToday() {
    setSelectedDate(today)
    const date = new Date(`${today}T00:00:00`)
    setVisibleMonth(new Date(date.getFullYear(), date.getMonth(), 1))
    setActiveNav('Today')
  }

  function updateSettingsDraft(update) {
    setSettingsEdits(current => {
      const currentDraft = current || data.settings
      return typeof update === 'function' ? update(currentDraft) : update
    })
  }

  if (supabaseConfigError) {
    return (
      <main className="loading-screen">
        <h1>Supabase setup is incomplete</h1>
        <p>Set both VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY, or remove both to use local storage.</p>
      </main>
    )
  }

  if (!authReady) {
    return <main className="loading-screen" aria-live="polite">Opening your private tracker…</main>
  }

  if (supabaseConfigured && !session) {
    return (
      <AuthPage
        busy={busy}
        error={error}
        notice={notice}
        onAuthenticate={authenticate}
        onExportLocal={exportLocalBackup}
      />
    )
  }

  if (loading) {
    return <main className="loading-screen" aria-live="polite">Opening your private tracker…</main>
  }

  if (!data) {
    return (
      <main className="loading-screen">
        <h1>Your tracker could not open</h1>
        <p>{error}</p>
        <p>{userId ? 'Your cloud records were not changed.' : 'Your health information has not been uploaded anywhere.'}</p>
      </main>
    )
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button className="brand" type="button" onClick={openToday} aria-label="Cycle Care home">
          <span className="brand-mark">C</span>
          <span>cycle care</span>
        </button>
        <p className="sidebar-caption">YOUR PRIVATE CYCLE SPACE</p>
        <nav className="main-nav" aria-label="Main navigation">
          {[
            ['Today', '◷'],
            ['Calendar', '▦'],
            ['Insights', '⌁'],
            ['Learn', '✳'],
            ['Settings', '⚙'],
          ].map(([label, icon]) => (
            <button
              key={label}
              className={activeNav === label ? 'active' : ''}
              aria-current={activeNav === label ? 'page' : undefined}
              onClick={() => {
                if (label === 'Today') openToday()
                else setActiveNav(label)
              }}
            >
              <span className="nav-icon" aria-hidden="true">{icon}</span>
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="privacy-chip"><span aria-hidden="true">●</span> {userId ? 'Private cloud account' : 'Stored on this device'}</div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <p className="eyebrow">{formatDate(today, { weekday: 'long', month: 'long', day: 'numeric' }).toUpperCase()}</p>
            <h1>{activeNav === 'Today' ? `${greeting}` : pageTitles[activeNav]}</h1>
          </div>
          <button className="date-pill" onClick={() => setActiveNav('Calendar')}>
            <span aria-hidden="true">▦</span> {formatDate(today, { month: 'short', day: 'numeric' })}
          </button>
        </header>

        {(error || notice) && (
          <div className={`feedback ${error ? 'feedback-error' : 'feedback-success'}`} role={error ? 'alert' : 'status'}>
            <span>{error || notice}</span>
            <button aria-label="Dismiss message" onClick={() => { setError(''); setNotice('') }}>×</button>
          </div>
        )}

        {activeNav === 'Today' && (
          <TodayPage
            today={today}
            data={data}
            insights={insights}
            cloudMode={Boolean(userId)}
            customSymptoms={data.settings.customSymptoms}
            logDraft={logDraft}
            busy={busy}
            onOpenCalendar={() => setActiveNav('Calendar')}
            onUpdateLog={(field, value) => updateLog(today, field, value)}
            onToggleSymptom={symptom => toggleSymptom(today, symptom)}
            onSaveLog={() => saveLog(today)}
            onClearLog={() => clearLog(today)}
          />
        )}

        {activeNav === 'Calendar' && (
          <CalendarPage
            today={today}
            data={data}
            insights={insights}
            cloudMode={Boolean(userId)}
            customSymptoms={data.settings.customSymptoms}
            visibleMonth={visibleMonth}
            selectedDate={selectedDate}
            logDraft={logDraft}
            busy={busy}
            onChangeMonth={changeMonth}
            onSelectDate={selectCalendarDate}
            onStartPeriod={() => performAction(
              () => startCurrentPeriod(selectedDate),
              `Period started on ${formatDate(selectedDate)}.`,
            )}
            onEndPeriod={() => performAction(
              () => endCurrentPeriod(selectedDate),
              `Period ended on ${formatDate(selectedDate)}.`,
            )}
            onUpdateLog={(field, value) => updateLog(selectedDate, field, value)}
            onToggleSymptom={symptom => toggleSymptom(selectedDate, symptom)}
            onSaveLog={() => saveLog(selectedDate)}
            onClearLog={() => clearLog(selectedDate)}
          />
        )}

        {activeNav === 'Insights' && (
          <InsightsPage
            data={data}
            insights={insights}
            today={today}
            onRemovePeriod={removePeriod}
            onExportCsv={() => downloadCsvReport(data, today)}
            busy={busy}
          />
        )}

        {activeNav === 'Learn' && (
          <LearnPage search={search} onSearch={setSearch} />
        )}

        {activeNav === 'Settings' && (
          <SettingsPage
            data={data}
            settingsDraft={settingsDraft}
            busy={busy}
            onUpdateSettings={updateSettingsDraft}
            onSaveSettings={saveCycleSettings}
            onToggleReminders={toggleReminders}
            onToggleDailyReminders={toggleDailyReminders}
            onExport={exportData}
            onImport={importBackup}
            onErase={eraseData}
            cloudMode={Boolean(userId)}
            accountEmail={session?.user?.email}
            onSignOut={signOut}
          />
        )}
      </main>
    </div>
  )
}

function AuthPage({ busy, error, notice, onAuthenticate, onExportLocal }) {
  const [mode, setMode] = useState('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  function submit(event) {
    event.preventDefault()
    onAuthenticate(email.trim(), password, mode)
  }

  return (
    <main className="auth-screen">
      <section className="card auth-card">
        <div className="brand auth-brand"><span className="brand-mark">C</span><span>cycle care</span></div>
        <p className="eyebrow">PRIVATE CYCLE SPACE</p>
        <h1>{mode === 'signin' ? 'Sign in to your tracker' : 'Create your account'}</h1>
        <p className="auth-description">Your tracker records will be available in this signed-in account across your devices.</p>
        {(error || notice) && (
          <div className={`feedback ${error ? 'feedback-error' : 'feedback-success'}`} role={error ? 'alert' : 'status'}>
            {error || notice}
          </div>
        )}
        <form className="auth-form" onSubmit={submit}>
          <label>
            <span>Email</span>
            <input type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} />
          </label>
          <label>
            <span>Password</span>
            <input
              type="password"
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              minLength="6"
              required
              value={password}
              onChange={event => setPassword(event.target.value)}
            />
            <small>Use at least 6 characters.</small>
          </label>
          <button className="button button-primary" type="submit" disabled={busy}>
            {busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Create account'}
          </button>
        </form>
        <button
          className="auth-mode-toggle"
          type="button"
          disabled={busy}
          onClick={() => setMode(current => current === 'signin' ? 'signup' : 'signin')}
        >
          {mode === 'signin' ? 'New here? Create an account' : 'Already have an account? Sign in'}
        </button>
        <p className="auth-data-note">
          Existing browser records are not uploaded automatically. Download them here before signing in, then restore the JSON backup from Settings.
        </p>
        <button className="button button-secondary auth-export-button" type="button" disabled={busy} onClick={onExportLocal}>
          Download this device's local data
        </button>
      </section>
    </main>
  )
}

function CycleSummary({ insights, settings, today, onOpenCalendar }) {
  const daysUntilPeriod = insights.nextPeriodStart ? daysBetween(today, insights.nextPeriodStart) : null
  const cycleProgress = insights.cycleDay ? Math.min(100, (insights.cycleDay / insights.cycleLength) * 100) : 0

  return (
    <section className="cycle-summary card">
      <div className="cycle-summary-main">
        <div className="cycle-ring" style={{ '--cycle-progress': `${cycleProgress}%` }}>
          <span className="cycle-ring-label">{insights.cycleDay ? `Day ${insights.cycleDay}` : 'Start here'}</span>
          <strong>{insights.cycleDay || '—'}</strong>
          <small>{insights.cycleDay ? `of ${insights.cycleLength}` : 'Log a period'}</small>
        </div>
        <div className="cycle-copy">
          <p className="eyebrow">CYCLE OVERVIEW</p>
          <h2>{insights.nextPeriodStart ? `Next period around ${formatDate(insights.nextPeriodStart, { month: 'short', day: 'numeric' })}` : 'Build your cycle history'}</h2>
          <p>
            {daysUntilPeriod === null
              ? 'Add your most recent period start to begin personal estimates.'
              : `About ${daysUntilPeriod} ${daysUntilPeriod === 1 ? 'day' : 'days'} away, based on the dates you logged.`}
          </p>
          <button className="button button-primary" onClick={onOpenCalendar}>Open cycle calendar <span aria-hidden="true">→</span></button>
        </div>
      </div>
      <div className="cycle-summary-stats">
        <div><span>Typical cycle</span><strong>{insights.averageCycleLength || settings.cycleLength} days</strong></div>
        <div><span>Period length</span><strong>{settings.periodLength} days</strong></div>
        <div><span>Last logged start</span><strong>{insights.lastPeriodStart ? formatDate(insights.lastPeriodStart, { month: 'short', day: 'numeric' }) : 'Not yet'}</strong></div>
      </div>
      <p className="small-note">Cycle and ovulation dates are estimates, not medical advice or contraception.</p>
    </section>
  )
}

function PregnancySummary({ settings, today }) {
  if (!settings.pregnancyDueDate) {
    return (
      <section className="pregnancy-summary card">
        <p className="eyebrow">PREGNANCY TRACKING</p>
        <h2>Add your clinician-provided due date in Settings</h2>
        <p>Cycle forecasts are paused while pregnancy tracking is on.</p>
      </section>
    )
  }
  const progress = getPregnancyProgress(settings.pregnancyDueDate, today)
  const dueDateMessage = progress.daysUntilDue > 0
    ? `Estimated due date in ${progress.daysUntilDue} ${progress.daysUntilDue === 1 ? 'day' : 'days'}`
    : progress.daysUntilDue === 0
      ? 'Estimated due date is today'
      : `Estimated due date was ${Math.abs(progress.daysUntilDue)} ${progress.daysUntilDue === -1 ? 'day' : 'days'} ago`

  return (
    <section className="pregnancy-summary card">
      <p className="eyebrow">PREGNANCY TRACKING</p>
      <h2>Estimated gestational age</h2>
      <strong className="pregnancy-age">
        {progress.notStarted
          ? 'Not yet reached from this due date'
          : `${progress.weeks} weeks, ${progress.days} days`}
      </strong>
      <p>{dueDateMessage} · {formatDate(settings.pregnancyDueDate)}</p>
      <p className="small-note">This is an estimate based on your entered due date, not medical guidance. Follow your clinician’s care plan.</p>
    </section>
  )
}

function TodayPage({
  today,
  data,
  insights,
  cloudMode,
  customSymptoms,
  logDraft,
  busy,
  onOpenCalendar,
  onUpdateLog,
  onToggleSymptom,
  onSaveLog,
  onClearLog,
}) {
  const todayLog = data.logs.find(log => log.date === today)
  const nextEvent = insights.nextPeriodStart
    ? `Estimated next period: ${formatDate(insights.nextPeriodStart)}`
    : 'Log your last period start to see estimates.'

  return (
    <div className="page-stack">
      <div className="today-grid">
        {data.settings.pregnancyMode
          ? <PregnancySummary settings={data.settings} today={today} />
          : <CycleSummary insights={insights} settings={data.settings} today={today} onOpenCalendar={onOpenCalendar} />}
        {data.settings.pregnancyMode ? (
          <section className="next-card card">
            <p className="eyebrow">A GENTLE NOTE</p>
            <h2>Keep following your care plan</h2>
            <p>Pregnancy information here is general. Contact your clinician with questions about your health or pregnancy.</p>
          </section>
        ) : (
          <section className="next-card card">
            <div className="card-icon" aria-hidden="true">✦</div>
            <p className="eyebrow">UP NEXT</p>
            <h2>{nextEvent}</h2>
            {insights.ovulationDate && (
              <p>Calendar estimate for ovulation: <strong>{formatDate(insights.ovulationDate)}</strong></p>
            )}
            {insights.fertileWindowStart && (
              <p>Estimated fertile window: {formatDate(insights.fertileWindowStart, { month: 'short', day: 'numeric' })}–{formatDate(insights.fertileWindowEnd, { month: 'short', day: 'numeric' })}</p>
            )}
            <p className="small-note">Timing varies. Estimates should not be used to avoid pregnancy.</p>
          </section>
        )}
      </div>

      <DailyLog
        key={today}
        date={today}
        log={logDraft}
        customSymptoms={customSymptoms}
        cloudMode={cloudMode}
        saved={Boolean(todayLog)}
        busy={busy}
        onUpdate={onUpdateLog}
        onToggleSymptom={onToggleSymptom}
        onSave={onSaveLog}
        onClear={onClearLog}
      />

      <section className="info-banner">
        <span className="info-mark" aria-hidden="true">i</span>
        <div>
          <strong>Private by design</strong>
          <p>{cloudMode
            ? 'Your tracker data syncs to your private account. Keep your sign-in details secure.'
            : 'Your cycle dates and notes stay in this browser on this device. No account or cloud sync is set up.'}</p>
        </div>
        <button className="text-button" onClick={onOpenCalendar}>View calendar <span aria-hidden="true">→</span></button>
      </section>
    </div>
  )
}

function CalendarPage({
  today,
  data,
  insights,
  cloudMode,
  customSymptoms,
  visibleMonth,
  selectedDate,
  logDraft,
  busy,
  onChangeMonth,
  onSelectDate,
  onStartPeriod,
  onEndPeriod,
  onUpdateLog,
  onToggleSymptom,
  onSaveLog,
  onClearLog,
}) {
  const monthDays = getCalendarDays(visibleMonth.getFullYear(), visibleMonth.getMonth())
  const monthLabel = visibleMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
  const selectedPeriod = data.periods.find(period => period.startDate === selectedDate)
  const openPeriod = data.periods
    .filter(period => !period.endDate && period.startDate <= today)
    .sort((a, b) => b.startDate.localeCompare(a.startDate))[0]
  const selectedLog = data.logs.find(log => log.date === selectedDate)
  const selectedDateHasPeriod = data.periods.some(period => {
    const end = period.endDate || period.startDate
    return isWithinRange(selectedDate, period.startDate, end)
  })
  const canStartPeriod = selectedDate <= today && !openPeriod && !selectedDateHasPeriod
  const canEndPeriod = Boolean(openPeriod && selectedDate >= openPeriod.startDate && selectedDate <= today)
  const predictedPeriodDays = new Set(
    !data.settings.pregnancyMode && insights.nextPeriodStart
      ? Array.from({ length: data.settings.periodLength }, (_, index) => addDays(insights.nextPeriodStart, index))
      : [],
  )

  return (
    <div className="page-stack">
      <div className="calendar-layout">
        <section className="calendar-panel card">
          <div className="calendar-heading">
            <div>
              <p className="eyebrow">CYCLE PLANNER</p>
              <h2>{monthLabel}</h2>
            </div>
            <div className="month-controls">
              <button onClick={() => onChangeMonth(-1)} aria-label="Previous month">‹</button>
              <button onClick={() => onChangeMonth(1)} aria-label="Next month">›</button>
            </div>
          </div>
          <div className="weekdays">
            {WEEKDAYS.map(day => <span key={day}>{day}</span>)}
          </div>
          <div className="calendar-grid">
            {monthDays.map(({ date, inMonth }) => {
              const isActualPeriod = data.periods.some(period => isWithinRange(date, period.startDate, period.endDate || period.startDate))
              const log = data.logs.find(item => item.date === date)
              const hasFlowLog = Boolean(log && log.flow !== 'none')
              const isPredicted = !isActualPeriod && predictedPeriodDays.has(date)
              const isFertile = !data.settings.pregnancyMode && isWithinRange(date, insights.fertileWindowStart, insights.fertileWindowEnd)
              const isOvulation = !data.settings.pregnancyMode && date === insights.ovulationDate
              const classes = [
                'calendar-day',
                !inMonth && 'outside-month',
                date === selectedDate && 'selected',
                date === today && 'today',
                (isActualPeriod || hasFlowLog) && 'actual-period',
                isPredicted && 'predicted-period',
                isFertile && 'fertile-day',
                isOvulation && 'ovulation-day',
              ].filter(Boolean).join(' ')

              return (
                <button
                  type="button"
                  key={date}
                  className={classes}
                  onClick={() => onSelectDate(date)}
                  aria-label={`${formatDate(date)}${isActualPeriod || hasFlowLog ? ', period logged' : ''}${isPredicted ? ', predicted period' : ''}${isFertile ? ', estimated fertile window' : ''}`}
                  aria-pressed={date === selectedDate}
                >
                  <span>{Number(date.slice(-2))}</span>
                  {(isActualPeriod || hasFlowLog || isPredicted || isFertile || isOvulation) && (
                    <i className="day-indicator" aria-hidden="true" />
                  )}
                </button>
              )
            })}
          </div>
          {!data.settings.pregnancyMode ? (
            <div className="calendar-legend">
            <span><i className="legend-dot actual" />Logged period</span>
            <span><i className="legend-dot predicted" />Estimate</span>
            <span><i className="legend-dot fertile" />Fertile window</span>
            <span><i className="legend-dot ovulation" />Ovulation estimate</span>
            </div>
          ) : (
            <div className="calendar-legend"><span><i className="legend-dot actual" />Logged period</span></div>
          )}
          <p className="small-note">
            {data.settings.pregnancyMode
              ? 'Cycle forecasts are paused during pregnancy tracking. Previously logged periods remain in your history.'
              : 'Estimates are based on your recorded dates and settings. They can be inaccurate, especially when cycles vary.'}
          </p>
        </section>

        <div className="selected-date-panel">
          <section className="selected-date-card card">
            <p className="eyebrow">SELECTED DAY</p>
            <h2>{formatDate(selectedDate)}</h2>
            <p>{selectedDate === today ? 'Today' : `${daysBetween(today, selectedDate) > 0 ? 'In' : ''} ${Math.abs(daysBetween(today, selectedDate))} ${Math.abs(daysBetween(today, selectedDate)) === 1 ? 'day' : 'days'} ${daysBetween(today, selectedDate) < 0 ? 'ago' : ''}`}</p>
            {selectedPeriod && (
              <p className="saved-period">
                Period started {formatDate(selectedPeriod.startDate)}
                {selectedPeriod.endDate ? ` and ended ${formatDate(selectedPeriod.endDate)}` : ' · ongoing'}
              </p>
            )}
            <div className="period-actions">
              {canStartPeriod && <button className="button button-primary" disabled={busy} onClick={onStartPeriod}>Log period start</button>}
              {canEndPeriod && <button className="button button-secondary" disabled={busy} onClick={onEndPeriod}>End period on this day</button>}
              {!canStartPeriod && !canEndPeriod && !selectedPeriod && (
                <p className="small-note">Select today or a past day to log a period.</p>
              )}
            </div>
          </section>
          {selectedDate <= today ? (
            <DailyLog
              key={selectedDate}
              date={selectedDate}
              log={logDraft}
              customSymptoms={customSymptoms}
              cloudMode={cloudMode}
              saved={Boolean(selectedLog)}
              busy={busy}
              onUpdate={onUpdateLog}
              onToggleSymptom={onToggleSymptom}
              onSave={onSaveLog}
              onClear={onClearLog}
            />
          ) : (
            <section className="future-date-note card">
              <p className="eyebrow">FUTURE DAY</p>
              <h2>Estimates only</h2>
              <p>You can view cycle estimates for this date, but daily check-ins are for today or past dates.</p>
            </section>
          )}
        </div>
      </div>

      <section className="card recent-periods">
        <div className="section-heading">
          <div><p className="eyebrow">YOUR HISTORY</p><h2>Period starts</h2></div>
          <span>{data.periods.length} logged</span>
        </div>
        {data.periods.length ? (
          <ul className="period-list">
            {[...data.periods].reverse().slice(0, 6).map(period => (
              <li key={period.startDate}>
                <span className="period-list-icon" aria-hidden="true">●</span>
                <span>{formatDate(period.startDate)}</span>
                <span className="period-list-meta">{period.endDate ? `Ended ${formatDate(period.endDate, { month: 'short', day: 'numeric' })}` : 'Ongoing'}</span>
              </li>
            ))}
          </ul>
        ) : <p className="empty-copy">Your period history will appear here after you log a start date.</p>}
      </section>
    </div>
  )
}

function DailyLog({ date, log, customSymptoms, cloudMode, saved, busy, onUpdate, onToggleSymptom, onSave, onClear }) {
  const [medicationDraft, setMedicationDraft] = useState('')
  const symptomOptions = [...SYMPTOMS, ...customSymptoms]

  function addMedication() {
    const medication = medicationDraft.trim()
    if (!medication || log.medications.includes(medication)) return
    onUpdate('medications', [...log.medications, medication])
    setMedicationDraft('')
  }

  return (
    <section className="daily-log card">
      <div className="section-heading">
        <div>
          <p className="eyebrow">DAILY CHECK-IN</p>
          <h2>{formatDate(date, { weekday: 'long', month: 'long', day: 'numeric' })}</h2>
        </div>
        <span className={`save-status ${saved ? 'is-saved' : ''}`}>{saved ? `Saved ${cloudMode ? 'to your account' : 'on this device'}` : 'Not saved yet'}</span>
      </div>

      <label className="field-label" htmlFor="flow">Flow</label>
      <select id="flow" value={log.flow} onChange={event => onUpdate('flow', event.target.value)}>
        {FLOW_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>

      <fieldset className="checkin-fieldset">
        <legend className="field-label">Symptoms</legend>
        <div className="choice-grid">
          {symptomOptions.map(symptom => (
            <label key={symptom} className={`choice-chip ${log.symptoms.includes(symptom) ? 'checked' : ''}`}>
              <input
                type="checkbox"
                checked={log.symptoms.includes(symptom)}
                onChange={() => onToggleSymptom(symptom)}
              />
              <span>{symptom}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <label className="field-label" htmlFor="mood">Mood</label>
      <select id="mood" value={log.mood} onChange={event => onUpdate('mood', event.target.value)}>
        <option value="">Choose a mood (optional)</option>
        {MOODS.map(mood => <option key={mood} value={mood}>{mood}</option>)}
      </select>

      <label className="field-label" htmlFor="pain-level">Pain level <span className="optional-label">0 = none, 10 = worst</span></label>
      <select id="pain-level" value={log.painLevel} onChange={event => onUpdate('painLevel', event.target.value)}>
        <option value="">Not recorded</option>
        {Array.from({ length: 11 }, (_, level) => <option key={level} value={level}>{level}</option>)}
      </select>

      <label className="field-label" htmlFor="activity">Activity</label>
      <select id="activity" value={log.activity} onChange={event => onUpdate('activity', event.target.value)}>
        <option value="">Not recorded</option>
        {ACTIVITIES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>

      <label className="field-label" htmlFor="sleep-hours">Sleep <span className="optional-label">hours, optional</span></label>
      <input
        className="log-input"
        id="sleep-hours"
        type="number"
        min="0"
        max="24"
        step="0.5"
        value={log.sleepHours}
        onChange={event => onUpdate('sleepHours', event.target.value)}
      />

      <fieldset className="checkin-fieldset">
        <legend className="field-label">Fertility observations <span className="optional-label">optional</span></legend>
        <div className="settings-fields">
          <label>
            <span>Cervical mucus</span>
            <select value={log.cervicalMucus} onChange={event => onUpdate('cervicalMucus', event.target.value)}>
              {MUCUS_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label>
            <span>Basal temperature <small>°C</small></span>
            <input
              type="number"
              min="30"
              max="45"
              step="0.01"
              placeholder="Optional"
              value={log.basalTemperature}
              onChange={event => onUpdate('basalTemperature', event.target.value)}
            />
          </label>
        </div>
        <p className="small-note">These personal observations do not confirm ovulation and are not contraception.</p>
      </fieldset>

      <label className="field-label" htmlFor="medication-entry">Medication <span className="optional-label">optional; record only what you took</span></label>
      <div className="medication-entry">
        <input
          id="medication-entry"
          value={medicationDraft}
          maxLength="80"
          placeholder="Add a medication name"
          onChange={event => setMedicationDraft(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter') {
              event.preventDefault()
              addMedication()
            }
          }}
        />
        <button className="button button-secondary" type="button" onClick={addMedication}>Add</button>
      </div>
      {log.medications.length > 0 && (
        <ul className="medication-list">
          {log.medications.map(medication => (
            <li key={medication}>
              <span>{medication}</span>
              <button type="button" aria-label={`Remove ${medication}`} onClick={() => onUpdate('medications', log.medications.filter(item => item !== medication))}>×</button>
            </li>
          ))}
        </ul>
      )}

      <label className="field-label" htmlFor="daily-note">Notes <span className="optional-label">optional</span></label>
      <textarea
        id="daily-note"
        rows="3"
        maxLength="1000"
        placeholder="Anything you want to remember about today?"
        value={log.note}
        onChange={event => onUpdate('note', event.target.value)}
      />
      <div className="form-footer">
        <span className="small-note">Your entry is stored only in this browser.</span>
        <div className="form-actions">
          {saved && <button className="text-button danger-text" disabled={busy} onClick={onClear}>Remove saved check-in</button>}
          <button className="button button-primary" disabled={busy} onClick={onSave}>{busy ? 'Saving…' : 'Save check-in'}</button>
        </div>
      </div>
    </section>
  )
}

function InsightsPage({ data, insights, today, onRemovePeriod, onExportCsv, busy }) {
  const cycleLengths = data.periods.slice(1).map((period, index) =>
    daysBetween(data.periods[index].startDate, period.startDate),
  )
  const cycleComparisons = data.periods.slice(1).map((period, index) => {
    const startDate = data.periods[index].startDate
    return {
      startDate,
      length: daysBetween(startDate, period.startDate),
      loggedDays: data.logs.filter(log => log.date >= startDate && log.date < period.startDate).length,
    }
  })
  const longestCycle = Math.max(...cycleComparisons.map(cycle => cycle.length), 1)
  const loggedDays = data.logs.length
  const loggedSymptoms = data.logs.reduce((total, log) => total + log.symptoms.length, 0)
  const latestLogs = [...data.logs].reverse().slice(0, 5)

  return (
    <div className="page-stack">
      <section className="insights-intro card">
        <p className="eyebrow">PERSONAL HISTORY</p>
        <h2>Patterns, not predictions</h2>
        <p>Insights are calculated from the dates and check-ins saved in this browser. More complete records make the summaries more useful.</p>
      </section>

      <div className="stats-grid">
        <StatCard label="Average cycle" value={insights.averageCycleLength ? `${insights.averageCycleLength} days` : 'Not enough data'} detail={cycleLengths.length ? `${cycleLengths.length} interval${cycleLengths.length === 1 ? '' : 's'} recorded` : 'Log two period starts'} />
        <StatCard label="Period starts" value={String(data.periods.length)} detail="Dates you have logged" />
        <StatCard label="Daily check-ins" value={String(loggedDays)} detail={`${loggedSymptoms} symptom selections saved`} />
        <StatCard
          label="Next estimated start"
          value={data.settings.pregnancyMode
            ? 'Paused'
            : insights.nextPeriodStart
              ? formatDate(insights.nextPeriodStart, { month: 'short', day: 'numeric' })
              : 'Not available'}
          detail={data.settings.pregnancyMode
            ? 'Pregnancy tracking is on'
            : insights.nextPeriodStart
              ? `${daysBetween(today, insights.nextPeriodStart)} days from today`
              : 'Log a period start'}
        />
      </div>

      <section className="card history-card">
        <div className="section-heading"><div><p className="eyebrow">CYCLE HISTORY</p><h2>Logged periods</h2></div></div>
        {data.periods.length ? (
          <div className="table-scroll">
            <table>
              <thead><tr><th>Start date</th><th>End date</th><th>Cycle length</th><th>Action</th></tr></thead>
              <tbody>
                {[...data.periods].reverse().map(period => {
                  const index = data.periods.findIndex(item => item.startDate === period.startDate)
                  const cycleLength = index > 0 ? daysBetween(data.periods[index - 1].startDate, period.startDate) : null
                  return (
                    <tr key={period.startDate}>
                      <td>{formatDate(period.startDate)}</td>
                      <td>{period.endDate ? formatDate(period.endDate) : 'Ongoing'}</td>
                      <td>{cycleLength ? `${cycleLength} days` : '—'}</td>
                      <td><button className="text-button danger-text" disabled={busy} onClick={() => onRemovePeriod(period.startDate)}>Remove</button></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            <span aria-hidden="true">◷</span>
            <h3>No cycle history yet</h3>
            <p>Log a period start in the calendar to begin building your personal history.</p>
          </div>
        )}
      </section>

      <section className="card history-card">
        <div className="section-heading">
          <div><p className="eyebrow">CYCLE COMPARISON</p><h2>Cycle lengths over time</h2></div>
          <span>{cycleComparisons.length} interval{cycleComparisons.length === 1 ? '' : 's'}</span>
        </div>
        {cycleComparisons.length ? (
          <div className="cycle-chart" role="list" aria-label="Cycle length comparison">
            {cycleComparisons.map(cycle => (
              <div className="cycle-chart-row" key={cycle.startDate} role="listitem">
                <span>{formatDate(cycle.startDate, { month: 'short', year: '2-digit' })}</span>
                <div className="cycle-chart-track">
                  <div className="cycle-chart-bar" style={{ width: `${Math.min(100, cycle.length / longestCycle * 100)}%` }} />
                </div>
                <strong>{cycle.length} days</strong>
                <small>{cycle.loggedDays} check-in{cycle.loggedDays === 1 ? '' : 's'}</small>
              </div>
            ))}
          </div>
        ) : (
          <p className="empty-copy">Log at least two period start dates to compare cycle lengths.</p>
        )}
        <p className="small-note">Past cycle lengths do not guarantee future timing.</p>
      </section>

      <section className="card history-card">
        <div className="section-heading">
          <div><p className="eyebrow">RECENT CHECK-INS</p><h2>Daily logs</h2></div>
          {data.logs.length > 0 && <button className="button button-secondary" onClick={onExportCsv}>Download CSV report</button>}
        </div>
        {latestLogs.length ? (
          <ul className="log-history">
            {latestLogs.map(log => (
              <li key={log.date}>
                <strong>{formatDate(log.date, { month: 'short', day: 'numeric' })}</strong>
                <span>{log.flow !== 'none' ? `${log.flow} flow` : 'No flow recorded'}</span>
                <span>{log.mood || 'No mood'}</span>
                <span>{log.symptoms.length ? log.symptoms.join(', ') : 'No symptoms'}</span>
                {log.painLevel !== null && log.painLevel !== undefined && <span>Pain: {log.painLevel}/10</span>}
                {log.sleepHours !== null && log.sleepHours !== undefined && <span>Sleep: {log.sleepHours}h</span>}
              </li>
            ))}
          </ul>
        ) : <p className="empty-copy">Saved daily check-ins will appear here.</p>}
      </section>
    </div>
  )
}

function StatCard({ label, value, detail }) {
  return (
    <section className="stat-card card">
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </section>
  )
}

function LearnPage({ search, onSearch }) {
  const topics = HEALTH_TOPICS.filter(topic =>
    `${topic.category} ${topic.title} ${topic.text}`.toLowerCase().includes(search.toLowerCase()),
  )

  return (
    <div className="page-stack">
      <section className="learn-intro card">
        <p className="eyebrow">A GENTLE GUIDE</p>
        <h2>Understand your cycle</h2>
        <p>Clear, general information to help you notice patterns and know when you may want professional support.</p>
        <label className="search-field">
          <span className="visually-hidden">Search health topics</span>
          <span aria-hidden="true">⌕</span>
          <input value={search} onChange={event => onSearch(event.target.value)} placeholder="Search cycle health topics" />
        </label>
      </section>
      <div className="learn-grid">
        {topics.map(topic => (
          <article className="learn-card card" key={topic.title}>
            <span className="topic-category">{topic.category}</span>
            <h3>{topic.title}</h3>
            <p>{topic.text}</p>
          </article>
        ))}
        {topics.length === 0 && <p className="empty-copy">No topics match your search. Try “cycle”, “privacy”, or “care”.</p>}
      </div>
      <p className="medical-disclaimer">This guide is general information, not a diagnosis or substitute for care from a qualified health professional.</p>
    </div>
  )
}

function SettingsPage({
  data,
  settingsDraft,
  busy,
  onUpdateSettings,
  onSaveSettings,
  onToggleReminders,
  onToggleDailyReminders,
  onExport,
  onImport,
  onErase,
  cloudMode,
  accountEmail,
  onSignOut,
}) {
  const hasCustomizedSettings = Object.keys(DEFAULT_SETTINGS).some(key =>
    key !== 'id' && JSON.stringify(data.settings[key]) !== JSON.stringify(DEFAULT_SETTINGS[key]),
  )

  return (
    <div className="page-stack settings-layout">
      <section className="card settings-card">
        <div className="section-heading">
          <div><p className="eyebrow">PERSONALIZE</p><h2>Cycle settings</h2></div>
        </div>
        <form onSubmit={onSaveSettings}>
          <div className="settings-fields">
            <label>
              <span>Typical cycle length</span>
              <span className="input-with-unit"><input type="number" min="15" max="60" value={settingsDraft.cycleLength} onChange={event => onUpdateSettings(current => ({ ...current, cycleLength: event.target.value }))} /><span>days</span></span>
              <small>Count from the first day of one period to the day before the next.</small>
            </label>
            <label>
              <span>Typical period length</span>
              <span className="input-with-unit"><input type="number" min="1" max="15" value={settingsDraft.periodLength} onChange={event => onUpdateSettings(current => ({ ...current, periodLength: event.target.value }))} /><span>days</span></span>
              <small>Used only to show an estimated period range on the calendar.</small>
            </label>
            <label className="wide-field">
              <span>Custom symptoms <small>optional</small></span>
              <textarea
                rows="3"
                maxLength="1000"
                value={settingsDraft.customSymptoms.join('\n')}
                placeholder={'One symptom per line, for example:\nHot flashes'}
                onChange={event => onUpdateSettings(current => ({
                  ...current,
                  customSymptoms: event.target.value.split(/\r?\n/),
                }))}
              />
              <small>Add up to 20 personal symptom labels. Each label can be up to 40 characters.</small>
            </label>
          </div>
          <button className="button button-primary" type="submit" disabled={busy}>Save cycle settings</button>
        </form>
      </section>

      <section className="card settings-card">
        <div className="section-heading">
          <div><p className="eyebrow">OPTIONAL MODE</p><h2>Pregnancy tracking</h2></div>
        </div>
        <p>Use a due date provided by your clinician to show an estimated gestational age. This does not confirm pregnancy or replace prenatal care.</p>
        <label className="toggle-row">
          <span><strong>Turn on pregnancy tracking</strong><small>Cycle and fertility forecasts will be paused.</small></span>
          <input
            type="checkbox"
            checked={Boolean(settingsDraft.pregnancyMode)}
            onChange={event => onUpdateSettings(current => ({ ...current, pregnancyMode: event.target.checked }))}
          />
        </label>
        <label className="pregnancy-date-field" htmlFor="pregnancy-due-date">
          <span>Clinician-provided due date</span>
          <input
            id="pregnancy-due-date"
            type="date"
            value={settingsDraft.pregnancyDueDate || ''}
            onChange={event => onUpdateSettings(current => ({ ...current, pregnancyDueDate: event.target.value || null }))}
          />
        </label>
        <button className="button button-secondary" type="button" disabled={busy} onClick={onSaveSettings}>Save pregnancy settings</button>
      </section>

      <section className="card settings-card">
        <div className="section-heading">
          <div><p className="eyebrow">GENTLE REMINDERS</p><h2>Browser notifications</h2></div>
        </div>
        <p>When enabled, this browser can remind you near your estimated period date while the tracker is open. It cannot send reminders when the app is closed.</p>
        <label className="toggle-row">
          <span><strong>Period estimate reminder</strong><small>Notifications appear on this device only.</small></span>
          <input
            type="checkbox"
            checked={Boolean(settingsDraft.reminderEnabled)}
            onChange={event => onToggleReminders(event.target.checked)}
            disabled={busy}
          />
        </label>
        <label className="toggle-row">
          <span><strong>Daily check-in reminder</strong><small>One optional reminder each day on this device.</small></span>
          <input
            type="checkbox"
            checked={Boolean(settingsDraft.dailyReminderEnabled)}
            onChange={event => onToggleDailyReminders(event.target.checked)}
            disabled={busy}
          />
        </label>
        <div className="settings-fields reminder-fields">
          <label>
            <span>Remind me this many days before</span>
            <span className="input-with-unit"><input type="number" min="0" max="7" value={settingsDraft.reminderDaysBefore} onChange={event => onUpdateSettings(current => ({ ...current, reminderDaysBefore: event.target.value }))} /><span>days</span></span>
          </label>
          <label>
            <span>Reminder time</span>
            <input type="time" value={settingsDraft.reminderTime} onChange={event => onUpdateSettings(current => ({ ...current, reminderTime: event.target.value }))} />
          </label>
          <label>
            <span>Daily check-in time</span>
            <input type="time" value={settingsDraft.dailyReminderTime} onChange={event => onUpdateSettings(current => ({ ...current, dailyReminderTime: event.target.value }))} />
          </label>
        </div>
        <button className="button button-secondary" type="button" disabled={busy} onClick={onSaveSettings}>Save reminder settings</button>
      </section>

      <section className="card settings-card">
        <div className="section-heading">
          <div><p className="eyebrow">YOUR DATA</p><h2>{cloudMode ? 'Private account data' : 'Private, local, and in your control'}</h2></div>
        </div>
        {cloudMode && (
          <div className="account-row">
            <p>Signed in as <strong>{accountEmail}</strong>. Cloud records are separated by account and protected by Supabase row-level security.</p>
            <button className="button button-secondary" type="button" disabled={busy} onClick={onSignOut}>Sign out</button>
          </div>
        )}
        <div className="privacy-details">
          <p><strong>Where it lives:</strong> {cloudMode ? 'Your tracker records are stored in your Supabase account and sync when you sign in on another device.' : 'This tracker stores records in IndexedDB in this browser on this device. Data is not sent to a server and does not sync to another device.'}</p>
          <p><strong>What is saved:</strong> Period start and end dates, daily flow, symptoms, mood, pain, sleep, activity, medication names, fertility observations, notes, cycle settings, and reminder preferences.</p>
          <p><strong>Keep a copy:</strong> JSON and CSV exports may contain sensitive health information. Store them privately and delete copies you no longer need.</p>
          <p><strong>Restore:</strong> Importing a JSON backup replaces all current tracker data {cloudMode ? 'in your cloud account' : 'on this device'} after confirmation. Older unversioned Cycle Care exports are also supported.</p>
          <p><strong>Shared devices:</strong> Anyone who can use this browser profile may be able to view your entries.</p>
        </div>
        <div className="data-actions">
          <button className="button button-secondary" onClick={onExport}>Download my data (JSON)</button>
          <label className="button button-secondary file-input-label">
            Restore from JSON
            <input type="file" accept=".json,application/json" disabled={busy} onChange={onImport} />
          </label>
          <button className="button button-danger" disabled={busy || (!data.periods.length && !data.logs.length && !hasCustomizedSettings)} onClick={onErase}>Delete all {cloudMode ? 'account' : 'local'} data</button>
        </div>
      </section>
    </div>
  )
}

export default App
