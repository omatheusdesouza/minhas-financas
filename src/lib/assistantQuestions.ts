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
  photo_data: string | null
  photo_mime: string | null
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

const COLUMNS = 'id, question, photo_data, photo_mime, context, status, answer, created_at, answered_at'
// Polling do selo (painel fechado) não baixa as fotos de novo.
const COLUMNS_LIGHT = 'id, question, photo_mime, context, status, answer, created_at, answered_at'

export async function listQuestions(limit = 50, withPhoto = true): Promise<AssistantQuestion[]> {
  const { data, error } = await supabase()
    .from('assistant_questions')
    .select(withPhoto ? 'id, question, photo_data, photo_mime, context, status, answer, created_at, answered_at' : 'id, question, photo_mime, context, status, answer, created_at, answered_at')
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw new Error(error.message)
  return (data ?? []).map((row) => ({ photo_data: null, ...row })) as AssistantQuestion[]
}

export interface QuestionPhoto {
  data: string // base64 sem o prefixo data:
  mime: string
}

export async function askQuestion(
  question: string,
  photo?: QuestionPhoto | null,
): Promise<AssistantQuestion> {
  const text = question.trim() ||
    (photo ? 'Analise esta foto e adicione a compra no app.' : '')
  if (!text) throw new Error('Escreva a pergunta ou anexe uma foto.')
  const { data, error } = await supabase()
    .from('assistant_questions')
    .insert({
      question: text,
      context: { route: window.location.hash || '#/' },
      photo_data: photo?.data ?? null,
      photo_mime: photo?.mime ?? null,
    })
    .select('id, question, photo_data, photo_mime, context, status, answer, created_at, answered_at')
    .single()
  if (error) throw new Error(error.message)
  return data as AssistantQuestion
}

export async function deleteQuestion(id: string): Promise<void> {
  const { error } = await supabase().from('assistant_questions').delete().eq('id', id)
  if (error) throw new Error(error.message)
}

/**
 * Comprime a foto no aparelho: lado maior até 1280px, JPEG, mirando
 * menos de ~700 KB para caber no limite da migration 0015 e enviar rápido.
 * Comprovante/recibo continua legível nesse tamanho.
 */
export async function compressPhoto(file: File): Promise<QuestionPhoto> {
  const bitmap = await createImageBitmap(file).catch(() => null)
  const img = bitmap ?? await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.onload = () => resolve(el)
    el.onerror = () => reject(new Error('Não consegui abrir essa imagem.'))
    el.src = URL.createObjectURL(file)
  })
  const w = 'width' in img ? img.width : 0
  const h = 'height' in img ? img.height : 0
  const scale = Math.min(1, 1280 / Math.max(w, h))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(w * scale))
  canvas.height = Math.max(1, Math.round(h * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Não consegui preparar a foto.')
  ctx.drawImage(img as CanvasImageSource, 0, 0, canvas.width, canvas.height)
  for (const quality of [0.82, 0.7, 0.58, 0.45]) {
    const url = canvas.toDataURL('image/jpeg', quality)
    const data = url.split(',')[1] ?? ''
    if (data.length <= 950_000 || quality === 0.45) {
      return { data, mime: 'image/jpeg' }
    }
  }
  throw new Error('Foto grande demais.')
}
