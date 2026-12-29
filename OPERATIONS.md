# Maktoub operating handoff

Updated 27 September 2026.

## Source of truth

- Public website: `main/index.html`, deployed through GitHub Pages to maktoub.app.
- Login and team view: `main/login/index.html`.
- Canonical people: Supabase project `pmjvpnqmklxxpswwvbmv`, `public.maktoub_people`.
- Event operations: `public.maktoub_events` and `public.maktoub_event_contacts`.
- Intake requests: `public.maktoub_intake_bookings`.
- Deployed functions are mirrored under `supabase/functions/`. Avoid editing only a deployed function without updating its repo copy.
- Current event ID: `wellness-connection-1010-2026`; date advertised as 10 October 2026. Start time and venue are not confirmed in the database.

## What exists

- Public signup calls `ingest-maktoub-person`; it deduplicates by normalized phone and records interest flags on the canonical person.
- Explicit event interest also creates one event-contact row per person and event.
- `/login/` provides email link or password sign-in. Founder/team sessions can access `maktoub-ops`; verified member email can access `maktoub-member`.
- Founder view lists canonical people, event contacts, and intake requests. Event staff role is limited to event contacts. Event contacts can be added, searched, and moved through New, Contacted, Invited, Confirmed, Declined, Attended, with notes.
- Members whose verified email matches a canonical person can see their status and request a 30-minute intake slot in Riyadh time, at least 48 hours ahead. Requests are pending; they are not confirmed bookings.
- Database booking settings include founder approval and a Ziina deposit. Automated payment verification, Google Calendar creation, Meet link, approval notifications, and rescheduling remain unconnected.
- Telegram alert code exists in the signup and member booking functions. It sends only if server-side `MAKTOUB_TELEGRAM_BOT_TOKEN` and `MAKTOUB_TELEGRAM_CHAT_ID` are configured. Delivery and retries have not been verified.

## Current data and access

At last check: zero canonical people, zero event contacts, zero intake requests. Historical conference contacts and earlier manual signups have not been imported. The founder admin account is `dee@deenaal.com`; two event colleagues have not been granted access because their identities are not known.

## Launch checks still required

1. Verify the email link redirects to `https://maktoub.app/login/` under Supabase Auth URL configuration and complete a real founder login. Verify a member login with a real signup.
2. Make one controlled public signup, confirm the canonical person and event-contact row, then check duplicate behavior and error messages.
3. Connect the existing Telegram bot securely and verify signup and booking alerts. Do not place bot credentials in public HTML or GitHub.
4. Add the two named event staff accounts with `event_staff` role after their email identities are confirmed. Verify they cannot see unrelated people and bookings.
5. Connect Ziina payment confirmation, founder approval, Google Calendar/Meet creation, and member notifications before advertising an intake request as booked.
6. Backfill prior leads with source labels and deduplication after obtaining the source list.
7. Replace image placeholders with approved authentic photos. The founder portrait has not been identified.
8. Audit the current editable pitch and produce a three-minute version. Existing PDFs contain multiple drafts; no editable master has been designated.

## Tomorrow's conference handoff

Share the website event section for interest registration. Event leads appear in the event queue automatically. Team members can use quick add for a person met in person once their access is granted. The event status and notes live in the database, not a parallel spreadsheet. No one should promise a confirmed event seat or intake slot from an interest submission.

## Booking flow (updated 3 November 2026)

- `/book/` submits directly to the `maktoub-book` edge function (no account needed). It upserts the canonical person by phone, creates a `pending` row in `maktoub_intake_bookings`, and is rate limited per IP and per phone via `maktoub_rate_hit`. A hidden honeypot field silently drops bots.
- The existing booking trigger queues a `booking_request` outbox row. n8n workflow "Maktoub — New signup Telegram alerts" calls `maktoub_next_notification()`, which issues a single-use approval token (only its SHA-256 hash is stored) and returns a `/book/decision/#id=…&t=…` link for the Telegram button.
- `/book/decision/` calls `maktoub-book` (`view`, `approve`, `decline`). `maktoub_decide_booking()` changes status and queues `booking_approved` / `booking_declined` atomically; the token is cleared on use.
- On `booking_approved`, n8n creates the Google Calendar event on dee@deenaal.com with a deterministic id (`mk` + booking id, so retries cannot duplicate) and a Meet link, stores it via `maktoub_record_calendar()`, then sends the founder a one-tap `wa.me` confirmation. No customer message is sent automatically.
- An outbox row is marked sent only after Telegram succeeds.

## Client onboarding (added 5 November 2026)

