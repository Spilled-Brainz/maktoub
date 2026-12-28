const c = $('Compose').first().json;
const meet = $('Get Calendar event').first().json.hangoutLink;
const esc = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const digits = String(c.booking_phone || c.phone || '').replace(/\D/g,'');
const review = c.session_kind === 'report_review';
const dubai = new Date(c.starts_at).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' });
const msg = c.wa_message.replace('[[MEET]]', meet);
return [{ json: { ...c,
  text: `<b>${review ? 'Report review approved ✅' : 'Booking approved ✅'}</b>\n${esc(c.name)} · ${esc(dubai)} (Dubai time)\nIn your calendar.\n\n<i>${esc(msg)}</i>`,
  button_label: 'Send on WhatsApp',
  button_url: `https://wa.me/${digits}?text=${encodeURIComponent(msg)}` } }];
