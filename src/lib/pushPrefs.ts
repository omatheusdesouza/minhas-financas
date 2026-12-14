import { supabaseClient } from './assistantQuestions'

/**
 * Preferências das notificações push gerais (migration 0017).
 * Um resumo diário de manhã, no máximo 1 push por dia (fora as respostas
 * do Muse), com seções que a pessoa liga/desliga aqui. Quem monta e envia
 * é a integração do Muse, lendo estas preferências.
 */
export interface PushPrefs {
  daily_summary: boolean
  overdue: boolean
  due_today: boolean
  due_tomorrow: boolean
  card_invoice: boolean
  income_today: boolean
  variable_amount: boolean
  goal_contribution: boolean
  summary_time: string
}

export const DEFAULT_PUSH_PREFS: PushPrefs = {
  daily_summary: true,
  overdue: true,
  due_today: true,
  due_tomorrow: true,
  card_invoice: true,
  income_today: true,
  variable_amount: true,
  goal_contribution: true,
  summary_time: '08:00',
}

export async function loadPushPrefs(): Promise<PushPrefs> {
  const { data, error } = await supabaseClient()
    .from('notification_preferences')
    .select('daily_summary, overdue, due_today, due_tomorrow, card_invoice, income_today, variable_amount, goal_contribution, summary_time')
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) return { ...DEFAULT_PUSH_PREFS }
  return { ...DEFAULT_PUSH_PREFS, ...(data as Partial<PushPrefs>), summary_time: String(data.summary_time).slice(0, 5) }
}

export async function savePushPrefs(prefs: PushPrefs): Promise<void> {
  const { data: auth } = await supabaseClient().auth.getUser()
  if (!auth.user) throw new Error('Sessão expirada. Entre de novo.')
  const { error } = await supabaseClient()
    .from('notification_preferences')
    .upsert({ user_id: auth.user.id, ...prefs, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
  if (error) throw new Error(error.message)
}