- One invitation-only journey at `/onboard/?invite=TOKEN`: 1 Welcome & sign, 2 Private intake, 3 Voice, 4 Payment & confirmation. Mobile-first, progress saved server-side; the client resumes with the same link. The token is moved out of the address bar on load and only its SHA-256 is stored.
- Founder console at `/onboard/admin/` (same founder sign-in as `/login/`): readiness checks, invite creation (link shown once, reissue/revoke), full record view, private 10-minute recording links, manual payment verification, report delivered, consultation done, readiness decision, start matchmaking. Not a client portal.
- Backend: edge function `maktoub-onboard` (repo copy in `supabase/functions/maktoub-onboard/`). Tables `maktoub_onboarding`, `maktoub_onboarding_consents` (append-only, exact signed text + SHA-256 per consent), `maktoub_onboarding_events` (audit log), `maktoub_onboarding_settings`, `maktoub_legal_documents` (immutable, versioned). Private bucket `maktoub-onboarding`, no storage policies. All service-role only. Migrations in `supabase/migrations/2026-11-05-*.sql`.
- Real invitations are refused until the founder (1) enters the legal entity name, (2) enters and verifies the corporate bank details, and (3) approves agreement version `MKT-FOUNDING-2026-11-v1`. Editing any bank field clears verification. Changing legal wording means inserting a new document version and pointing settings at it.
- Report due date = later of payment verification and complete submission + 7 days, set automatically. Matchmaking can only be started after readiness approval and verified payment (enforced in the function and by a table constraint).
- Intake (founder decision, 5 Nov 2026): full name, email and date of birth only (18+ enforced server-side). The earlier Deenaal-style questions were removed from the page; the server still accepts their field names. Stored on the onboarding record, not in `leads` (which has a Deenaal `new_lead_notification` webhook).
- Founder alerts: outbox kinds `onboarding_signed`, `onboarding_submitted`, `onboarding_payment_reported`, queued by trigger; test records never queue. The n8n Compose node has an onboarding branch and a generic fallback for unknown kinds (saved 5 Nov as a draft; it must be published in n8n to take effect).
- Agreement: v2 is the founder's Founding Client Agreement (5 Nov 2026) with matching privacy notice and voice consent, plus an optional anonymised-retention consent recorded as granted or declined. The founder countersigns from the console.
- Alert outage, 4–5 Nov 2026: `maktoub_next_notification()` failed with "record b is not assigned yet" for every non-booking alert, so one signup jammed the queue from 4 Nov 02:52 UTC. Fixed 5 Nov by declaring the records as rowtypes; both stuck alerts were then delivered. It was not a Telegram limit.
- Testing: tick "Synthetic test" in the console and use a fictional number +44 7700 900xxx. Test records show a banner, never alert, and can be purged from the console with their recording.
- 8 Nov 2026: n8n stopped running all workflows at 18:58 UTC on 7 Nov (plan execution limit; the 5-minute alert poll plus the 15-minute calendar sync use ~11,000 runs a month), so the first client's onboarding alerts never sent. Onboarding alerts now go straight to Telegram from Supabase (`maktoub-notify`, triggered on outbox insert) and n8n skips them. This needs the edge-function secret `MAKTOUB_TELEGRAM_BOT_TOKEN`. Signup/booking alerts and Calendar creation still depend on n8n.
- Invoices: verifying a payment issues `MKT-YYYY-NNNN` and shows a printable invoice on the client's page. `invoice_billed_to` overrides the name (set to the name on the bank transfer). First invoice: MKT-2026-0001.
- n8n is now event-driven: Supabase calls the n8n webhook `maktoub-outbox-…` when an alert is queued (URL in `maktoub_internal_config`). Polling is a 6-hourly safety net; calendar busy-time sync is hourly (booking slots can be up to an hour behind a new calendar event). Expected ~900 runs a month, inside the 2,500 Starter limit. These n8n changes take effect only once published in n8n.

## The Readiness Programme (added 14 November 2026)

