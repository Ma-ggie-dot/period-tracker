export function toDateKey(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function fromDateKey(dateKey) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey)
  if (!match) throw new RangeError(`Invalid date: ${dateKey}`)

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(year, month - 1, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    throw new RangeError(`Invalid date: ${dateKey}`)
  }
  return date
}

export function addDays(dateKey, amount) {
  const date = fromDateKey(dateKey)
  date.setDate(date.getDate() + amount)
  return toDateKey(date)
}

export function daysBetween(startDate, endDate) {
  const start = fromDateKey(startDate)
  const end = fromDateKey(endDate)
  const startUtc = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())
  const endUtc = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate())
  return Math.round((endUtc - startUtc) / 86_400_000)
}

export function getPregnancyProgress(dueDate, today = toDateKey(new Date())) {
  const daysUntilDue = daysBetween(today, dueDate)
  const gestationalDays = 280 - daysUntilDue
  const estimatedDays = Math.max(0, gestationalDays)
  return {
    daysUntilDue,
    gestationalDays,
    weeks: Math.floor(estimatedDays / 7),
    days: estimatedDays % 7,
    notStarted: gestationalDays < 0,
  }
}

export function formatDate(dateKey, options = { month: 'long', day: 'numeric', year: 'numeric' }) {
  return fromDateKey(dateKey).toLocaleDateString(undefined, options)
}

export function getCalendarDays(year, monthIndex) {
  const firstDay = new Date(year, monthIndex, 1)
  const mondayOffset = (firstDay.getDay() + 6) % 7
  const start = new Date(year, monthIndex, 1 - mondayOffset)

  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start)
    date.setDate(start.getDate() + index)
    return {
      date: toDateKey(date),
      inMonth: date.getMonth() === monthIndex,
    }
  })
}

export function getCycleInsights(periods, settings, today = toDateKey(new Date())) {
  const starts = [...new Set(periods.map(period => period.startDate))]
    .filter(date => date <= today)
    .sort()
  const intervals = starts.slice(1).map((date, index) => daysBetween(starts[index], date))
  const recentIntervals = intervals.slice(-6)
  const averageCycleLength = recentIntervals.length
    ? Math.round(recentIntervals.reduce((sum, length) => sum + length, 0) / recentIntervals.length)
    : null
  const cycleLength = averageCycleLength || settings.cycleLength
  const lastPeriodStart = starts.at(-1) || null

  if (!lastPeriodStart) {
    return {
      averageCycleLength,
      cycleLength,
      cycleDay: null,
      lastPeriodStart: null,
      nextPeriodStart: null,
      ovulationDate: null,
      fertileWindowStart: null,
      fertileWindowEnd: null,
    }
  }

  const daysSinceStart = daysBetween(lastPeriodStart, today)
  const cyclesElapsed = Math.floor(daysSinceStart / cycleLength)
  const cycleDay = daysSinceStart % cycleLength + 1
  const nextPeriodStart = addDays(lastPeriodStart, (cyclesElapsed + 1) * cycleLength)
  const ovulationDate = addDays(nextPeriodStart, -14)

  return {
    averageCycleLength,
    cycleLength,
    cycleDay,
    lastPeriodStart,
    nextPeriodStart,
    ovulationDate,
    fertileWindowStart: addDays(ovulationDate, -5),
    fertileWindowEnd: ovulationDate,
  }
}
