import { addDays, daysBetween, fromDateKey } from './dateUtils.js'

const DATABASE_NAME = 'period-tracker'
const DATABASE_VERSION = 1
const SETTINGS_STORE = 'settings'
const PERIODS_STORE = 'periods'
const LOGS_STORE = 'dailyLogs'

export const DEFAULT_SETTINGS = {
  id: 'profile',
  cycleLength: 28,
  periodLength: 5,
  customSymptoms: [],
  reminderEnabled: false,
  reminderDaysBefore: 1,
  reminderTime: '09:00',
  lastReminderDate: null,
  dailyReminderEnabled: false,
  dailyReminderTime: '20:00',
  lastDailyReminderDate: null,
  pregnancyMode: false,
  pregnancyDueDate: null,
}

const FLOW_VALUES = new Set(['none', 'spotting', 'light', 'medium', 'heavy'])
const ACTIVITY_VALUES = new Set(['', 'rest', 'light_movement', 'exercise', 'other'])
const MUCUS_VALUES = new Set(['', 'dry', 'sticky', 'creamy', 'watery', 'egg_white'])
const MAX_BACKUP_PERIODS = 1000
const MAX_BACKUP_LOGS = 10000

function isValidDateKey(value) {
  if (typeof value !== 'string') return false
  try {
    fromDateKey(value)
    return true
  } catch (error) {
    if (error instanceof RangeError) return false
    throw error
  }
}

function validateBackupSettings(settings) {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
    throw new Error('The backup settings are missing or invalid.')
  }
  const result = { ...DEFAULT_SETTINGS, ...settings, id: 'profile' }
  if (!Number.isInteger(result.cycleLength) || result.cycleLength < 15 || result.cycleLength > 60) {
    throw new Error('The backup contains an invalid cycle length.')
  }
  if (!Number.isInteger(result.periodLength) || result.periodLength < 1 || result.periodLength > 15) {
    throw new Error('The backup contains an invalid period length.')
  }
  if (!Number.isInteger(result.reminderDaysBefore) || result.reminderDaysBefore < 0 || result.reminderDaysBefore > 7) {
    throw new Error('The backup contains an invalid reminder lead time.')
  }
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(result.reminderTime)
    || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(result.dailyReminderTime)) {
    throw new Error('The backup contains an invalid reminder time.')
  }
  if (typeof result.reminderEnabled !== 'boolean'
    || typeof result.dailyReminderEnabled !== 'boolean'
    || typeof result.pregnancyMode !== 'boolean') {
    throw new Error('The backup contains invalid reminder or pregnancy settings.')
  }
  if (!Array.isArray(result.customSymptoms)
    || result.customSymptoms.length > 20
    || result.customSymptoms.some(symptom => typeof symptom !== 'string' || symptom.length > 40)) {
    throw new Error('The backup contains invalid custom symptoms.')
  }
  if (result.pregnancyDueDate !== null && !isValidDateKey(result.pregnancyDueDate)) {
    throw new Error('The backup contains an invalid pregnancy due date.')
  }
  if (result.pregnancyMode && !result.pregnancyDueDate) {
    throw new Error('The backup enables pregnancy tracking without a due date.')
  }
  return result
}

function validateBackupPeriod(period) {
  if (!period || typeof period !== 'object'
    || !isValidDateKey(period.startDate)
    || (period.endDate != null && !isValidDateKey(period.endDate))) {
    throw new Error('The backup contains an invalid period record.')
  }
  const endDate = period.endDate ?? null
  if (endDate && daysBetween(period.startDate, endDate) < 0) {
    throw new Error('The backup contains a period end date before its start date.')
  }
  return { startDate: period.startDate, endDate }
}

function validateBackupLog(log) {
  if (!log || typeof log !== 'object' || !isValidDateKey(log.date)) {
    throw new Error('The backup contains an invalid daily log date.')
  }
  const flow = log.flow || 'none'
  const mood = log.mood || ''
  const symptoms = log.symptoms || []
  const painLevel = log.painLevel ?? null
  const activity = log.activity || ''
  const sleepHours = log.sleepHours ?? null
  const medications = log.medications || []
  const cervicalMucus = log.cervicalMucus || ''
  const basalTemperature = log.basalTemperature ?? null
  const note = log.note || ''

  if (!FLOW_VALUES.has(flow)
    || typeof mood !== 'string' || mood.length > 40
    || !Array.isArray(symptoms) || symptoms.length > 40
    || symptoms.some(symptom => typeof symptom !== 'string' || symptom.length > 40)) {
    throw new Error('The backup contains invalid flow, mood, or symptom data.')
  }
  if (painLevel !== null && (!Number.isInteger(painLevel) || painLevel < 0 || painLevel > 10)) {
    throw new Error('The backup contains an invalid pain level.')
  }
  if (!ACTIVITY_VALUES.has(activity)
    || (sleepHours !== null && (!Number.isFinite(sleepHours) || sleepHours < 0 || sleepHours > 24))
    || !Array.isArray(medications) || medications.length > 100
    || medications.some(medication => typeof medication !== 'string' || medication.length > 80)) {
    throw new Error('The backup contains invalid activity, sleep, or medication data.')
  }
  if (!MUCUS_VALUES.has(cervicalMucus)
    || (basalTemperature !== null && (!Number.isFinite(basalTemperature) || basalTemperature < 30 || basalTemperature > 45))
    || typeof note !== 'string' || note.length > 1000) {
    throw new Error('The backup contains invalid fertility observations or notes.')
  }
  return {
    date: log.date,
    flow,
    mood,
    symptoms,
    painLevel,
    activity,
    sleepHours,
    medications,
    cervicalMucus,
    basalTemperature,
    note,
  }
}