- Maktoub | The Readiness Programme (Get Ready, 90 days, SAR 2,500; optional voice analysis add-on SAR 1,100, paid separately). Six live sessions, up to 10 days' preparation that is separate from the 90 days, and the 90 days count only from the agreed official start date (plus any paused days).
- Client journey and portal: `/ready/?invite=TOKEN` (01 Proposal, 02 Agreement, 03 Transfer, 04 Portal). The token leaves the address bar on load and only its SHA-256 is stored. The same link is his portal: preparation tracker, programme clock, advanced intake, voice recording, published voice report, documents and invoices.
- Founder console: `/ready/admin/` (same founder sign-in). It shows exceptions only: pending transfers, open preparation tasks, overdue preparation and reports to write. It also holds the stage actions, intake view, consents, audit trail and voice report builder (Emowave signals plus founder reading; nothing is visible to the client until published).
- Send on the spot: once connected from the console, send `/ready Anas +9665…` (add `voice` to pre-select the add-on) to the founder bot, and it replies with the private link. `/readytest Anas` creates a synthetic test. `/readiness` lists who needs action. Only the founder chat is accepted, and the webhook is verified with Telegram's secret-token header.
- Backend: edge function `maktoub-programme` (repo copy in `supabase/functions/maktoub-programme/`). Tables `maktoub_programmes` (reusable templates), `maktoub_enrolments`, `maktoub_enrolment_consents` (append-only), `maktoub_enrolment_events` (audit) and `maktoub_voice_reports`, plus the private bucket `maktoub-programme`. All are service-role only. Migrations are in `supabase/migrations/2026-11-14-*.sql`. Bank details and legal name are reused from `maktoub_onboarding_settings`. Invoices share the `MKT-YYYY-NNNN` sequence (test records use `TEST-`).
- Real proposals are refused until the founder approves document set v1 (participation agreement, payment/pause/refund terms, medical disclaimer, health consent, digital/Telegram consent, voice consent). These are drafts for qualified legal review.
- Blood results (founder decision 14 Nov 2026): uploaded only in the portal to the private bucket `maktoub-medical` (register `maktoub_medical_files`, metadata only). The founder views them through 5-minute links and deletes them with "Reviewed: delete now". Any file still there 14 days after upload is deleted automatically, by the function on every load and by the hourly `pg_cron` job `maktoub-medical-sweep`, and each deletion is verified by re-listing storage. Requires health consent v2 (RP-HEALTH-2026-11-v2) and medical disclaimer v2 (RP-MEDICAL-2026-11-v2). Migration `2026-11-14-readiness-medical-review.sql`.
- Founder alerts go straight to the founder's Telegram for: signed, transfer reported (one SAR 3,600 alert when the voice add-on is included), voice add-on requested or reported, recording submitted, and blood results uploaded. On intake submission the full intake answers follow, grouped by section (founder decision 14 Nov 2026, disclosed in health consent v3). Test records alert too, tagged TEST. All of this needs the edge-function secret MAKTOUB_TELEGRAM_BOT_TOKEN; without it, each alert is logged as founder_alert_skipped in the audit trail.
- Not yet built (Phase B onward): daily and weekly Telegram check-ins for clients (separate client-facing bot), weekly protocol and learning library, missed check-in trends, automated summaries.

## Voice report (added 19 November 2026)

- Client report at `/ready/report/`: a full-screen, six-chapter report (Overview, Emotional Mastery, How Your Mind Works, Social Mirror, Negativity, Mind & Body, Life Journey, plus Session notes and Recommendations). It reads the same private link as `/ready/` from the client's device and shows only a published report. The portal card links to it. "Save as PDF" prints every chapter expanded.
- Works for every enrolment whose voice add-on is requested, paid or included (Readiness, Matchmaking, Voice Reading). No database or function change: the report is the existing `maktoub_voice_reports.data` JSON with more fields. Older drafts still render.
- Founder workflow in `/ready/admin/` (client → Voice report): 1 import the EmoWave Full PDF (read in the browser with pdf.js from cdnjs, never uploaded), 2 enter the age and tick the life-journey grid from page 5 (the ticks are drawn, not text), then "Write journey reading", 3 edit each chapter, 4 Preview as client, 5 Publish.
- Import and default readings live in `/ready/report/emowave.js` (parser plus Maktoub reading library: stress bands, senses, brain, seven dynamics, emotions, restrictive patterns, body patterns, journey markers). Edit the library there to change default wording for all future reports.
- EmoWave's speculative clinical lines (autism, dyslexia, allergies and similar) are removed on import, and third-person "his/her" becomes "you". The console flags any clinical or third-person wording still present before publishing.
- `/ready/report/?sample` shows a fictional sample report for prospects. `/ready/report/?preview` is the founder preview; it reads a copy kept in the founder's browser for six hours.
- The negativity "core emotion" is the founder's own reading and is hidden until filled in.

## Report review booking and assessments (added 20 November 2026)

