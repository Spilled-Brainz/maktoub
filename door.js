// The passcode in front of a client's private link. Used by /ready/, /onboard/, /ready/report/ and /ready/lumi/.
// MaktoubDoor.open(token, storageKey) resolves to the key those pages then use in place of the link token.
(() => {
'use strict';
const API = 'https://pmjvpnqmklxxpswwvbmv.supabase.co/functions/v1/maktoub-door';
const get = k => { try { return localStorage.getItem(k); } catch (_) { return null; } };
const put = (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} };
const short = t => t.slice(0, 16);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
// Arabic and Persian keyboards type their own digits.
const digits = s => s.replace(/[٠-٩]/g, d => d.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, d => d.charCodeAt(0) - 0x6F0).replace(/\D/g, '').slice(0, 6);

async function call(body) {
  let r; try { r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }
  catch (_) { throw new Error('We could not connect. Please check your connection and try again.'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'Something went wrong. Please try again.'), { status: r.status });
  return j;
}

const CSS = `.mk-door{position:fixed;inset:0;z-index:2147483000;background:#F4F4F2;color:#111;display:flex;overflow:auto;padding:24px;font:17px/1.55 "Instrument Sans","Helvetica Neue",Arial,sans-serif}
.mk-door form{margin:auto;width:100%;max-width:400px}.mk-door .b{font-size:13px;letter-spacing:.18em;margin:0 0 40px}
.mk-door h1{font:400 clamp(32px,8vw,42px)/1.12 "Newsreader","Iowan Old Style",serif;letter-spacing:-.015em;margin:0 0 14px}
.mk-door p{margin:0;color:#666664}.mk-door label{display:block;font-size:14px;margin:32px 0 0;color:#111}
.mk-door input{display:block;box-sizing:border-box;width:100%;margin-top:8px;padding:12px 0;border:0;border-bottom:1px solid #111;border-radius:0;background:none;color:#111;font:400 30px/1.2 "Instrument Sans",Arial,sans-serif;letter-spacing:.42em;-webkit-text-security:disc}
.mk-door input:focus{outline:0;border-bottom:2px solid #1F3FD6;padding-bottom:11px}
.mk-door .m{min-height:26px;margin-top:12px;color:#9b2c2c;font-size:15px}
.mk-door button{width:100%;margin-top:14px;min-height:52px;border:0;background:#111;color:#fff;font:500 16px "Instrument Sans",Arial,sans-serif;cursor:pointer}
.mk-door button:disabled{opacity:.45;cursor:default}.mk-door button:focus-visible{outline:2px solid #1F3FD6;outline-offset:3px}`;

const COPY = {
  set: ['Choose your passcode.', 'Your private page now has a lock that only you can open. Pick six digits, and we will ask for them whenever you open your link on a new device. If you forget them, message Maktoub and we will send you a new link.', 'Six digits', 'Continue'],
  again: ['Once more.', 'Enter the same six digits, so we know they are the ones you meant.', 'Repeat your passcode', 'Lock my page'],
  enter: ['Enter your passcode.', 'These are the six digits you chose when you first opened your link. If you have forgotten them, message Maktoub and we will send you a new link.', 'Six digits', 'Open'],
};

// Shows one screen and resolves with whatever submit() resolves with. Errors stay on the screen.
function ask(root, step, submit) {
  const [title, text, name, action] = COPY[step];
  return new Promise(resolve => {
    const f = el('form'), label = el('label', null, name), input = el('input'), msg = el('p', 'm'), btn = el('button', null, action);
    Object.assign(input, { type: 'text', inputMode: 'numeric', autocomplete: 'off', required: true });
    msg.setAttribute('role', 'alert'); btn.type = 'submit'; btn.disabled = true; label.append(input);
    input.addEventListener('input', () => { input.value = digits(input.value); btn.disabled = input.value.length !== 6; msg.textContent = ''; });
    f.append(el('p', 'b', 'MAKTOUB'), el('h1', null, title), el('p', null, text), label, msg, btn);
    f.addEventListener('submit', async e => {
      e.preventDefault(); if (input.value.length !== 6 || btn.disabled) return;
      btn.disabled = true;
      try { resolve(await submit(input.value)); }
      catch (err) { msg.textContent = err.message; input.value = ''; input.focus(); }
    });
    root.replaceChildren(f); input.focus();
  });
}

async function open(token, storageKey, opts) {
  if (!/^[0-9a-f]{64}$/.test(token || '')) return token;
  const known = get('mk_door_' + short(token));       // this link was already unlocked on this device
  if (known) return keep(token, known, storageKey);
  if (get('mk_door_ok') === short(token)) return token; // the stored key itself
  const { state } = await call({ action: 'status', token });
  if (state === 'open' || state === 'unknown') return token; // an unknown link gets the page's own message
  // Founder preview never asks for a passcode, so it can never be set in the client's place.
  if (state === 'set') {
    if (opts && opts.preview) put('mk_door_preview', short(token));
    if (get('mk_door_preview') === short(token)) return token;
  }
  const style = el('style'); style.textContent = CSS; document.head.append(style);
  const root = el('div', 'mk-door'); root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Passcode');
  document.body.append(root); const flow = document.body.style.overflow; document.body.style.overflow = 'hidden';
  let key = null;
  if (state === 'enter') key = (await ask(root, 'enter', passcode => call({ action: 'enter', token, passcode }))).key;
  while (!key) {
    const first = await ask(root, 'set', async c => { if (/^(\d)\1{5}$/.test(c) || '01234567890'.includes(c) || '09876543210'.includes(c)) throw new Error('That one is easy to guess. Please choose another.'); return c; });
    key = await ask(root, 'again', async c => { if (c !== first) return null; return (await call({ action: 'set', token, passcode: c })).key; });
    if (!key) COPY.set[0] = 'Those did not match.';
  }
  root.remove(); style.remove(); document.body.style.overflow = flow;
  put('mk_door_' + short(token), key);
  return keep(token, key, storageKey);
}
function keep(_token, key, storageKey) {
  put('mk_door_ok', short(key)); put(storageKey, key);
  try { sessionStorage.setItem(storageKey, key); } catch (_) {}
  return key;
}
window.MaktoubDoor = { open };
})();