export function validateBackup(backup) {
  if (!backup || typeof backup !== 'object' || Array.isArray(backup)) {
    throw new Error('This file is not a valid Cycle Care backup.')
  }
  const version = backup.version === undefined ? 0 : backup.version
  if (![0, 1].includes(version)
    || (backup.version !== undefined && backup.format !== 'cycle-care-backup')
    || (backup.version === 1 && backup.format !== 'cycle-care-backup')) {
    throw new Error('This backup version is not supported.')
  }
  if (!Array.isArray(backup.periods) || backup.periods.length > MAX_BACKUP_PERIODS
    || !Array.isArray(backup.dailyLogs) || backup.dailyLogs.length > MAX_BACKUP_LOGS) {
    throw new Error('The backup contains too many or invalid records.')
  }

  const settings = validateBackupSettings(backup.settings)
  const periods = backup.periods.map(validateBackupPeriod)
  const logs = backup.dailyLogs.map(validateBackupLog)
  if (new Set(periods.map(period => period.startDate)).size !== periods.length
    || new Set(logs.map(log => log.date)).size !== logs.length) {
    throw new Error('The backup contains duplicate dates.')
  }
  return { settings, periods, logs }
}

function openDatabase() {
  if (!globalThis.indexedDB) {
    return Promise.reject(new Error('This browser does not support local database storage.'))
  }

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
    request.onupgradeneeded = () => {
      const database = request.result
      if (!database.objectStoreNames.contains(SETTINGS_STORE)) {
        database.createObjectStore(SETTINGS_STORE, { keyPath: 'id' })
      }
      if (!database.objectStoreNames.contains(PERIODS_STORE)) {
        database.createObjectStore(PERIODS_STORE, { keyPath: 'startDate' })
      }
      if (!database.objectStoreNames.contains(LOGS_STORE)) {
        database.createObjectStore(LOGS_STORE, { keyPath: 'date' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error || new Error('Could not open the local database.'))
    request.onblocked = () => reject(new Error('The local database is blocked by another open tracker tab.'))
  })
}

function transact(stores, mode, callback) {
  return openDatabase().then(database => new Promise((resolve, reject) => {
    let result
    let transactionError = null
    const transaction = database.transaction(stores, mode)

    transaction.oncomplete = () => {
      database.close()
      resolve(result)
    }
    transaction.onerror = () => {
      database.close()
      reject(transaction.error || new Error('The local database request failed.'))
    }
    transaction.onabort = () => {
      database.close()
      reject(transactionError || transaction.error || new Error('The local database request was cancelled.'))
    }

    try {
      callback(transaction, value => { result = value }, error => {
        transactionError = error
        transaction.abort()
      })
    } catch (error) {
      transactionError = error
      transaction.abort()
    }
  }))
}

export function loadTrackerData() {
  return transact([SETTINGS_STORE, PERIODS_STORE, LOGS_STORE], 'readonly', (transaction, setResult) => {
    const result = {
      settings: { ...DEFAULT_SETTINGS },
      periods: [],
      logs: [],
    }
    let pending = 3
    const complete = () => {
      pending -= 1
      if (pending === 0) setResult(result)
    }

    transaction.objectStore(SETTINGS_STORE).get('profile').onsuccess = event => {
      const savedSettings = event.target.result || {}
      result.settings = {
        ...DEFAULT_SETTINGS,
        ...savedSettings,
        customSymptoms: Array.isArray(savedSettings.customSymptoms)
          ? savedSettings.customSymptoms.filter(symptom => typeof symptom === 'string')
          : [],
      }
      complete()
    }
    transaction.objectStore(PERIODS_STORE).getAll().onsuccess = event => {
      result.periods = event.target.result.sort((a, b) => a.startDate.localeCompare(b.startDate))
      complete()
    }
    transaction.objectStore(LOGS_STORE).getAll().onsuccess = event => {
      result.logs = event.target.result.sort((a, b) => a.date.localeCompare(b.date))
      complete()
    }
  })
}

export function saveSettings(settings) {
  return transact(SETTINGS_STORE, 'readwrite', transaction => {
    transaction.objectStore(SETTINGS_STORE).put({ ...settings, id: 'profile' })
  })
}

export function normalizeDailyLog(log) {
  const painLevel = log.painLevel === '' || log.painLevel === null || log.painLevel === undefined
    ? null
    : Number(log.painLevel)
  const sleepHours = log.sleepHours === '' || log.sleepHours === null || log.sleepHours === undefined
    ? null
    : Number(log.sleepHours)
  const basalTemperature = log.basalTemperature === '' || log.basalTemperature === null || log.basalTemperature === undefined
    ? null
    : Number(log.basalTemperature)
  if (painLevel !== null && (!Number.isInteger(painLevel) || painLevel < 0 || painLevel > 10)) {
    throw new Error('Pain level must be a whole number from 0 to 10.')
  }
  if (sleepHours !== null && (!Number.isFinite(sleepHours) || sleepHours < 0 || sleepHours > 24)) {
    throw new Error('Sleep must be between 0 and 24 hours.')
  }
  if (basalTemperature !== null && (!Number.isFinite(basalTemperature) || basalTemperature < 30 || basalTemperature > 45)) {
    throw new Error('Temperature must be between 30 and 45 degrees Celsius.')
  }

  const record = {
    date: log.date,
    flow: log.flow || 'none',
    mood: log.mood || '',
    symptoms: Array.isArray(log.symptoms) ? log.symptoms : [],
    painLevel,
    activity: log.activity || '',
    sleepHours,
    medications: Array.isArray(log.medications) ? log.medications.filter(item => typeof item === 'string') : [],
    cervicalMucus: log.cervicalMucus || '',
    basalTemperature,
    note: log.note || '',
  }
  return record
}

export function saveDailyLog(log) {
  let record
  try {
    record = normalizeDailyLog(log)
  } catch (error) {
    return Promise.reject(error)
  }
  return transact(LOGS_STORE, 'readwrite', transaction => {
    transaction.objectStore(LOGS_STORE).put(record)
  })
}

export function deleteDailyLog(date) {
  return transact(LOGS_STORE, 'readwrite', transaction => {
    transaction.objectStore(LOGS_STORE).delete(date)
  })
}

export function markPeriodStart(startDate) {
  return transact(PERIODS_STORE, 'readwrite', (transaction, _setResult, abort) => {
    const store = transaction.objectStore(PERIODS_STORE)
    const request = store.getAll()
    request.onsuccess = () => {
      const previous = request.result
        .filter(period => !period.endDate && period.startDate < startDate)
        .sort((a, b) => b.startDate.localeCompare(a.startDate))[0]
      if (previous) {
        store.put({ ...previous, endDate: addDays(startDate, -1) })
      }
      store.put({ startDate, endDate: null })
    }
    request.onerror = () => abort(request.error || new Error('Could not read period history.'))
  })
}

export function endPeriod(endDate) {
  return transact(PERIODS_STORE, 'readwrite', (transaction, _setResult, abort) => {
    const store = transaction.objectStore(PERIODS_STORE)
    const request = store.getAll()
    request.onsuccess = () => {
      const current = request.result
        .filter(period => !period.endDate && period.startDate <= endDate)
        .sort((a, b) => b.startDate.localeCompare(a.startDate))[0]
      if (!current) {
        abort(new Error('There is no open period to end.'))
        return
      }
      store.put({ ...current, endDate })
    }
    request.onerror = () => abort(request.error || new Error('Could not read period history.'))
  })
}

export function deletePeriod(startDate) {
  return transact(PERIODS_STORE, 'readwrite', transaction => {
    transaction.objectStore(PERIODS_STORE).delete(startDate)
  })
}

export function restoreTrackerData(backup) {
  const restored = validateBackup(backup)
  return transact([SETTINGS_STORE, PERIODS_STORE, LOGS_STORE], 'readwrite', transaction => {
    const settingsStore = transaction.objectStore(SETTINGS_STORE)
    const periodsStore = transaction.objectStore(PERIODS_STORE)
    const logsStore = transaction.objectStore(LOGS_STORE)
    settingsStore.clear()
    periodsStore.clear()
    logsStore.clear()
    settingsStore.put(restored.settings)
    restored.periods.forEach(period => periodsStore.put(period))
    restored.logs.forEach(log => logsStore.put(log))
  })
}

export function clearTrackerData() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) {
      reject(new Error('This browser does not support local database storage.'))
      return
    }

    const request = indexedDB.deleteDatabase(DATABASE_NAME)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error || new Error('Could not clear the local database.'))
    request.onblocked = () => reject(new Error('Close other tracker tabs before clearing this device’s data.'))
  })
}
