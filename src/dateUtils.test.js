import assert from 'node:assert/strict'
import test from 'node:test'
import {
  addDays,
  daysBetween,
  fromDateKey,
  getCalendarDays,
  getCycleInsights,
  getPregnancyProgress,
  toDateKey,
} from './dateUtils.js'

test('calendar date arithmetic handles leap days and month boundaries', () => {
  assert.equal(addDays('2024-02-28', 1), '2024-02-29')
  assert.equal(addDays('2024-02-29', 1), '2024-03-01')
  assert.equal(daysBetween('2024-02-28', '2024-03-01'), 2)
})

test('date keys use local calendar dates and reject invalid dates', () => {
  assert.equal(toDateKey(new Date(2026, 11, 1)), '2026-12-01')
  assert.equal(toDateKey(fromDateKey('2026-12-01')), '2026-12-01')
  assert.throws(() => fromDateKey('2026-02-30'), RangeError)
})

test('calendar grid starts on Monday and includes the selected month', () => {
  const days = getCalendarDays(2026, 8)
  assert.equal(days.length, 42)
  assert.equal(new Date(`${days[0].date}T00:00:00`).getDay(), 1)
  assert.equal(days.find(day => day.date === '2026-09-01').inMonth, true)
  assert.equal(days[0].inMonth, false)
})

test('cycle estimates use recorded history and provide no prediction without a start date', () => {
  const settings = { cycleLength: 30 }
  const empty = getCycleInsights([], settings, '2026-12-01')
  assert.equal(empty.nextPeriodStart, null)

  const insights = getCycleInsights([
    { startDate: '2026-10-01' },
    { startDate: '2026-10-29' },
  ], settings, '2026-11-10')
  assert.equal(insights.averageCycleLength, 28)
  assert.equal(insights.cycleDay, 13)
  assert.equal(insights.nextPeriodStart, '2026-11-26')
  assert.equal(insights.ovulationDate, '2026-11-12')
})

test('pregnancy progress estimates gestational age from a due date', () => {
  const progress = getPregnancyProgress('2026-12-29', '2026-12-01')
  assert.equal(progress.daysUntilDue, 28)
  assert.equal(progress.weeks, 36)
  assert.equal(progress.days, 0)
  assert.equal(progress.notStarted, false)

  const future = getPregnancyProgress('2027-10-08', '2026-12-01')
  assert.equal(future.notStarted, true)
  assert.equal(future.weeks, 0)
  assert.throws(() => getPregnancyProgress('2026-02-30', '2026-12-01'), RangeError)
})
