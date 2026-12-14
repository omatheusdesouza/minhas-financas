import { createClient, type SupabaseClient } from '@supabase/supabase-js'

/**
 * Perguntas ao Muse (botão "Perguntar ao Muse").
 *
 * Fluxo assíncrono e sem custo: a pergunta é gravada na tabela
 * `assistant_questions` do Supabase (migration 0014) com status 'pending';
 * o Muse lê pela integração, responde, e a resposta aparece aqui.
 * Nenhuma API externa é chamada.
 *
 * Usa as mesmas variáveis VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY do
 * restante do app (ver src/lib/api.ts) e a sessão já persistida pelo login,
 * então o RLS enxerga o usuário logado.
 */

export interface AssistantQuestion {
  id: string
  question: string
  context: { route?: string } | null
  status: 'pending' | 'answered'
  answer: string | null
  created_at: string
  answered_at: string | null
}

let client: SupabaseClient | null = null

function supabase(): SupabaseClient {
  if (client) return client
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
  if (!url || !key || url.includes('SEU-PROJETO')) {
    throw new Error('Supabase não configurado neste aparelho.')
  }
  client = createClient(url, key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  })
  return client
}

const COLUMNS = 'id, question, context, status, answer, created_at, answered_at'

export async function listQuestions(limit = 50): Promise<AssistantQuestion[]> {
  const { data, error } = await supabase()
    .from('assistant_questions')
    .select(COLUMNS)
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw new Error(error.message)
  return (data ?? []) as AssistantQuestion[]
}

export async function askQuestion(question: string): Promise<AssistantQuestion> {
  const text = question.trim()
  if (!text) throw new Error('Escreva a pergunta primeiro.')
  const { data, error } = await supabase()
    .from('assistant_questions')
    .insert({ question: text, context: { route: window.location.hash || '#/' } })
    .select(COLUMNS)
    .single()
  if (error) throw new Error(error.message)
  return data as AssistantQuestion
}

export async function deleteQuestion(id: string): Promise<void> {
  const { error } = await supabase().from('assistant_questions').delete().eq('id', id)
  if (error) throw new Error(error.message)
}
