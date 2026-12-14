import { useCallback, useEffect, useRef, useState } from 'react'
import { Icon } from './Icon'
import { Sheet } from './Sheet'
import {
  askQuestion,
  deleteQuestion,
  listQuestions,
  type AssistantQuestion,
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
const POLL_OPEN_MS = 30_000
const POLL_CLOSED_MS = 60_000

function seenAt(): number {
  try {
    return Number(localStorage.getItem(SEEN_KEY) ?? 0) || 0
  } catch {
    return 0
  }
}

function markSeen() {
  try {
    localStorage.setItem(SEEN_KEY, String(Date.now()))
  } catch {
    // aparelho sem localStorage: o selo só não persiste, sem quebrar nada
  }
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
  const openRef = useRef(open)
  openRef.current = open

  const refresh = useCallback(async () => {
    try {
      const rows = await listQuestions()
      setItems(rows)
      setError(null)
      const seen = seenAt()
      setUnseen(
        rows.filter(
          (q) => q.status === 'answered' && q.answered_at && Date.parse(q.answered_at) > seen,
        ).length,
      )
    } catch (e) {
      // Sem internet ou migration 0014 ainda não rodada: não trava o app.
      if (openRef.current) {
        setError(e instanceof Error ? e.message : 'Não consegui carregar as perguntas.')
      }
    }
  }, [])

  // Selo de resposta nova, mesmo com o painel fechado (polling leve).
  useEffect(() => {
    void refresh()
    const t = setInterval(() => void refresh(), POLL_CLOSED_MS)
    return () => clearInterval(t)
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
    markSeen()
    setUnseen(0)
  }

  const send = async () => {
    if (!text.trim() || sending) return
    setSending(true)
    setError(null)
    try {
      const q = await askQuestion(text)
      setItems((prev) => [q, ...prev])
      setText('')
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
              aparece neste painel quando ele verificar.
            </span>
          </div>

          <button
            type="button"
            className="btn primary block"
            disabled={!text.trim() || sending}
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
