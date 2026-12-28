// Replies to the co-founder letter and any later role on maktoub.app/careers/.
// POST {role, name, contact, link, github, linkedin, answer, why, meet_at, time_zone, consent} -> saved in maktoub_cofounder_replies, then sent to the founder bot.
// The reply is saved first. If Telegram fails, it stays unsent and goes out with the next reply.
// meet_at is a requested time from the founder's free slots (maktoub-book). It does not hold the calendar: the founder confirms it.
import { createClient } from 'npm:@supabase/supabase-js@2'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { autoRefreshToken: false, persistSession: false },
})
const ORIGINS = new Set(['https://maktoub.app', 'https://www.maktoub.app'])
const BOT = Deno.env.get('MAKTOUB_TELEGRAM_BOT_TOKEN') || ''
const CHAT = Deno.env.get('MAKTOUB_TELEGRAM_CHAT_ID') || '970663486'
// One entry per box on /careers/. Pages send the key; the founder sees the title.
const ROLES: Record<string, string> = { cto: 'Co-founder, CTO' }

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

// A bare username becomes a full link the founder can tap.
const profile = (v: unknown, base: string) => {
  const t = str(v, 200)
  return t && /^@?[\w-]{1,100}$/.test(t) ? base + t.replace('@', '') : t
}
const riyadh = (iso: string) => new Date(iso).toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Riyadh' })
// true or false when the calendar answers; null when it cannot be read (then the reply is still accepted).
async function isFree(ms: number): Promise<boolean | null> {
  try {
    const r = await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/maktoub-book`, { headers: { Origin: 'https://maktoub.app' }, signal: AbortSignal.timeout(8000) })
    if (!r.ok) throw new Error('status ' + r.status)
    return ((await r.json()).slots as string[]).some(x => Date.parse(x) === ms)
  } catch (e) { console.error('slot check failed', (e as Error).message); return null }
}

type Reply = { id: string, role: string, full_name: string, contact: string, built_link: string, answer: string, github: string | null, linkedin: string | null, why: string | null, meet_at: string | null, time_zone: string | null }
async function send(r: Reply) {
  const text = [
    `<b>${esc(ROLES[r.role] ?? r.role)} reply 💍</b>\n\n<b>${esc(r.full_name)}</b>\n${esc(r.contact)}`,
    `<b>Built:</b> ${esc(r.built_link)}` + (r.github ? `\n<b>GitHub:</b> ${esc(r.github)}` : '') + (r.linkedin ? `\n<b>LinkedIn:</b> ${esc(r.linkedin)}` : ''),
    r.meet_at ? `<b>Wants to meet:</b> ${riyadh(r.meet_at)} (Riyadh)${r.time_zone ? `\nThey are in ${esc(r.time_zone)}` : ''}\n<i>Not in your calendar yet. Reply to confirm.</i>` : '',
    `<b>Angry about:</b>\n${esc(r.answer)}`,
    r.why ? `<b>Why them:</b>\n${esc(r.why)}` : '',
  ].filter(Boolean).join('\n\n')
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
  const { data, error } = await db.from('maktoub_cofounder_replies').select('id,role,full_name,contact,built_link,answer,github,linkedin,why,meet_at,time_zone')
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
    const role = b.role === undefined ? 'cto' : b.role
    if (typeof role !== 'string' || !Object.hasOwn(ROLES, role)) return json({ error: 'This role is no longer open.' }, 400, origin)
    const full_name = str(b.name, 150), contact = str(b.contact, 254), built_link = str(b.link, 500), answer = str(b.answer, 1500)
    if (!full_name || !contact || !built_link || !answer || b.consent !== true) return json({ error: 'Please fill in every field.' }, 400, origin)
    if (!isEmail(contact) && !isPhone(contact)) return json({ error: 'Please enter an email address, or a WhatsApp number with its country code.' }, 400, origin)
    if (built_link.length < 4) return json({ error: 'Please add a link to something you have built.' }, 400, origin)
    const github = profile(b.github, 'https://github.com/'), linkedin = profile(b.linkedin, 'https://www.linkedin.com/in/')
    // The first version of the page sent no role and had no profile fields; still accept it from open tabs.
    if (!github && !linkedin && b.role !== undefined) return json({ error: 'Please add your GitHub or your LinkedIn.' }, 400, origin)
    const why = str(b.why, 1000), time_zone = str(b.time_zone, 60)
    const ms = str(b.meet_at, 40) ? Date.parse(b.meet_at) : null
    if (ms !== null && Number.isNaN(ms)) return json({ error: 'Please choose a time from the list.' }, 400, origin)
    const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown'
    if (await limited('cofounder-ip:' + ip, 5, 3600)) return json({ error: 'Too many tries. Please wait an hour.' }, 429, origin)
    if (ms !== null && await isFree(ms) === false) return json({ error: 'That time was just taken. Please choose another.', code: 'time_taken' }, 409, origin)
    const { error } = await db.from('maktoub_cofounder_replies').insert({ role, full_name, contact, built_link, answer, github, linkedin, why, time_zone, meet_at: ms === null ? null : new Date(ms).toISOString() })
    if (error) throw new Error(error.message)
    await sendUnsent()
    return json({ success: true }, 200, origin)
  } catch (e) {
    console.error('maktoub-cofounder error', (e as Error).message)
    return json({ error: 'Something went wrong on our side. Please try again.' }, 500, origin)
  }
})
