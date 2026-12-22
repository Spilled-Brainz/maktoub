// New client, in one press: the founder's form at maktoub.app/ready/admin/new/ sends the answers here, and this
// creates the client's programme (house template), his own agreement, his enrolment and, if a match is named,
// the introduction. It returns the private links. Founder-only (Supabase session + maktoub_admins role founder).
//
// The house template is the programme `mm-house` (inactive): its tier holds every design decision (opening card,
// verse first page, Welcome, no photo, no italics, Introductions tab, review buttons, payee and bank rows).
// Only what changes per client comes from the form. The founder's words are used as written.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { parsePhoneNumberFromString } from 'npm:libphonenumber-js@1.11.20'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { autoRefreshToken: false, persistSession: false } })
const ORIGINS = new Set(['https://maktoub.app', 'https://www.maktoub.app'])
const SITE = 'https://maktoub.app'
const TEMPLATE = 'mm-house'
const cors = (o: string | null): HeadersInit => ({ 'Content-Type': 'application/json; charset=utf-8', 'Vary': 'Origin', 'Cache-Control': 'no-store',
  ...(o && ORIGINS.has(o) ? { 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'authorization, content-type' } : {}) })
const json = (b: unknown, s: number, o: string | null) => new Response(JSON.stringify(b), { status: s, headers: cors(o) })
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('')
const sha256 = async (s: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
const str = (v: unknown, max: number) => typeof v === 'string' && v.trim() ? v.trim().replace(/\s+\n/g, '\n').slice(0, max) : null
class HttpError extends Error { status: number; constructor(status: number, msg: string) { super(msg); this.status = status } }
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
const word = (n: number) => WORDS[n] || String(n)
const Cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const randRef = () => [...crypto.getRandomValues(new Uint8Array(6))].map(b => '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'[b % 32]).join('')

// Profile fields, in the order they are shown. Empty answers are left out.
const FIELDS: [string, string][] = [['nationality', 'Nationality'], ['based_in', 'Based in'], ['height', 'Height'], ['appearance', 'Appearance'],
  ['education', 'Education'], ['profession', 'Profession'], ['languages', 'Languages'], ['faith', 'Faith'], ['nature', 'Nature'],
  ['interests', 'Interests'], ['values', 'Values'], ['looking_for', 'Looking for'], ['expects', 'What they expect'], ['compatibility', 'Compatibility']]
const linesOf = (src: Record<string, unknown> | null, expectsLabel: string) => FIELDS.map(([k, label]) => [k === 'expects' ? expectsLabel : label, str(src?.[k], 300)])
  .filter(([, v]) => v).map(([k, v]) => [k, k === 'Height' && /^\d{3}$/.test(v as string) ? v + ' cm' : v])
const qualitiesOf = (v: unknown) => (str(v, 300) || '').split(/[,·\n]/).map(s => s.trim()).filter(Boolean).slice(0, 6).map(Cap)

function agreement(o: { intros: number; months: number; voice: string; them: string; they: string; their: string }) {
  const n = word(o.intros), m = word(o.months)
  const verify = o.voice === 'waivable'
    ? `Maktoub verifies every client before any introduction is made, to keep the promise it gives to the people it introduces. For you, the voice analysis can be waived, on the condition of an additional meeting with a professional in Maktoub's network, as a form of verification and preparation. The meeting lasts about 60 minutes, by video or in person, and is arranged after your transfer. The professional shares their assessment with Maktoub only, in confidence. It is used to verify your suitability and to guide your introductions, and it is never shared with anyone introduced to you. Introductions begin as soon as your final verification is complete.`
    : o.voice === 'included'
    ? `Maktoub verifies every client before any introduction is made. Your verification includes a voice analysis: you record about two minutes of speech in your portal; its acoustic properties are analysed by a specialist third-party provider, and your words are read by the founder. The report is a signal layer that suggests patterns to explore, not a diagnosis or a verdict. Where reasonably possible the recording is sent without your name or contact details. It is not used to train AI systems, and it is deleted within 30 days of your report being delivered, or sooner if you ask. Introductions begin as soon as your final verification is complete.`
    : `Maktoub verifies every client before any introduction is made, through a private conversation with the founder or a professional in Maktoub's network. Introductions begin as soon as your final verification is complete.`
  return `
This Agreement is between {{PROVIDER}} ("Maktoub", "we") and the client named in the signature below ("you"). It applies to Maktoub private matchmaking ("the Service"), and sets out its terms and conditions.

1. What the Service is
A private, personalised matchmaking service, built around discretion. Maktoub verifies you, prepares you, and introduces you, with your approval, to people who have been screened and identity-verified.
It is not psychotherapy, medical care, a dating app or an emergency service.

2. Your option and fee
{{TIER}}
Fee: {{FEE}}, paid by bank transfer to the account shown in your portal.

3. What is included
- Private matchmaking, starting at ${n} introduction${o.intros === 1 ? '' : 's'}, made one at a time. An introduction means a meeting with a person you have accepted and who has accepted you. Introductions are made over about ${m} month${o.months === 1 ? '' : 's'} from your start date; if fewer than ${n} have taken place by then, the search continues at no extra cost until ${n} have. An accepted introduction that you cancel or do not attend counts towards the ${n}.
- Should you choose to continue with one of the people introduced to you, and so not use your remaining introductions, SideQuests, a concierge experience company, will curate an experience with Maktoub to celebrate your union. Its own costs, such as travel and venues, are agreed with you in advance.
- Every person introduced to you is screened and identity-verified, and ${o.their} emotional intelligence and patterns are assessed and vouched for. Before each introduction, you take part in mental training sessions that prepare you to navigate it well.
- Your verification under section 4, your private portal, and a direct line to Maktoub throughout.

4. Verification
${verify}

5. Your privacy and your data
- Your data is handled with particular care. Most of what you discuss with Maktoub is not recorded in your portal.
- Before an introduction, you approve the introduction material about you. The person being introduced sees only what is written there: no family name, employer, photographs or contact details.
- ${Cap(o.they)} approves the introduction before you receive any information about ${o.them}.
- First names are disclosed only once you have spoken to one another.
- Your information is used only to deliver the Service. It is never sold, never used for marketing, and never shared outside Maktoub except as this Agreement describes.
- Your portal opens only from your personal link. Keep it to yourself, and tell us if you think someone else has it. We may contact you by WhatsApp, email or phone about the Service.

6. No guarantee of outcome
Compatibility, attraction and commitment depend on two people. Beyond the introductions in section 3, no particular result, relationship or marriage is guaranteed.

7. Your commitment
You agree to answer honestly, verify your identity, complete your verification, review and approve your introduction material, respond to proposed introductions within a reasonable time, and treat every person introduced to you with respect and discretion.

8. Conduct, confidentiality and feedback
- By signing, you agree to behave at your best: with respect, honesty and discretion towards every person introduced to you, before, during and after each meeting.
- You agree to keep the identity of every person introduced to you confidential, along with anything you learn about them through Maktoub, unless that person gives you permission to share it. We take confidentiality very seriously.
- Each person introduced to you may share feedback with Maktoub about the meeting and your conduct, and Maktoub may ask you for feedback about the people you meet. Feedback is kept confidential: we do not tell anyone who said what without that person's consent.
- If a concern about your conduct is reported, Maktoub will look into it fairly: we tell you what the concern is, hear your account, and decide on the facts available.
- If a serious concern is reported, Maktoub may pause your introductions immediately, before any review is complete, and may tell the other people you have been introduced to that your introductions are paused, without giving a reason.
- If, after looking into it, Maktoub reasonably believes you have not treated an introduction with respect, or concerns are reported by more than one person introduced to you, Maktoub may restrict the Service.
- If concerns from more than one person are upheld, or a single incident is serious, Maktoub may end the Service and bar you from future Maktoub introductions and events. A serious incident includes harassment, threats, violence, sharing someone's private information or images, and any breach of the confidentiality in this section. Where Maktoub reasonably believes serious misconduct has occurred, Maktoub may share what is necessary with other people you have been introduced to, to protect their safety.
- If, during the Service, Maktoub recommends that you see a therapist or another qualified professional, Maktoub may pause the Service until it is appropriate to continue. While paused, the clock stops and your end date moves by the length of the pause. A pause under this section is not a failure by Maktoub to provide the Service.
- If you decline to follow a reasonable recommendation under this section, or do not act on Maktoub's feedback about your conduct within a reasonable time, Maktoub may end the Service. Before doing so, Maktoub will tell you in writing what is expected of you and give you a reasonable opportunity to act on it.
- If Maktoub ends the Service under this section, no fees are refunded.
- Nothing in this section stops anyone from contacting the police or other authorities.

9. Payment
The fee is paid by bank transfer to the account shown in your portal. An invoice is issued in your portal once the transfer is received.

10. Pauses
If something serious comes up, you may ask to pause. Pauses are granted at Maktoub's discretion; while paused, the clock stops and your end date moves by the length of the pause.

11. Refunds
Once paid, the fee is non-refundable, except where Maktoub materially fails to provide a service included in this Agreement; in that case an appropriate refund for the undelivered part is made. A completed verification, sessions held and introductions made count as delivered.

12. An early venture
Maktoub is an early venture. You understand that its technology, your portal and other aspects of the Service will continue to develop and advance during your membership.

13. Emergencies
The Service is not monitored continuously. If you are in danger or unwell, contact local emergency services (999 or 998 in the UAE; 911 in Saudi Arabia).

14. General
This Agreement is the entire agreement for the Service. It is governed by the laws of the United Arab Emirates. Nothing in it limits rights that cannot lawfully be excluded.
`
}

async function create(b: Record<string, any>, uid: string) {
  const name = str(b.name, 80)
  if (!name) throw new HttpError(400, 'Add the client’s first name.')
  const parsed = parsePhoneNumberFromString(String(b.phone || ''), 'AE')
  if (!parsed?.isValid()) throw new HttpError(400, 'Check the phone number (include the country code, e.g. +971…).')
  const phone = parsed.number as string
  const woman = b.addressed_as === 'woman'
  const P = woman ? { they: 'he', them: 'him', their: 'his', About: 'About him' } : { they: 'she', them: 'her', their: 'her', About: 'About her' }
  const price = Math.round(Number(b.price) * 100)
  if (!(price > 0)) throw new HttpError(400, 'Add the fee.')
  const currency = String(b.currency || 'AED').toUpperCase()
  if (!/^[A-Z]{3}$/.test(currency)) throw new HttpError(400, 'Check the currency.')
  const intros = Math.max(1, Math.min(12, Math.round(Number(b.intros) || 3)))
  const months = Math.max(1, Math.min(12, Math.round(Number(b.months) || 4)))
  const voice = ['waivable', 'included', 'none'].includes(b.voice) ? b.voice : 'waivable'
  const note = str(b.note, 2500)
  if (!note) throw new HttpError(400, 'Write your note to the client.')
  const compat = str(b.compat, 500)

  const { data: tpl, error: tErr } = await db.from('maktoub_programmes').select('*').eq('code', TEMPLATE).single()
  if (tErr || !tpl) throw new Error('house template missing')
  const T = tpl.tiers[0]
  const n = word(intros)
  const voiceStep = voice === 'waivable'
    ? ['Your additional review', 'If your voice analysis is waived, a session with a professional hand-picked from our network, as your final verification.', 'About 60 min', true]
    : voice === 'included' ? ['Your voice analysis', 'About two minutes of your voice, read in a written report, released only to your portal.', 'About 7 days', true]
    : ['Your verification', 'A private conversation, as your final verification.', 'About 60 min', true]
  const tier = {
    ...T,
    code: 'standard', name: 'Private Matchmaking', label: '', months, price_minor: price,
    voice_included: voice === 'included', voice_waived: voice === 'waivable',
    summary: `Private matchmaking, starting at ${n} introduction${intros === 1 ? '' : 's'}, one at a time.` + (voice === 'waivable' ? ' Voice analysis can be waived, with an additional review by a professional in Maktoub\'s network.' : voice === 'included' ? ' Voice analysis included.' : ''),
    hero: [compat ? `You’re most compatible with someone ${compat.replace(/^you['’]re most compatible with someone\s*/i, '').replace(/\.$/, '')}.` : T.hero[0], T.hero[1]],
    brief: note,
    built: woman ? (T.built || []).map((x: string) => x.replace(/^Women\b/, 'Men')) : T.built,
    points: [`Starting at ${n} introduction${intros === 1 ? '' : 's'}, one at a time`, `Every person introduced to you screened and identity-verified, ${P.their} emotional intelligence and patterns assessed and vouched for`, 'Mental training sessions before each introduction, on how best to navigate it',
      ...(voice === 'waivable' ? ['Voice analysis can be waived, in place of a session with a professional hand-picked from our network'] : voice === 'included' ? ['Voice analysis: a written report, released only to your portal'] : []),
      `Should you choose to stay with one of them, SideQuests, a concierge experience company, will curate an experience to celebrate your union, in place of the remaining introductions`],
    steps: [['Sign', 'Read your agreement and terms, and sign here.', 'Today'], ['Transfer', 'One bank transfer.', '1 working day'], voiceStep,
      ['Approve your introduction material', `In Introductions, read exactly what ${P.they} will see about you, and approve it.`, 'Your portal'],
      ['Matchmaking begins', `As soon as your final verification is complete. Starting at ${n} introduction${intros === 1 ? '' : 's'}, one at a time.`, 'From verification', true]],
    track: [null, [voiceStep[0], voice === 'waivable' ? 'Your final verification, with a professional in our network.' : voice === 'included' ? 'Your report, released only to your portal.' : 'Your final verification.'],
      ['Your introduction material', `Approve exactly what ${P.they} will see about you.`], ['Your mental training sessions', 'Preparation before each introduction.'], ['Matchmaking begins', 'As soon as your final verification is complete.']],
    privacy: { ...T.privacy, items: [
      ['Your introduction material', `What will be shown about you is in Introductions. Please review and approve it. The introduction is made once you are set with Maktoub.`],
      ...(voice === 'waivable' ? [['The voice analysis can be waived', 'In its place, a session with a professional hand-picked from my network.']] : []),
      ['Your data, handled with extra care', 'I am personally handling everything.' + (voice === 'waivable' ? ' The professional receives only the exact information in your portal.' : '')],
      [`${Cap(P.their)} approval first`, `${Cap(P.they)} approves the introduction before I send you any information about ${P.them}.`],
      ['First names', 'Disclosed only once you have spoken to one another.']] },
    sample: voice === 'none' ? null : T.sample,
    assessment: voice === 'waivable' ? T.assessment : null,
    voice_prompt: voice === 'included' ? (T.voice_prompt || null) : null,
  }
  if (!tier.sample) delete tier.sample
  if (currency !== tpl.currency) delete (tier as Record<string, unknown>).bank_extra // the template's extra bank rows belong to its own account
  if (!tier.assessment) delete tier.assessment

  // Unique programme code and agreement version for this client.
  const slug = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20) || 'client'
  const code = `mm-${slug}-${randRef().slice(0, 4).toLowerCase()}`
  const version = `MM-AGREEMENT-${code.slice(3).toUpperCase()}-v1`
  const { error: dErr } = await db.from('maktoub_legal_documents').insert({ version, kind: 'programme_agreement', title: 'Private Matchmaking Agreement', body: agreement({ intros, months, voice, ...P }).replace(...(b.law === 'saudi' ? ['It is governed by the laws of the United Arab Emirates.', 'It is governed by the laws of the Kingdom of Saudi Arabia.'] as [string, string] : ['', ''] as [string, string])) })
  if (dErr) throw dErr
  const { error: pErr } = await db.from('maktoub_programmes').insert({
    code, name: 'Private Matchmaking', category: 'Matchmaking', duration_days: Math.min(365, months * 30), prep_days: tpl.prep_days, live_sessions: tpl.live_sessions,
    price_minor: price, currency, voice_addon_minor: null, documents: { programme_agreement: version }, invite_valid_days: 30, active: true, tiers: [tier],
    payee: currency === tpl.currency ? tpl.payee : null,
  })
  if (pErr) throw pErr

  const { data: up, error: uErr } = await db.rpc('upsert_maktoub_person', { p_full_name: name, p_normalized_phone: phone, p_email: null, p_source: 'founder_manual', p_source_detail: 'new_client_form', p_interest_matchmaking: true, p_consent_status: 'unknown' })
  if (uErr || !up?.[0]?.person_id) throw uErr || new Error('person failed')
  const token = hex(crypto.getRandomValues(new Uint8Array(32)).buffer)
  let en: Record<string, any> | null = null
  for (let i = 0; i < 5 && !en; i++) {
    const { data, error } = await db.from('maktoub_enrolments').insert({
      person_id: up[0].person_id, programme_code: code, reference_code: 'RP-' + randRef(), invite_token_hash: await sha256(token),
      invite_expires_at: new Date(Date.now() + 30 * 86400e3).toISOString(), is_test: false, invited_name: name, invited_phone: phone,
      addressed_as: woman ? 'woman' : 'man', price_minor: price, currency, tier: 'standard', duration_days: Math.min(365, months * 30),
      voice_addon_status: voice === 'included' ? 'included' : voice === 'waivable' ? 'declined' : 'none', stage: 'invited', created_by: uid,
    }).select('id,reference_code').single()
    if (!error) en = data
    else if (error.code === '23505' && String(error.message).includes('one_open')) throw new HttpError(409, 'This phone number already has an open proposal.')
    else if (error.code !== '23505') throw error
  }
  if (!en) throw new Error('could not allocate reference')
  await db.from('maktoub_enrolment_events').insert({ enrolment_id: en.id, actor: 'founder', action: 'invited', detail: { via: 'new_client_form' } })

  const portal = `${SITE}/ready/?invite=${token}&g=1`
  const out: Record<string, unknown> = { reference: en.reference_code, programme: code, portal, preview: portal + '&preview=founder' }

  // The introduction, if a match is named.
  const m = b.match && typeof b.match === 'object' ? b.match : null
  const mName = str(m?.first_name, 60)
  if (mName) {
    let matchId: string | null = null
    const mp = m.phone ? parsePhoneNumberFromString(String(m.phone), 'AE') : null
    if (mp?.isValid()) {
      const { data: mu } = await db.rpc('upsert_maktoub_person', { p_full_name: mName, p_normalized_phone: mp.number, p_email: null, p_source: 'founder_manual', p_source_detail: 'new_client_form_match', p_interest_matchmaking: true, p_consent_status: 'unknown' })
      matchId = mu?.[0]?.person_id || null
    }
    const itoken = hex(crypto.getRandomValues(new Uint8Array(32)).buffer)
    const client = b.profile && typeof b.profile === 'object' ? b.profile : {}
    const { error: iErr } = await db.from('maktoub_introductions').insert({
      enrolment_id: en.id, match_person_id: matchId, match_first_name: mName, token_hash: await sha256(itoken),
      token_expires_at: new Date(Date.now() + 21 * 86400e3).toISOString(), status: 'sent', sent_at: new Date().toISOString(),
      for_match: { initial: name.charAt(0).toUpperCase() + '.', founder: 'Al Jassasi', no_italic: true, client_gender: woman ? 'woman' : 'man',
        qualities: qualitiesOf(client.qualities), lines: linesOf(client, woman ? 'What she expects' : 'What he expects') },
      for_client: { first_name: null, qualities: qualitiesOf(m.qualities), lines: linesOf(m, woman ? 'What he expects' : 'What she expects') },
      teaser: { locked: true, title: P.About, button: woman ? 'Open his profile' : 'Open her profile', state: 'Pending approval',
        veil: `${woman ? 'His' : 'Her'} profile opens here once you have approved your introduction material and signed, and ${P.they} has said yes.` },
    })
    if (iErr) throw iErr
    out.intro = `${SITE}/intro/?t=${itoken}`
    out.intro_preview = out.intro + '&preview=founder'
  }
  return out
}

Deno.serve(async req => {
  const origin = req.headers.get('origin')
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) })
  if (!origin || !ORIGINS.has(origin)) return json({ error: 'Forbidden' }, 403, origin)
  if (req.method !== 'POST') return json({ error: 'Method' }, 405, origin)
  try {
    const jwt = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
    if (!jwt) throw new HttpError(401, 'Please sign in.')
    const { data: who, error } = await db.auth.getUser(jwt)
    if (error || !who.user) throw new HttpError(401, 'Please sign in again.')
    const { data: admin } = await db.from('maktoub_admins').select('role').eq('user_id', who.user.id).maybeSingle()
    if (admin?.role !== 'founder') throw new HttpError(403, 'Founder access required.')
    const body = await req.json().catch(() => null)
    if (!body || body.action !== 'create') throw new HttpError(400, 'Invalid request.')
    return json(await create(body, who.user.id), 200, origin)
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status, origin)
    console.error('maktoub-new-client error', (e as Error).message)
    return json({ error: 'Something went wrong. Nothing was sent to the client.' }, 500, origin)
  }
})
