import { useCallback, useEffect, useRef, useState } from 'react'
import { Icon } from './Icon'
import { Sheet } from './Sheet'
import {
  askQuestion,
  compressPhoto,
  enablePush,
  pushState,
  deleteQuestion,
  listQuestions,
  type AssistantQuestion,
  type QuestionPhoto,
} from '../lib/assistantQuestions'

/**
 * Botão flutuante "Perguntar ao Muse" + painel de perguntas e respostas.
 *
 * Assíncrono e sem custo: a pergunta vai para a tabela assistant_questions
 * (migration 0014) e o Muse responde pela integração; a resposta aparece
 * aqui ao reabrir o painel (ou no polling leve enquanto ele está aberto).
 * Um selo no botão avisa quando há resposta nova ainda não vista.
 *
 * Uso: renderizar <AskClaude /> uma vez dentro do Shell (src/App.tsx),
 * depois da tabbar. Estilos em ask-claude.css (colar no fim de styles.css).
 */


/** Logozinha do Muse: estrela/spark dourada, sem texto no botão. */
function MuseLogo() {
  return (
    <svg className="ask-claude-logo" viewBox="0 0 48 48" width="30" height="30" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="muse-gold" x1="8" y1="4" x2="40" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#F2D99A" />
          <stop offset=".55" stopColor="#D8B36A" />
          <stop offset="1" stopColor="#B98A3E" />
        </linearGradient>
      </defs>
      <path fill="url(#muse-gold)" d="M24 3c1.8 10.6 7.4 16.2 18 18-10.6 1.8-16.2 7.4-18 18-1.8-10.6-7.4-16.2-18-18C16.6 19.2 22.2 13.6 24 3Z" />
      <circle cx="24" cy="24" r="3.2" fill="#0B2A3C" opacity=".88" />
      <path fill="url(#muse-gold)" d="M38.5 5.5c.45 2.7 1.8 4.05 4.5 4.5-2.7.45-4.05 1.8-4.5 4.5-.45-2.7-1.8-4.05-4.5-4.5 2.7-.45 4.05-1.8 4.5-4.5Z" />
    </svg>
  )
}

const SEEN_KEY = 'fynvault-ask-claude-seen'
const NOTIFIED_KEY = 'fynvault-ask-claude-notified'
const POLL_OPEN_MS = 15_000
const POLL_CLOSED_MS = 30_000

function seenAt(): number {
  try {
    return Number(localStorage.getItem(SEEN_KEY) ?? 0) || 0
  } catch {
    return 0
  }
}

function markSeen(ts: number = Date.now()) {
  try {
    localStorage.setItem(SEEN_KEY, String(ts))
  } catch {
    // aparelho sem localStorage: o selo só não persiste, sem quebrar nada
  }
}

function notifiedIds(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(NOTIFIED_KEY) ?? '[]') as string[])
  } catch {
    return new Set()
  }
}

function rememberNotified(ids: Set<string>) {
  try {
    localStorage.setItem(NOTIFIED_KEY, JSON.stringify([...ids].slice(-100)))
  } catch { /* sem localStorage: pode repetir, sem quebrar */ }
}

function when(iso: string): string {
  const d = new Date(iso)
  return d.toLocaleString('pt-BR', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
  })
}

