// Replies to the co-founder letter on maktoub.app/careers/.
// POST {name, contact, link, answer, consent} -> saved in maktoub_cofounder_replies, then sent to the founder bot.
// The reply is saved first. If Telegram fails, it stays unsent and goes out with the next reply.
import { createClient } from 'npm:@supabase/supabase-js@2'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { autoRefreshToken: false, persistSession: false },
})
const ORIGINS = new Set(['https://maktoub.app', 'https://www.maktoub.app'])
const BOT = Deno.env.get('MAKTOUB_TELEGRAM_BOT_TOKEN') || ''
const CHAT = Deno.env.get('MAKTOUB_TELEGRAM_CHAT_ID') || '970663486'

const headers = (o: string | null): HeadersInit => ({
  'Content-Type': 'application/json; charset=utf-8', 'Vary': 'Origin', 'Cache-Control': 'no-store',
  ...(o && ORIGINS.has(o) ? { 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'content-type' } : {}),
})
const json = (b: unknown, s: number, o: string | null) => new Response(JSON.stringify(b), { status: s, headers: headers(o) })
const sha256 = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('')
const str = (v: unknown, max: number) => typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const limited = async (key: string, max: number, secs: number) => {
  const { data, error } = await db.rpc('maktoub_rate_hit', { p_key: await sha256(key), p_max: max, p_window_seconds: secs })
  if (error) { console.error('rate limit check failed', error.message); return false } // fail open: never lose a real reply
  return data === false
}
const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)
const digits = (s: string) => s.replace(/\D/g, '')
const isPhone = (s: string) => /^\+?[\d\s().-]+$/.test(s) && digits(s).length >= 8 && digits(s).length <= 15

type Reply = { id: string, full_name: string, contact: string, built_link: string, answer: string }
async function send(r: Reply) {
  const text = `<b>Co-founder reply 💍</b>\n\n<b>${esc(r.full_name)}</b>\n${esc(r.contact)}\n\n<b>Built:</b> ${esc(r.built_link)}\n\n<b>Angry about:</b>\n${esc(r.answer)}`
  const phone = isPhone(r.contact)
  const res = await fetch(`https://api.telegram.org/bot${BOT}/sendMessage`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: CHAT, text, parse_mode: 'HTML', disable_web_page_preview: true,
      ...(phone ? { reply_markup: { inline_keyboard: [[{ text: 'Reply on WhatsApp', url: `https://wa.me/${digits(r.contact)}` }]] } } : {}) }),
  })
  if (!res.ok) throw new Error('telegram ' + res.status + ' ' + (await res.text()).slice(0, 200))
}

async function sendUnsent() {
  if (!BOT) { console.error('MAKTOUB_TELEGRAM_BOT_TOKEN missing; replies stay unsent'); return }
  const { data, error } = await db.from('maktoub_cofounder_replies').select('id,full_name,contact,built_link,answer')
    .is('telegram_sent_at', null).order('created_at').limit(10)
  if (error) { console.error('read unsent failed', error.message); return }
  for (const r of data ?? []) {
    try {
      await send(r)
      const { error: e } = await db.from('maktoub_cofounder_replies').update({ telegram_sent_at: new Date().toISOString() }).eq('id', r.id)
      if (e) console.error('mark sent failed', e.message)
    } catch (e) { console.error('send failed', (e as Error).message) }
  }
}

Deno.serve(async (req) => {
  const origin = req.headers.get('origin')
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: headers(origin) })
  if (!origin || !ORIGINS.has(origin)) return json({ error: 'Forbidden' }, 403, origin)
  if (req.method !== 'POST') return json({ error: 'Method' }, 405, origin)
  try {
    const b = await req.json().catch(() => null)
    if (!b || typeof b !== 'object') return json({ error: 'Please fill in every field.' }, 400, origin)
    if (str(b.website, 200)) return json({ success: true }, 200, origin) // honeypot
    const full_name = str(b.name, 150), contact = str(b.contact, 254), built_link = str(b.link, 500), answer = str(b.answer, 1500)
    if (!full_name || !contact || !built_link || !answer || b.consent !== true) return json({ error: 'Please fill in every field.' }, 400, origin)
    if (!isEmail(contact) && !isPhone(contact)) return json({ error: 'Please enter an email address, or a WhatsApp number with its country code.' }, 400, origin)
    if (built_link.length < 4) return json({ error: 'Please add a link to something you have built.' }, 400, origin)
    const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown'
    if (await limited('cofounder-ip:' + ip, 5, 3600)) return json({ error: 'Too many tries. Please wait an hour.' }, 429, origin)
    const { error } = await db.from('maktoub_cofounder_replies').insert({ full_name, contact, built_link, answer })
    if (error) throw new Error(error.message)
    await sendUnsent()
    return json({ success: true }, 200, origin)
  } catch (e) {
    console.error('maktoub-cofounder error', (e as Error).message)
    return json({ error: 'Something went wrong on our side. Please try again.' }, 500, origin)
  }
})
