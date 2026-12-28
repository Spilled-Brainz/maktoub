// The door in front of every client link (portal, onboarding, report, Lumi).
//   status {token}            -> open | set | enter | unknown
//   set    {token, passcode}  -> {key}   first time: the bare link stops working
//   enter  {token, passcode}  -> {key}   new device
// key = HMAC(pepper, link + passcode): 64 hex characters, accepted by the other functions exactly like a link token.
import { createClient } from 'npm:@supabase/supabase-js@2'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { autoRefreshToken: false, persistSession: false },
})
const ORIGINS = new Set(['https://maktoub.app', 'https://www.maktoub.app'])
const TOKEN_RE = /^[0-9a-f]{64}$/
const enc = new TextEncoder()
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('')
const sha256 = async (s: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)))
class HttpError extends Error { constructor(public status: number, msg: string) { super(msg) } }
const cors = (o: string | null): HeadersInit => ({
  'Content-Type': 'application/json; charset=utf-8', 'Vary': 'Origin', 'Cache-Control': 'no-store',
  ...(o && ORIGINS.has(o) ? { 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'content-type' } : {}),
})
const json = (b: unknown, s: number, o: string | null) => new Response(JSON.stringify(b), { status: s, headers: cors(o) })

// Fails closed: if attempts cannot be counted, no attempt is allowed.
async function limited(key: string, max: number, secs: number) {
  const { data, error } = await db.rpc('maktoub_rate_hit', { p_key: await sha256(key), p_max: max, p_window_seconds: secs })
  if (error) { console.error('rate limit check failed', error.message); throw new HttpError(503, 'Please try again in a moment.') }
  return data !== true
}

let pepper: CryptoKey | null = null
async function deriveKey(token: string, passcode: string) {
  if (!pepper) {
    const { data, error } = await db.from('maktoub_internal_config').select('value').eq('key', 'door_pepper').single()
    if (error || !data?.value) throw new Error('door pepper missing')
    pepper = await crypto.subtle.importKey('raw', enc.encode(data.value), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  }
  return hex(await crypto.subtle.sign('HMAC', pepper, enc.encode(`${token}:${passcode}`)))
}

type State = 'open' | 'set' | 'enter' | 'unknown'
async function stateOf(hash: string): Promise<State> {
  const one = async (table: string, col: string) => {
    const { data, error } = await db.from(table).select(col).eq(col, hash).maybeSingle()
    if (error) throw error
    return !!data
  }
  const [en, ob, link, key] = await Promise.all([
    one('maktoub_enrolments', 'invite_token_hash'), one('maktoub_onboarding', 'invite_token_hash'),
    one('maktoub_doors', 'link_token_hash'), one('maktoub_doors', 'key_hash'),
  ])
  if (en || ob) return key ? 'open' : 'set'
  return link ? 'enter' : 'unknown'
}

const weak = (c: string) => /^(\d)\1{5}$/.test(c) || '01234567890'.includes(c) || '09876543210'.includes(c)

async function handle(req: Request, ip: string) {
  const body = await req.json().catch(() => null)
  const token = body?.token
  if (typeof token !== 'string' || !TOKEN_RE.test(token)) throw new HttpError(401, 'This private link is not valid.')
  if (await limited('door-ip:' + ip, 120, 3600)) throw new HttpError(429, 'Too many requests. Please wait a few minutes.')
  const hash = await sha256(token)
  if (body.action === 'status') return { state: await stateOf(hash) }
  if (body.action !== 'set' && body.action !== 'enter') throw new HttpError(400, 'Unknown action.')
  const code = body.passcode
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) throw new HttpError(400, 'Your passcode is six digits.')

  if (body.action === 'set') {
    if (weak(code)) throw new HttpError(400, 'That one is easy to guess. Please choose another.')
    const key = await deriveKey(token, code)
    const { data, error } = await db.rpc('maktoub_door_set', { p_link_hash: hash, p_key_hash: await sha256(key) })
    if (error) throw error
    if (data !== true) throw new HttpError(409, 'This link already has a passcode. Refresh the page to enter it.')
    return { key }
  }

  // Counted before the check, per link, so guesses cannot be raced or spread across addresses.
  if (await limited('door-try:' + hash, 5, 900) || await limited('door-day:' + hash, 20, 86400)) {
    throw new HttpError(429, 'Too many tries. Please wait 15 minutes, or message Maktoub for a new link.')
  }
  const key = await deriveKey(token, code)
  const { data: door, error } = await db.from('maktoub_doors').select('key_hash').eq('link_token_hash', hash).maybeSingle()
  if (error) throw error
  if (!door || door.key_hash !== await sha256(key)) throw new HttpError(403, 'That is not the right passcode.')
  return { key }
}

Deno.serve(async (req) => {
  const origin = req.headers.get('origin')
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) })
  if (!origin || !ORIGINS.has(origin)) return json({ error: 'Forbidden' }, 403, origin)
  if (req.method !== 'POST') return json({ error: 'Method' }, 405, origin)
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown'
  try { return json(await handle(req, ip), 200, origin) }
  catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status, origin)
    console.error('maktoub-door error', (e as Error).message)
    return json({ error: 'Something went wrong on our side. Please try again.' }, 500, origin)
  }
})