export function AskClaude() {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<AssistantQuestion[]>([])
  const [text, setText] = useState('')
  const [loading, setLoading] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [unseen, setUnseen] = useState(0)
  const [photo, setPhoto] = useState<QuestionPhoto | null>(null)
  const [photoName, setPhotoName] = useState('')
  const [toast, setToast] = useState<string | null>(null)
  const [notifyPerm, setNotifyPerm] = useState<string>('default')
  useEffect(() => { void pushState().then(setNotifyPerm).catch(() => {}) }, [])
  const fileRef = useRef<HTMLInputElement>(null)
  const prevStatusRef = useRef<Map<string, string>>(new Map())
  const toastTimerRef = useRef<number | undefined>(undefined)
  const openRef = useRef(open)
  openRef.current = open

  const showToast = useCallback((body: string) => {
    setToast(body)
    window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => setToast(null), 10_000)
  }, [])

  const notifySystem = useCallback((body: string) => {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
    const title = 'Muse respondeu no Fynvault'
    // iPhone/PWA exige service worker; desktop aceita Notification direto.
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then((reg) => reg.showNotification(title, { body, tag: 'ask-claude' }))
        .catch(() => { try { new Notification(title, { body, tag: 'ask-claude' }) } catch { /* toast cobre */ } })
    } else {
      try { new Notification(title, { body, tag: 'ask-claude' }) } catch { /* toast cobre */ }
    }
  }, [])

  const refresh = useCallback(async () => {
    try {
      const rows = await listQuestions(50, openRef.current)
      if (openRef.current) {
        setItems(rows)
      } else {
        // Painel fechado: mantém fotos já carregadas, só atualiza status/selo.
        setItems((prev) => {
          const byId = new Map(prev.map((q) => [q.id, q]))
          return rows.map((q) => ({ ...q, photo_data: q.photo_data ?? byId.get(q.id)?.photo_data ?? null }))
        })
      }
      setError(null)
      const seen = seenAt()
      const answered = rows.filter((q) => q.status === 'answered' && q.answered_at)
      const fresh = answered.filter((q) => Date.parse(q.answered_at as string) > seen)
      // Resposta nova = virou respondida desde a última leitura OU chegou
      // depois da última vez que o painel foi visto e ainda não foi avisada.
      // Assim avisa mesmo na primeira carga após reabrir o app, sem avisar
      // respostas antigas já vistas.
      const notified = notifiedIds()
      const candidates = answered
        .filter((q) => !notified.has(q.id)
          && (prevStatusRef.current.get(q.id) === 'pending'
            || Date.parse(q.answered_at as string) > seen))
        .sort((a, b) => Date.parse(b.answered_at as string) - Date.parse(a.answered_at as string))
      prevStatusRef.current = new Map(rows.map((q) => [q.id, q.status]))
      if (candidates.length > 0) {
        candidates.forEach((q) => notified.add(q.id))
        rememberNotified(notified)
        const body = candidates[0].answer?.slice(0, 140) || 'O Muse respondeu sua pergunta.'
        showToast('Resposta do Muse: ' + body)
        notifySystem(body)
      }
      if (openRef.current) {
        // Painel aberto: o usuário está vendo; limpa o selo sem apagar um
        // aviso que ainda não foi detectado (markSeen só até a última resposta).
        setUnseen(0)
        if (answered.length > 0) {
          markSeen(Math.max(...answered.map((q) => Date.parse(q.answered_at as string))))
        }
      } else {
        setUnseen(fresh.length)
      }
    } catch (e) {
      // Sem internet ou migration 0014 ainda não rodada: não trava o app.
      if (openRef.current) {
        setError(e instanceof Error ? e.message : 'Não consegui carregar as perguntas.')
      }
    }
  }, [notifySystem, showToast])

  // Selo de resposta nova, mesmo com o painel fechado (polling leve).
  useEffect(() => {
    void refresh()
    const t = setInterval(() => void refresh(), POLL_CLOSED_MS)
    const onWake = () => { if (document.visibilityState === 'visible') void refresh() }
    document.addEventListener('visibilitychange', onWake)
    window.addEventListener('focus', onWake)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', onWake)
      window.removeEventListener('focus', onWake)
    }
  }, [refresh])

  // Com o painel aberto, atualiza mais rápido para a resposta aparecer.
  useEffect(() => {
    if (!open) return
    setLoading(true)
    void refresh().finally(() => setLoading(false))
    const t = setInterval(() => void refresh(), POLL_OPEN_MS)
    return () => clearInterval(t)
  }, [open, refresh])

  const openPanel = () => {
    setOpen(true)
    setUnseen(0)
    // Não marca como visto aqui: se a resposta acabou de chegar e o polling
    // ainda não detectou, marcar agora apagaria o aviso. O refresh limpa.
  }

  const pickPhoto = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    try {
      setPhoto(await compressPhoto(file))
      setPhotoName(file.name)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não consegui preparar a foto.')
    }
  }

  const enableNotifications = async () => {
    try {
      const state = await enablePush()
      setNotifyPerm(state)
      if (state === 'subscribed') {
        showToast('Notificação ativada neste aparelho, mesmo com o app fechado.')
      } else if (state === 'unsupported') {
        setError('Este aparelho não suporta push aqui. No iPhone, abra pelo app instalado na tela de início.')
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não consegui ativar a notificação.')
    }
  }

  const send = async () => {
    if ((!text.trim() && !photo) || sending) return
    setSending(true)
    setError(null)
    try {
      const q = await askQuestion(text, photo)
      prevStatusRef.current.set(q.id, q.status)
      setItems((prev) => [q, ...prev])
      setText('')
      setPhoto(null)
      setPhotoName('')
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : 'Não consegui enviar. Confira a internet e tente de novo.',
      )
    } finally {
      setSending(false)
    }
  }

  const remove = async (id: string) => {
    try {
      await deleteQuestion(id)
      setItems((prev) => prev.filter((q) => q.id !== id))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não consegui apagar.')
    }
  }

  return (
    <>
      <button
        type="button"
        className="ask-claude-fab"
        onClick={openPanel}
        aria-label="Perguntar ao Muse"
        title="Perguntar ao Muse"
      >
        <MuseLogo />
        {unseen > 0 && <span className="ask-claude-badge">{unseen}</span>}
      </button>

      {toast && (
        <button
          type="button"
          className="ask-claude-toast"
          onClick={() => { setToast(null); if (!open) openPanel() }}
        >
          {toast}
        </button>
      )}

      {open && (
        <Sheet title="Perguntar ao Muse" onClose={() => setOpen(false)}>
          <div className="field">
            <label className="field-label" htmlFor="ask-claude-text">
              Sua pergunta sobre suas finanças
            </label>
            <textarea
              id="ask-claude-text"
              rows={3}
              maxLength={4000}
              placeholder="Ex.: quanto falta pagar em dezembro? Posso pagar a energia hoje?"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <span className="field-hint">
              O Muse responde por aqui, sem custo. Não é instantâneo: a resposta
              aparece neste painel quando ele verificar. Pode anexar foto de
              comprovante, recibo ou print de Pix que ele analisa e lança a compra.
            </span>
          </div>

          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(e) => { void pickPhoto(e.target.files?.[0]); e.target.value = '' }}
          />
          {photo ? (
            <div className="ask-claude-photo-preview">
              <img src={`data:${photo.mime};base64,${photo.data}`} alt="Foto anexada" />
              <span className="muted">{photoName || 'Foto anexada'}</span>
              <button type="button" className="btn ghost small"
                onClick={() => { setPhoto(null); setPhotoName('') }}>
                <Icon name="close" size={16} /> Tirar
              </button>
            </div>
          ) : (
            <button type="button" className="btn ghost block"
              onClick={() => fileRef.current?.click()}>
              Anexar foto (comprovante, recibo, Pix)
            </button>
          )}

          {(notifyPerm === 'default' || notifyPerm === 'granted') && (
            <button type="button" className="btn ghost block"
              onClick={() => void enableNotifications()}>
              Ativar notificação quando o Muse responder
            </button>
          )}
          {notifyPerm === 'subscribed' && (
            <p className="muted">
              Notificação ativa neste aparelho: aviso mesmo com o app fechado.
            </p>
          )}
          {notifyPerm === 'unsupported' && (
            <p className="muted">
              Push não disponível aqui. No iPhone, abra pelo app instalado na
              tela de início; dentro do app o aviso e o selo continuam valendo.
            </p>
          )}
          {notifyPerm === 'denied' && (
            <p className="muted">
              Notificação do aparelho bloqueada. Você ainda vê o aviso aqui no
              app e o selo no botão quando a resposta chegar.
            </p>
          )}

          <button
            type="button"
            className="btn primary block"
            disabled={(!text.trim() && !photo) || sending}
            onClick={() => void send()}
          >
            {sending ? 'Enviando…' : 'Enviar pergunta'}
          </button>

          {error && <p className="ask-claude-error">{error}</p>}
          {loading && items.length === 0 && <p className="muted">Carregando…</p>}
          {!loading && items.length === 0 && !error && (
            <p className="muted">Nenhuma pergunta ainda. Faça a primeira acima.</p>
          )}

          {items.map((q) => (
            <article key={q.id} className="card ask-claude-item">
              <div className="card-title">
                <strong>{q.status === 'answered' ? 'Respondida' : 'Aguardando resposta'}</strong>
                <span className="muted">{when(q.created_at)}</span>
              </div>
              <p className="ask-claude-question">{q.question}</p>
              {q.photo_data && (
                <img
                  className="ask-claude-photo"
                  src={`data:${q.photo_mime || 'image/jpeg'};base64,${q.photo_data}`}
                  alt="Foto enviada"
                  loading="lazy"
                />
              )}
              {q.status === 'answered' && q.answer ? (
                <p className="ask-claude-answer">{q.answer}</p>
              ) : (
                <p className="muted">O Muse ainda não respondeu.</p>
              )}
              <div className="btn-row">
                <button
                  type="button"
                  className="btn ghost small"
                  onClick={() => void remove(q.id)}
                >
                  <Icon name="trash" size={16} /> Apagar
                </button>
              </div>
            </article>
          ))}
        </Sheet>
      )}
    </>
  )
}