- Session notes open with "Book your report review" on Maktoub's own calendar (see Report review booking below).
- Recommendations list the assessments ticked in the console (both are ticked on import): a six-factor personality test (Mini-IPIP6, Sibley et al. 2011, 24 items, 1 to 7) and the Short Dark Tetrad (SD4, Paulhus et al., 28 items, 1 to 5; Dark Triad plus sadism, shown to clients as "Four identities"). Wording and keys are in `ready/report/assessments.js`; the edge function's scoring key is generated from that file.
- Clients answer one statement per screen; progress saves as they go and resumes on the same link. On submission the function scores each scale (mean, reversed items flipped), stores it in `maktoub_assessments`, and alerts the founder on Telegram. Clients never see scores; the founder sees them on the client record.
- Licences: the 20 IPIP items and the SD4 are public domain. The four Mini-IPIP6 Honesty-Humility items are adapted from Campbell et al. (2004) and the HEXACO-PI-R; commercial permission for those four is not confirmed. The official HEXACO-PI-R and the SD3 need the authors' permission for commercial use.
- Needs the migration `supabase/migrations/2026-11-20-assessments.sql` and a redeploy of `maktoub-programme` before it works live.
- Founding clients (/onboard/) have the same report: stored in `maktoub_onboarding_reports`, built in /onboard/admin/ (Voice report section), opened from the client's onboarding link at /ready/report/?from=onboard. Publishing records the report as delivered.
- Live since 20 Nov 2026: both new tables, `maktoub-onboard` v9 and the website. `maktoub-programme` has NOT been redeployed yet, so programme clients cannot save assessments until it is.

## Report review booking (added 20 November 2026)

- Clients book their 90-minute report review in Session notes, from the same private link (no form). It uses the existing booking system: `maktoub-book` (`GET ?kind=report_review`, `review_status`, `review_request`), the founder's Google Calendar busy times, the Telegram approve/decline link, and the n8n Calendar event with a Meet link.
- `maktoub_intake_bookings.session_kind` is `intake` or `report_review`; `maktoub_booking_settings.review_minutes` (90) sets the length. Reviews never change the person's intake stage. One active review per person. Migration `2026-11-20-report-review-booking.sql`.
- n8n "Maktoub — New signup Telegram alerts": Compose and Compose confirmation word reviews as a report review (copies in `supabase/n8n/`). Published 20 Nov 2026.
- Once approved, the client's Session notes show the confirmed time and a Join button with the Meet link.

## Lumi: private AI (added 22 November 2026)

- Lumi is the name people see. Internally it is still "companion": function `maktoub-companion`, tables `maktoub_companion_*`, migration `2026-11-22-companion.sql`. Renamed from "Companion" on 22 Nov 2026 before any client had seen it.

- Three rooms, one edge function (`maktoub-companion`, repo copy in `supabase/functions/maktoub-companion/`). Founder at `/lumi/` (same founder sign-in as the consoles): **Private** conversations carry no client data; **Client** conversations read one client's record once when opened (intake, voice report as it stands, assessment scores, founder note, medical status and constraints), freeze it into the thread and log `lumi_record_read` in that client's audit trail. Clients at `/ready/lumi/` from their own private link (portal card under the voice report): their programme dates, their intake and their **published** report only, never founder notes, scores, payments or medical files.
- Identifiers never reach the model: full name, family name, email, phone, birth date, birth time and place, address and similar keys are stripped, and the full and family name are replaced with `[name]` inside free text. The first name and age remain. The snapshot is frozen at creation, so a thread never silently changes what it knows; open a new thread to pick up a changed record.
- Clients must accept notice `MKT-LUMI-2026-11-v1` first (exact text, SHA-256, IP hash and user agent stored in `maktoub_companion_consents`; `lumi_consented` in the audit trail). The notice promises the founder cannot read client conversations: there is deliberately no console view of them. Changing that requires a new notice version and fresh acceptance.
- Model: Claude Opus 5.5 (`claude-opus-5-5`) through Anthropic's API, adaptive thinking, effort high for the founder and medium for clients, prompt caching on. Server-side refusal fallback (`fallbacks: "default"`) is on: a declined request is retried on another Anthropic model inside the same call, never another provider. Message text is not logged, not sent to Telegram, n8n or analytics.
- Storage: `maktoub_companion_threads`, `maktoub_companion_messages` (append-only by trigger; assistant turns keep the API content blocks so the conversation replays exactly), `maktoub_companion_consents`. RLS on, no policies, service role only. Delete removes a thread and its messages permanently (cascade). Deleting an enrolment cascades its companion data.
- Limits: clients 40 messages an hour and 150 a day; founder 200 and 1,500; 240 turns per thread; 8,000 characters per message.
- Live since 22 Nov 2026: the three tables (migration `companion`, verified RLS on and no anon/authenticated access) and `maktoub-companion` (JWT verification off; verified it rejects an invalid link with 401 and any other origin with 403). Still needed: the Anthropic key (step 2), zero data retention (step 4), and merging this branch so the pages reach maktoub.app.
- To go live: (1) run `supabase/migrations/2026-11-22-companion.sql`; (2) create an Anthropic API key in a dedicated workspace and save it as the edge-function secret `MAKTOUB_ANTHROPIC_API_KEY`; (3) deploy `maktoub-companion` with JWT verification off (it checks the founder session and the client token itself, like `maktoub-programme`); (4) ask Anthropic for zero data retention on that organisation (Claude Opus 5.5 is eligible). Until ZDR is confirmed, API inputs and outputs are kept by Anthropic for up to 30 days for abuse monitoring and are not used for training. Until step 2 the pages say Lumi is not connected.
- Not yet built: voice conversation, founding clients from `/onboard/` (enrolments only for now), a client-facing Arabic notice translation.

