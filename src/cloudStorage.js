import { DEFAULT_SETTINGS, normalizeDailyLog, validateBackup } from './storage.js'
import { supabase } from './supabaseClient.js'

function requireSupabase() {
  if (!supabase) throw new Error('Supabase is not configured.')
  return supabase
}

function throwIfError(error) {
  if (error) throw new Error(error.message || 'The cloud database request failed.')
}

export async function loadCloudTrackerData(userId) {
  const client = requireSupabase()
  const [settingsResponse, periodsResponse, logsResponse] = await Promise.all([
    client.from('cycle_settings').select('payload').eq('user_id', userId).maybeSingle(),
    client.from('periods').select('start_date, end_date').eq('user_id', userId).order('start_date'),
    client.from('daily_logs').select('log_date, payload').eq('user_id', userId).order('log_date'),
  ])
  throwIfError(settingsResponse.error)
  throwIfError(periodsResponse.error)
  throwIfError(logsResponse.error)

  const savedSettings = settingsResponse.data?.payload || {}
  return {
    settings: {
      ...DEFAULT_SETTINGS,
      ...savedSettings,
      id: 'profile',
      customSymptoms: Array.isArray(savedSettings.customSymptoms)
        ? savedSettings.customSymptoms.filter(symptom => typeof symptom === 'string')
        : [],
    },
    periods: periodsResponse.data.map(period => ({
      startDate: period.start_date,
      endDate: period.end_date,
    })),
    logs: logsResponse.data.map(log => ({ ...log.payload, date: log.log_date })),
  }
}

export async function saveCloudSettings(userId, settings) {
  const { error } = await requireSupabase()
    .from('cycle_settings')
    .upsert({ user_id: userId, payload: { ...settings, id: 'profile' } }, { onConflict: 'user_id' })
  throwIfError(error)
}

export async function saveCloudDailyLog(userId, log) {
  const record = normalizeDailyLog(log)
  const { error } = await requireSupabase()
    .from('daily_logs')
    .upsert({ user_id: userId, log_date: record.date, payload: record }, { onConflict: 'user_id,log_date' })
  throwIfError(error)
}

export async function deleteCloudDailyLog(userId, date) {
  const { error } = await requireSupabase()
    .from('daily_logs')
    .delete()
    .eq('user_id', userId)
    .eq('log_date', date)
  throwIfError(error)
}

export async function startCloudPeriod(startDate) {
  const { error } = await requireSupabase().rpc('start_period', { p_start_date: startDate })
  throwIfError(error)
}

export async function endCloudPeriod(endDate) {
  const { error } = await requireSupabase().rpc('end_period', { p_end_date: endDate })
  throwIfError(error)
}

export async function deleteCloudPeriod(userId, startDate) {
  const { error } = await requireSupabase()
    .from('periods')
    .delete()
    .eq('user_id', userId)
    .eq('start_date', startDate)
  throwIfError(error)
}

export async function restoreCloudTrackerData(backup) {
  const restored = validateBackup(backup)
  const { error } = await requireSupabase().rpc('restore_cycle_care_data', {
    p_settings: restored.settings,
    p_periods: restored.periods,
    p_logs: restored.logs,
  })
  throwIfError(error)
}

export async function clearCloudTrackerData() {
  const { error } = await requireSupabase().rpc('clear_cycle_care_data')
  throwIfError(error)
}
