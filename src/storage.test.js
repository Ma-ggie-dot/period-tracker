import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_SETTINGS, normalizeDailyLog, validateBackup } from './storage.js'

function createBackup() {
  return {
    format: 'cycle-care-backup',
    version: 1,
    exportedAt: '2026-12-01T00:00:00.000Z',
    settings: { ...DEFAULT_SETTINGS },
    periods: [{ startDate: '2026-10-01', endDate: '2026-10-05' }],
    dailyLogs: [{
      date: '2026-10-02',
      flow: 'light',
      mood: 'Calm',
      symptoms: ['Cramps'],
      painLevel: 4,
      activity: 'rest',
      sleepHours: 8,
      medications: ['Example'],
      cervicalMucus: 'dry',
      basalTemperature: 36.5,
      note: 'Example note',
    }],
  }
}

test('backup validation accepts versioned tracker records and normalizes defaults', () => {
  const restored = validateBackup(createBackup())
  assert.equal(restored.periods.length, 1)
  assert.equal(restored.logs[0].painLevel, 4)
  assert.equal(restored.logs[0].basalTemperature, 36.5)
  assert.equal(restored.settings.id, 'profile')
})

test('backup validation rejects unsupported versions, invalid dates, and duplicate records', () => {
  const unsupported = createBackup()
  unsupported.version = 2
  assert.throws(() => validateBackup(unsupported), /version is not supported/)

  const invalidDate = createBackup()
  invalidDate.dailyLogs[0].date = '2026-02-30'
  assert.throws(() => validateBackup(invalidDate), /invalid daily log date/)

  const duplicateDates = createBackup()
  duplicateDates.dailyLogs.push({ ...duplicateDates.dailyLogs[0] })
  assert.throws(() => validateBackup(duplicateDates), /duplicate dates/)
})

test('legacy backups can omit the format, version, and period end date', () => {
  const legacy = createBackup()
  delete legacy.format
  delete legacy.version
  delete legacy.exportedAt
  legacy.periods = [{ startDate: '2026-10-01' }]

  const restored = validateBackup(legacy)
  assert.equal(restored.periods[0].endDate, null)
})

test('daily log normalization converts optional numeric fields and rejects invalid values', () => {
  const record = normalizeDailyLog({
    date: '2026-10-02',
    sleepHours: '7.5',
    basalTemperature: '36.7',
    medications: ['Example', 3],
  })

  assert.equal(record.flow, 'none')
  assert.equal(record.painLevel, null)
  assert.equal(record.sleepHours, 7.5)
  assert.equal(record.basalTemperature, 36.7)
  assert.deepEqual(record.medications, ['Example'])
  assert.throws(() => normalizeDailyLog({ painLevel: '10.5' }), /whole number from 0 to 10/)
})