### Lumi on Telegram (added 27 November 2026)

- Live since 27 Nov 2026: migration `lumi_telegram` (five tables verified RLS on with no anon/authenticated access; cron `maktoub-lumi-tick` active every 15 minutes) and `maktoub-companion` v3. Verified: invalid client link 401, fake founder session 401, other origin 403, wrong scheduler or Telegram secret 403, and a scheduler call with the real secret returns `skipped: not connected` until the API key and bot token exist. Real Telegram traffic and model replies are untested until then.

- Clients talk to Lumi in Telegram as well as on `/ready/lumi/`. Lumi's own bot, separate from the founder bot, has its token in the edge-function secret `MAKTOUB_LUMI_BOT_TOKEN`. Clients connect from their Lumi page with a single-use link (valid 30 minutes; only its SHA-256 is stored). Commands: `/time 21:30`, `/quiet`, `/resume`, `/share on|off`, `/unlink`, `/help`. Lumi talks only to linked clients who have accepted notice `MKT-LUMI-2026-11-v2`.
- Check-ins happen in conversation. Lumi has four tools: `record_checkin` (one row per client per Riyadh day in `maktoub_lumi_checkins`), `record_win` (`maktoub_lumi_wins`), `pass_to_team` (`maktoub_lumi_notes`) and `flag_urgent`, which alerts the founder at once on the founder bot. Lumi tells the client what it noted every time. The tools also work on the web page.
- Rhythm, for active clients only: one evening check-in at the client's time (default 21:00, skipped if they already checked in that day), a personal "spark" roughly every 30–80 hours between 10:00 and 20:00, and on Friday the weekly summary in place of the check-in. The summary is a draft until the client taps "Send it"; only approved summaries reach the founder. pg_cron job `maktoub-lumi-tick` runs every 15 minutes and does nothing while no client has connected.
- Founder digest: every day after 22:00 Riyadh on the founder bot. It covers each client's check-in, flags (3+ days without a check-in, mood 3 below their week's average, energy 3 or lower), notes passed on, today's wins and summaries approved in the last day. It is assembled from the data without the model.
- Group: create a Telegram group with the client, add the Lumi bot, and send `/link RP-XXXXXX` from your own account. Lumi checks the client is in the group. In BotFather set the Lumi bot's group privacy to Disabled so it can hear "Lumi, …". It answers only when addressed ("Lumi…", a reply to it, `/lumi`, or @mention) and stores only those messages. `/unlink` in the group removes it.
- Visibility: check-ins, wins, passed-on notes and flags are always shown to the founder (`/lumi/` → Client check-ins); private conversations only while the client has sharing on (every read is logged as `lumi_conversations_read`); the group always. Telegram keeps its own copy of Telegram chats; the notice says so.
- Conversations in Telegram are one thread per Saturday–Friday week (fresh context each week, bounded cost); they show read-only on the client's web page. Nudges and sparks are stored as `outbound` messages and folded into the client's next message, so the history replays unchanged.
- Webhook: on `/lumi/` the founder presses "Connect it now". This sets the Lumi bot's webhook to `maktoub-companion` with the secret `lumi_tg_secret` and `max_connections` 1, so messages are handled in order. Duplicates are dropped by Telegram message id.
- Known limits: text only (voice notes are declined politely). The weekly summary covers Saturday to Friday. Nudges pause automatically when a programme is paused, completed or cancelled.

## How we work together (added 28 November 2026)

- Matchmaking proposals (`/ready/`, How it works) and portals show a "How we work together" section when the tier carries a `rhythm` object: `intro`, `human` (You and Deena), `tech` (Lumi and your portal), `timeline` as `[from 'YYYY-MM', to 'YYYY-MM', title, text, key?]`, and `close`. The selected tier's `rhythm` is used first, then any tier's. In the signed portal, the phase covering the current month (Riyadh time) is highlighted as Now. No function or schema change: it is plain data in `maktoub_programmes.tiers`.

