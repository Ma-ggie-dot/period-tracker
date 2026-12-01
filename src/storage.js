import { addDays } from './dateUtils.js'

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

export function saveDailyLog(log) {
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
    return Promise.reject(new Error('Pain level must be a whole number from 0 to 10.'))
  }
  if (sleepHours !== null && (!Number.isFinite(sleepHours) || sleepHours < 0 || sleepHours > 24)) {
    return Promise.reject(new Error('Sleep must be between 0 and 24 hours.'))
  }
  if (basalTemperature !== null && (!Number.isFinite(basalTemperature) || basalTemperature < 30 || basalTemperature > 45)) {
    return Promise.reject(new Error('Temperature must be between 30 and 45 degrees Celsius.'))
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
