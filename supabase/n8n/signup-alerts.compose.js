const j = $input.first().json;
if (!j || !j.outbox_id) return [];
const esc = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const digits = String(j.booking_phone || j.phone || '').replace(/\D/g,'');
const first = String(j.name || '').trim().split(/\s+/)[0] || '';
const review = j.session_kind === 'report_review';
// The founder is based in Dubai: display Dubai time alongside Saudi client time.
const dubai = iso => iso ? new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' }) : '';
// ---------- ready-written WhatsApp messages (founder presses send) ----------
// Client time zone: the city on file first, then the phone's country code, otherwise Riyadh.
const CITY = { riyadh: ['Asia/Riyadh', 'Riyadh'], jeddah: ['Asia/Riyadh', 'Riyadh'], dubai: ['Asia/Dubai', 'Dubai'], 'abu dhabi': ['Asia/Dubai', 'Dubai'], london: ['Europe/London', 'London'], lagos: ['Africa/Lagos', 'Lagos'], abuja: ['Africa/Lagos', 'Abuja'], doha: ['Asia/Qatar', 'Doha'], kuwait: ['Asia/Kuwait', 'Kuwait'], cairo: ['Africa/Cairo', 'Cairo'], paris: ['Europe/Paris', 'Paris'] };
const CODE = [['966', CITY.riyadh], ['971', CITY.dubai], ['974', CITY.doha], ['965', CITY.kuwait], ['973', ['Asia/Bahrain', 'Bahrain']], ['968', ['Asia/Muscat', 'Muscat']], ['234', CITY.lagos], ['44', CITY.london], ['33', CITY.paris], ['39', ['Europe/Rome', 'Rome']], ['20', CITY.cairo]];
const zone = CITY[String(j.city || '').trim().toLowerCase()] || (CODE.find(([c]) => digits.startsWith(c)) || [])[1] || CITY.riyadh;
const dayIn = (iso, tz) => new Date(iso).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: tz }).replace(',', '');
const timeIn = (iso, tz) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: tz }).replace(/\s/g, ' ').toLowerCase();
const clock = iso => {
  const local = `${timeIn(iso, zone[0])} ${zone[1]} time`;
  if (timeIn(iso, zone[0]) === timeIn(iso, 'Asia/Dubai')) return local;
  const other = dayIn(iso, zone[0]) === dayIn(iso, 'Asia/Dubai') ? '' : dayIn(iso, 'Asia/Dubai') + ', ';
  return `${local} (${other}${timeIn(iso, 'Asia/Dubai')} Dubai)`;
};
const hi = `Hi${first ? ' ' + first : ''}, `;
const call = review ? 'Maktoub report review' : 'Maktoub call';
const minutes = j.starts_at && j.ends_at ? Math.round((new Date(j.ends_at) - new Date(j.starts_at)) / 60000) : 0;
const confirmed = () => `${hi}your ${call} is confirmed. It's ${dayIn(j.starts_at, zone[0])} at ${clock(j.starts_at)}, and we'll have ${minutes} minutes together. Join here: [[MEET]]\n\nRemember to find somewhere quiet, and come as you are.`;
const wa = msg => `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`;
const live = ['pending', 'accepted'].includes(j.booking_status);
let text = '', button_label = '', button_url = '', route = 'notify';
const k = j.kind;
if (k === 'signup' || k === 'event_interest') {
  text = `<b>${k === 'event_interest' ? 'New Maktoub event interest' : 'New Maktoub signup'}</b>\n${esc(j.name)}\n📱 ${esc(j.phone)}\n🕒 ${esc(j.created_riyadh)} (Riyadh)\n${j.interests ? 'Interest: ' + esc(j.interests) + '\n' : ''}Source: ${esc(j.source)}`;
  button_label = 'Open CRM'; button_url = 'https://maktoub.app/login/';
} else if (k === 'booking_request') {
  text = `<b>${review ? 'Report review request · 90 min · approval needed' : 'Booking request · approval needed'}</b>\n${esc(j.name)}\n📱 ${esc(j.booking_phone)}\n📅 ${esc(dubai(j.starts_at))} (Dubai time)\n🇸🇦 ${esc(j.starts_riyadh)} (Saudi time)\n🕒 Requested ${esc(j.created_riyadh)}`;
  if (j.decision_url) { button_label = 'Review · Approve / Decline'; button_url = j.decision_url; }
  else text += `\nStatus: ${esc(j.booking_status)} (no action needed)`;
} else if (k === 'booking_declined') {
  const msg = review
    ? `Hi ${first}, we are unable to make that time for your report review. Please choose another time in your report, under Session notes.`
    : `Hi ${first}, thank you for your interest in Maktoub. Unfortunately we are unable to offer that time. You are welcome to request another slot at https://maktoub.app/book/`;
  text = `<b>${review ? 'Report review declined' : 'Booking declined'}</b>\n${esc(j.name)} · ${esc(dubai(j.starts_at))} (Dubai time) · ${esc(j.starts_riyadh)} (Saudi time)\nTap below to send them a WhatsApp reply (optional).`;
  button_label = 'Send WhatsApp reply'; button_url = `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`;
} else if (k === 'booking_approved') {
  if (j.booking_status === 'accepted') {
    if (j.meet_url) { // already on the calendar: a retry only needs the message
      const msg = confirmed().replace('[[MEET]]', j.meet_url);
      text = `<b>${review ? 'Report review approved ✅' : 'Booking approved ✅'}</b>\n${esc(j.name)} · ${esc(dubai(j.starts_at))} (Dubai time)\n\n<i>${esc(msg)}</i>`;
      button_label = 'Send on WhatsApp'; button_url = wa(msg);
    } else route = 'calendar';
  } else {
    text = `<b>Approved booking skipped</b>\n${esc(j.name)} · status is now ${esc(j.booking_status)}; no Calendar event created.`;
  }
} else if (k === 'booking_moved' || k === 'booking_reminder') {
  const moved = k === 'booking_moved';
  if (!live) text = `<b>${moved ? 'Moved call' : 'Reminder'} skipped</b>\n${esc(j.name)} · status is now ${esc(j.booking_status)}.`;
  else {
    const tomorrow = dayIn(j.starts_at, zone[0]) === dayIn(j.starts_at, 'Asia/Dubai') ? 'tomorrow' : 'on ' + dayIn(j.starts_at, zone[0]);
    const msg = moved
      ? `${hi}unfortunately I need to move our call. The new time is ${dayIn(j.starts_at, zone[0])} at ${clock(j.starts_at)}. If that doesn't work for you, tell me here and we'll find another.`
      : `${hi}we speak ${tomorrow}. It's ${clock(j.starts_at)}${j.meet_url ? ', and here is your link: ' + j.meet_url : '.'}${j.meet_url ? '\n\n' : ' '}If anything has changed, let me know today.`;
    text = `<b>${moved ? 'Call moved 📅' : 'Call tomorrow ⏰'}</b>\n${esc(j.name)} · ${esc(dubai(j.starts_at))} (Dubai time)${moved && j.booking_status === 'pending' ? '\nStill waiting for your approval.' : ''}\n\n<i>${esc(msg)}</i>`;
    button_label = 'Send on WhatsApp'; button_url = wa(msg);
    if (moved && j.provider_event_id) route = 'calendar_move';
  }
} else if (k === 'report_ready' || k === 'payment_verified') {
  const paid = k === 'payment_verified';
  const what = j.message_part === 'balance' ? 'second payment' : 'payment';
  const msg = paid
    ? `${hi}your ${what} has arrived, thank you. It was verified on ${dayIn(j.verified_at, 'Asia/Dubai')}, and your private page now shows it, along with what comes next.`
    : `${hi}your Maktoub report is ready. Open it with the private link you already have, and read it slowly, somewhere private. When you're ready to talk it through, you can book our call from the same page.`;
  text = `<b>${paid ? 'Tell them it arrived 💚' : 'Report published 📖'}</b>\n${esc(j.name)}\n\n<i>${esc(msg)}</i>`;
  button_label = 'Send on WhatsApp'; button_url = wa(msg);
} else if (k === 'onboarding_signed' || k === 'onboarding_submitted' || k === 'onboarding_payment_reported') {
  const title = { onboarding_signed: 'Onboarding · agreement signed ✍️', onboarding_submitted: 'Onboarding · details and voice note submitted 🎙', onboarding_payment_reported: 'Onboarding · transfer reported 💳 check your bank' }[k];
  text = `<b>${title}</b>\n${esc(j.name)} · ${esc(j.onboarding_ref)}\n📱 ${esc(j.phone)}\nStatus: ${esc(j.onboarding_status)}\n🕒 ${esc(j.created_riyadh)} (Riyadh)`;
  if (k === 'onboarding_submitted' && j.voice_url) {
    const s = Number(j.voice_seconds || 0);
    text += `\n🎧 <a href="${esc(j.voice_url)}">Listen to her voice note</a> (${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}, link valid 7 days)`;
  }
  button_label = k === 'onboarding_payment_reported' ? 'Open · verify payment' : 'Open her record';
  button_url = j.console_url || 'https://maktoub.app/onboard/admin/';
} else {
  text = `<b>Maktoub alert: ${esc(k)}</b>\n${esc(j.name)}\n🕒 ${esc(j.created_riyadh)} (Riyadh)`;
  button_label = 'Open CRM'; button_url = 'https://maktoub.app/login/';
}
const out = { ...j, text, button_label, button_url, route };
if (route === 'calendar') out.wa_message = confirmed();
if (route === 'calendar') {
  out.event_id = 'mk' + String(j.booking_id).replace(/-/g, '');
  out.calendar_body = {
    id: out.event_id,
    summary: review ? `Maktoub report review · ${j.name}` : `Maktoub intake · ${j.name}`,
    description: review ? `WhatsApp: ${j.booking_phone}\nBooked from the client's report (90 minutes)` : `WhatsApp: ${j.booking_phone}\nRequested via maktoub.app/book/`,
    start: { dateTime: j.starts_at, timeZone: 'Asia/Riyadh' },
    end: { dateTime: j.ends_at, timeZone: 'Asia/Riyadh' },
    conferenceData: { createRequest: { requestId: String(j.booking_id), conferenceSolutionKey: { type: 'hangoutsMeet' } } },
    reminders: { useDefault: true }
  };
}
return [{ json: out }];