## Two-transfer payment option (added 28 November 2026)

- A tier may carry `instalments`: `{ first_minor, balance_minor, due_on, due_label }`. The client then chooses "In full" or "Two transfers" on the Transfer step; the choice is fixed when he reports the first transfer (`payment_plan` full or split).
- Split: `price_minor` stays the full fee. Invoice 1 covers the first transfer ("transfer 1 of 2"); the balance has its own invoice once verified (`balance_invoice_number`, same MKT sequence). Columns `balance_*` on `maktoub_enrolments`; migration `2026-11-28-instalments.sql`.
- Portal shows "Your second transfer" with bank details and an "I have transferred" button. Founder alert on report, with a Verify button on Telegram (callback `b:`/`bb:`); the console shows "Verify 2nd transfer", or "2nd transfer due" once the due date passes; `/readiness` flags it too.
- Agreement: `{{FEE}}` spells out both options and that introductions begin once the second transfer is received. mm-client now uses `MM-AGREEMENT-CLIENT-v9` (v8 with clause 9 updated for two transfers).
- Not enforced by the system: the console does not block activation before the balance is paid. Introductions waiting for the second transfer is a founder rule.
- `maktoub-programme` v8 deployed 28 Nov 2026 (also ships the assessments code that was waiting for a redeploy).

## Founder sign-in by email link (added 1 December 2026)

- `/lumi/`, `/ready/admin/` and `/onboard/admin/` sign in with email and password (founder decision, 1 Dec 2026). "Forgot or never set a password? Email me a link" is the fallback; the founder sets or changes the password at the bottom of the left panel on `/lumi/`. Supabase allows only `https://maktoub.app/login/` as the redirect, so the link lands there; `/login/` sees the `maktoub_after_login` note the page left (path plus time, valid one hour, allowlisted to those three paths) and sends the founder straight back, signed in. Links are only sent to existing accounts (`create_user: false`).
- The founder session is now kept in localStorage, so it survives new tabs and restarts on that device until "Sign out". Before refreshing, each page re-reads the newest stored session so two open tabs never reuse a refresh token. On a shared or borrowed device, sign out afterwards.
- 1 Dec 2026: the founder bot token was saved as `Maktoub_Telegram_Bot_Token` (mixed case). Secret names are case-sensitive, so `maktoub-notify` and `maktoub-companion`, which look for `MAKTOUB_TELEGRAM_BOT_TOKEN`, could not see it; only `maktoub-programme` found it, by scanning for any token-shaped secret. The same token is now also saved as `MAKTOUB_TELEGRAM_BOT_TOKEN`. Keep it under that exact name, because with the Lumi bot token also present, a token-shaped scan could pick the wrong bot.
- 1 Dec 2026: the founder account dee@deenaal.com had no usable password, so the founder was given a temporary one and asked to replace it under "Set a password" on `/lumi/`. The Lumi bot (@LumiLovesDandonbot) is connected.

## Master Lumi and the conversation calendar (added 1 December 2026)

- The founder's Lumi is now a master Lumi. On the web (`/lumi/`) it has three tools:
  - `clients_overview`: every current client's last week of check-ins, flags, wins and passed-on notes, plus their latest approved summary. First names only.
  - `open_client`: one client's full record, identifiers stripped. Logged as `lumi_record_read` with `via: master`.
  - `my_conversations`: searches the founder's own earlier conversations.
  It uses the client tools only when the founder asks about clients or the business.
- On Telegram, the founder messages @LumiLovesDandonbot from their own account (recognised by `MAKTOUB_TELEGRAM_CHAT_ID`, default 970663486). Each Riyadh day becomes one thread in room `founder_tg`, shown read-only on `/lumi/`. The founder account is set in `maktoub_internal_config.lumi_founder_uid` (dee@deenaal.com).
- On Telegram, master Lumi never opens client records or check-ins. Telegram keeps a copy of every chat, and clients were promised their data goes only to Maktoub's database and Anthropic. Only `my_conversations` is available there.
- Every founder message reaches Lumi with its Riyadh date and time, so Lumi knows when things were said. On the page, each message shows its time, day separators mark new days, and the conversation list shows when each one started. Clients see the times too.
- **Calendar** on `/lumi/` is a month view, Sunday first. It shows which conversations happened on which day, by start time and type (private, about a client, Telegram). Clicking one opens it at that day. The calendar stays inside Lumi; nothing is written to Google Calendar.
- Because the founder's own Telegram always reaches master Lumi, testing the client experience on Telegram needs a different Telegram account.
- Live since 1 Dec 2026: migration `lumi_master` and `maktoub-companion` v7.

