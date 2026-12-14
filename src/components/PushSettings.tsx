import { useEffect, useState } from 'react'
import { enablePush, pushState, type PushState } from '../lib/assistantQuestions'
import { DEFAULT_PUSH_PREFS, loadPushPrefs, savePushPrefs, type PushPrefs } from '../lib/pushPrefs'
import { useApp } from '../store'
import { Field, Toggle } from './Fields'

const TYPES: Array<[keyof PushPrefs, string]> = [
  ['overdue', '🔴 Contas atrasadas'],
  ['due_today', '📅 Contas que vencem hoje'],
  ['due_tomorrow', '⏰ Contas que vencem amanhã'],
  ['card_invoice', '💳 Fatura de cartão fechando ou vencendo'],
  ['income_today', '💰 Receita prevista para hoje'],
  ['variable_amount', '📝 Conta variável sem valor informado'],
  ['goal_contribution', '🎯 Dia do aporte na meta'],
]

/** Seção "Notificações no aparelho" em Ajustes (push com o app fechado). */
export function PushSettings() {
  const { toast } = useApp()
  const [prefs, setPrefs] = useState<PushPrefs>(DEFAULT_PUSH_PREFS)
  const [loaded, setLoaded] = useState(false)
  const [state, setState] = useState<PushState | null>(null)

  useEffect(() => {
    loadPushPrefs().then((p) => { setPrefs(p); setLoaded(true) }).catch(() => setLoaded(true))
    pushState().then(setState).catch(() => setState('unsupported'))
  }, [])

  async function update(patch: Partial<PushPrefs>) {
    const next = { ...prefs, ...patch }
    setPrefs(next)
    try {
      await savePushPrefs(next)
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Não consegui salvar.', 'error')
    }
  }

  async function activate() {
    try {
      const s = await enablePush()
      setState(s)
      toast(s === 'subscribed' ? 'Notificações ativadas neste aparelho' : 'Permissão não concedida.', s === 'subscribed' ? 'ok' : 'error')
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Não consegui ativar.', 'error')
    }
  }

  return (
    <section className="card">
      <div className="card-title"><h3>Notificações no aparelho</h3></div>
      <p className="muted small">
        Um resumo de manhã, no máximo um por dia, mesmo com o app fechado — além do aviso
        quando o Muse responder. Sem nada vencendo, nenhum aviso chega.
      </p>
      {state !== 'subscribed' && (
        <>
          <button className="btn primary block" onClick={activate} disabled={state === 'unsupported'}>
            🔔 Ativar notificações neste aparelho
          </button>
          {state === 'unsupported' && (
            <p className="note small">Neste aparelho o push funciona pelo app instalado na tela de início (iPhone iOS 16.4+).</p>
          )}
          {state === 'denied' && (
            <p className="alert small">Notificações bloqueadas. Libere nos ajustes do aparelho para o Fynvault.</p>
          )}
        </>
      )}
      {state === 'subscribed' && <p className="note small">✅ Este aparelho está recebendo as notificações.</p>}
      <Toggle checked={prefs.daily_summary}
        onChange={(v) => update({ daily_summary: v })} label="Resumo diário da manhã" />
      {prefs.daily_summary && (
        <>
          <Field label="Horário do resumo" hint="Se mudar, avise o Muse para ajustar o envio.">
            <input type="time" value={prefs.summary_time}
              onChange={(e) => /^\d{2}:\d{2}$/.test(e.target.value) && update({ summary_time: e.target.value })} />
          </Field>
          {TYPES.map(([key, label]) => (
            <Toggle key={key} checked={Boolean(prefs[key])}
              onChange={(v) => update({ [key]: v } as Partial<PushPrefs>)} label={label} />
          ))}
        </>
      )}
    </section>
  )
}