## The founder's Lumi voice (added 1 December 2026)

The founder's master Lumi (web and Telegram, founder rooms only) speaks in a personal register that lives in the private table `maktoub_lumi_voice`, never in this repository, because the repository is public. Three rows are read: `core_doctrine` (how Lumi holds every conversation), `founder_manifestation` (the founder's personal register for desire, vision, faith, body, money and becoming) and `founder_anchor` (dated context and the founder's own visualisation, meant to be revised). The function stacks them around the analytical founder prompt and caches them for five minutes, so editing a row in the Supabase table editor changes Lumi's voice within five minutes, with no redeploy. Clients never receive any of this text. If the table is empty or unreadable, Lumi falls back to the analytical founder prompt alone.

## Per-client payee, the "without voice analysis" path, and introductions (added 9 December 2026)

- **Per-programme payee.** `maktoub_programmes.payee` (jsonb: `provider_name`, `provider_registration`, `account_name`, `bank_name`, `iban`, `swift`, `verified_at`) replaces the global bank details and seller name for that programme only: agreement `{{PROVIDER}}`, transfer page and invoices. Transfers stay blocked ("Bank details are being confirmed") until `verified_at` is set. Any country's IBAN is accepted here (the global settings still accept only SA IBANs). Set it in the Supabase table editor; there is no console form yet.
- **Without voice analysis.** A tier with `voice_waived: true` sets `voice_addon_status` to `declined` when chosen. Its `assessment` object (`title`, `state`, `text`, `points`) shows as "Your independent assessment" in the portal, and the path and system rows describe the assessment instead of the voice report. Mark the assessment done by moving the record to `bot_configuration` or later.
- **Portal content fields** (all optional, on the tier): `privacy` (a dark "Your privacy" section: `label`, `sub`, `title`, `items: [[title, text]]`), `sample` (link block to `/ready/report/?sample`), `show_amount` (show the fee on the transfer page of a lean matchmaking programme), `track` (`[null | [label, sub], …]` replacing the five "Your path" steps). The selected tier's content is used first, so two paths can carry different steps.
- **Intake fix.** Sections hidden by `intake_skip` are no longer required on submission (before, a programme that skipped body/food/sleep/care could never submit, because weight, height and wake time were still required: this affected mm-client). `maktoub-programme` v13.
- **Introductions.** Table `maktoub_introductions` (RLS on, service role only; migration `2026-12-09-payee-and-introductions.sql`). One row per introduction: the client's enrolment, the match's first name, her private link (SHA-256 only), `for_match` (his anonymised profile, what she sees), `for_client` (her profile, what he sees after her yes), `teaser` (what he sees while pending), and her decision with the exact consent text hash (`MKT-INTRO-2026-12-v1`), name, IP hash and user agent.
  - She opens `maktoub.app/intro/?t=TOKEN`: Deena's letter, his profile, exactly what he will see about her, how it works, and Yes / Not this time. Founder preview without recording an open: add `&preview=founder`.
  - His portal (`/ready/`) shows "Your first introduction · Awaiting her yes" with the teaser, and "What she sees about you" word for word. After her yes, her profile opens there, but only once his agreement is signed. A declined introduction shows him only that the next is being prepared.
  - Founder Telegram alerts: she opened it, she said yes (with her note), she said not this time.
  - Profiles live only in the database, never in this repository (it is public). Statuses: `draft` (hidden everywhere), `sent`, `accepted`, `declined`, `withdrawn` (her link stops working; hidden from him).
- First use, 9 Dec 2026: one private matchmaking programme in AED with a UAE payee (pending verification), both verification paths, and its first introduction. Client names and profiles are deliberately kept out of this public file.

## New client form (added 10 December 2026)

- `maktoub.app/ready/admin/new/` (same founder sign-in as the console): client, offer, the founder's words, the client's profile and, optionally, a match. "Create" returns the portal link (with `&g=1`), a founder preview link, the introduction link and a ready-to-send message. Nothing reaches anyone until the founder sends a link.
- Edge function `maktoub-new-client` (repo copy in `supabase/functions/maktoub-new-client/`): founder-only; creates a programme `mm-<name>-xxxx` from the inactive house template `mm-house`, a per-client agreement (`MM-AGREEMENT-<CODE>-v1`, UAE law, introductions, months and verification path filled in), the enrolment and the introduction.
- The house template carries every design decision (verse first page, opening card, Welcome, no photo, no italics, Introductions tab, review buttons, payee and bank rows). Edit `mm-house` in the table editor to change the default for all future clients; existing clients keep what they were created with.
- AED uses the template's UAE payee; any other currency falls back to the global bank settings.
- Women clients: the portal and the introduction page switch she/her to he/him automatically; the founder's profile text is never changed.

## Client passcodes (added 28 December 2026)

- Every client link (`/ready/`, `/onboard/`, the report and Lumi) asks the client to choose a six-digit passcode the first time it is opened, and asks for it again on each new device. After that the link alone opens nothing.
- Forgotten passcode: use "Reissue link" in the console and send the new link. The client chooses a new passcode; nothing else changes.
- To look at a page before the client does, use the preview link (`&preview=founder`). It never sets a passcode. Do not open the client's own link and choose a passcode for them.
- Five tries per 15 minutes and twenty per day, per link. The passcode is never stored. Function `maktoub-door`, table `maktoub_doors`, page script `/door.js`, migration `2026-12-28-client-passcodes.sql`.
- Do not change `door_pepper` in `maktoub_internal_config`: every passcode would stop working and every link would need reissuing.

## Co-founder letter (28 December 2026)

- `/careers/` shows one box per role; `/career/` redirects to it. The co-founder letter is `/careers/cto/`, in the founder's own wording.
- To add a role: a new page under `/careers/`, a box in `careers/index.html`, and its key in `ROLES` in `maktoub-cofounder`.
- The sign-up form posts to `maktoub-cofounder`, which saves the reply in `maktoub_cofounder_replies` (RLS on, service role only, separate from `maktoub_people`) and sends it to the founder bot. Limit: 5 replies an hour per IP, plus a honeypot.
- `telegram_sent_at` is set only after Telegram accepts the message. An unsent reply goes out with the next one.

## Ready-written WhatsApp messages (28 December 2026)

- The founder's Telegram bot hands over the right WhatsApp message, already written, with a "Send on WhatsApp" button (`wa.me`). The founder presses send from their own number. Nothing is sent to a client automatically, no AI answers, and replies arrive in the founder's WhatsApp.
- Five moments: call approved, call moved (`booking_moved`), 09:00–20:59 Dubai on the day before (`booking_reminder`, cron `maktoub-day-before-reminder`; skipped if approved that same day), report published (`report_ready`), payment verified (`payment_verified`: first payment, balance or voice add-on).
- Migration `supabase/migrations/2026-12-28-whatsapp-messages.sql`: triggers queue rows in `maktoub_notification_outbox`; records marked `is_test` are skipped; a failed alert never blocks the change that caused it.
- Wording lives in the n8n workflow "Maktoub — New signup Telegram alerts", node Compose (copies in `supabase/n8n/`). Times show the client's city (city on file, then phone country code, otherwise Riyadh) and Dubai. An approved call that moves is also moved in Google Calendar.
- New clients' invitation links are not covered: only a hash is stored, so use the WhatsApp button shown when the link is created.
- Client pages show the date the payment was verified.
- The form asks for GitHub or LinkedIn (at least one), an optional "Why you?", and an optional time from the founder's free slots (`maktoub-book` GET). A chosen time is a request: it does not create a booking or hold the calendar, and candidates never enter `maktoub_people`.

## Morning brief and Lumi's business facts (29 December 2026)

- **Facts:** `maktoub_founder_facts(days)` is the one source for both the brief and master Lumi: calls, requests awaiting approval, the founder's Google Calendar, payments received / reported / owed, reports to write, and each client's stage. First names only; no contact details, client answers, check-ins, scores or medical data. Service role only. Migration `2026-12-29-morning-brief.sql`.
- **Brief:** pg_cron job `maktoub-morning-brief` (every 15 minutes, 08:00 to 11:45 Dubai, Monday to Friday) calls `maktoub-companion`, which sends once a day from 08:30 on the founder's alert bot and retries if a send failed (`founder_brief_day` in `maktoub_internal_config`). It is written by code, not by the model. `select public.maktoub_brief_tick('preview')` builds it without sending; `'send'` sends an extra copy.
- **Lumi:** master Lumi has the read-only tool `business_facts` on the web and on Telegram. Client check-ins and records still stay off Telegram.
- **Calendar:** the hourly n8n sync also saves the founder's event titles to `maktoub_founder_agenda` (founder-only). `maktoub_calendar_busy`, used by the booking page, still holds times only. If the sync is over three hours old, the brief says so.
- **Second transfer:** `balance_due_on` puts the amount in the brief under "Owed to you" until the client reports it.
- **Deploying `maktoub-companion`:** the repository copy had fallen behind the live function (client affirmations were live but not committed). It was brought level on 29 December. Always compare with the live version before deploying. The function is deployed as a one-line entry file that imports this file from GitHub at a fixed commit, so what runs is exactly what is committed.
