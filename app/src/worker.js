// come.to.gather · app Worker
// Serves the practitioner app (static files in ./public) plus the API for
// booking, intake + consent forms, and the private studio.
//
// Bindings (wrangler.jsonc): DB (D1), FILES (R2), ASSETS (static files)
// Secrets: STUDIO_PASSWORD (toyo) or STUDIO_PASSWORD_<PID> for each practitioner

import { tzParts, localToUtc, addDaysISO, weekdayOf, fmtLocal } from './time.js';

const JSONH = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { ...JSONH, ...headers } });
const bad = (msg, status = 400) => json({ error: msg }, status);
const enc = new TextEncoder();
const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const randId = (n = 18) => b64url(crypto.getRandomValues(new Uint8Array(n)));
const uid = p => `${p}_${randId(12)}`;
const J = (s, d) => { try { return JSON.parse(s); } catch { return d; } };
const clip = (v, n = 4000) => String(v ?? '').slice(0, n).trim();
const HOME_ORIGINS = ['https://cometogather.us', 'https://www.cometogather.us', 'https://come-to-gather.pages.dev'];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    try {
      if (url.pathname.startsWith('/api/')) return await api(req, env, url, ctx);
      return env.ASSETS.fetch(req);
    } catch (e) {
      console.error(e && e.stack || e);
      return bad('Something went sideways on our end. Please try again.', 500);
    }
  },
};

// ───────────────────────── practitioner + auth ─────────────────────────

async function practitionerFor(env, url) {
  const host = url.hostname.toLowerCase();
  const rows = (await env.DB.prepare('SELECT * FROM practitioners').all()).results;
  let p = rows.find(r => r.hosts.split(',').map(h => h.trim().toLowerCase()).filter(Boolean).includes(host));
  if (!p) p = rows.find(r => r.pid === (env.DEFAULT_PID || 'toyo')) || rows[0];
  if (!p) throw new Error('No practitioner configured');
  p.settings = { notice_hours: 24, horizon_days: 60, slot_step: 30, cancel_hours: 24, ...J(p.settings, {}) };
  return p;
}

const passwordFor = (env, pid) => env['STUDIO_PASSWORD_' + pid.toUpperCase()] || (pid === (env.DEFAULT_PID || 'toyo') ? env.STUDIO_PASSWORD : '') || '';

async function hmacKey(env, pid, purpose) {
  const pw = passwordFor(env, pid);
  if (!pw) return null;
  const raw = await crypto.subtle.digest('SHA-256', enc.encode(`ctg:${purpose}:${pid}:${pw}`));
  return crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
async function sign(env, pid, purpose, msg) {
  const k = await hmacKey(env, pid, purpose);
  return k ? b64url(await crypto.subtle.sign('HMAC', k, enc.encode(msg))) : null;
}
function safeEq(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0;
}
async function sessionOk(req, env, p) {
  const c = (req.headers.get('cookie') || '').match(/(?:^|;\s*)ctg_s=([^;]+)/);
  if (!c) return false;
  const [pid, exp, sig] = decodeURIComponent(c[1]).split('.');
  if (pid !== p.pid || !(Number(exp) > Date.now())) return false;
  const want = await sign(env, pid, 'session', `${pid}.${exp}`);
  return !!want && safeEq(sig, want);
}

// ───────────────────────── router ─────────────────────────

async function api(req, env, url, ctx) {
  const p = await practitionerFor(env, url);
  const path = url.pathname.replace(/\/+$/, '');
  const m = req.method;
  const ip = req.headers.get('cf-connecting-ip') || '';

  // Calendar feed (subscribe from Google Calendar). Token-protected, no cookie.
  // Stripe tells us when a payment link checkout finishes. Signed with STRIPE_WEBHOOK_SECRET.
  if (path === '/api/stripe/webhook' && m === 'POST') return stripeWebhook(req, env);

  let fm = path.match(/^\/api\/feed\/([a-z0-9-]+)\/([A-Za-z0-9_-]+)\.ics$/);
  if (fm && m === 'GET') {
    if (fm[1] !== p.pid) return bad('Not found', 404);
    const want = await sign(env, p.pid, 'feed', 'calendar');
    if (!want || !safeEq(fm[2], want)) return bad('Not found', 404);
    return calendarFeed(env, p);
  }

  // Sign-ups from the cometogather.us homepage arrive from another address, so allow just those pages.
  if (path === '/api/public/interest' && HOME_ORIGINS.includes(req.headers.get('origin'))) {
    const cors = { 'access-control-allow-origin': req.headers.get('origin'), 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400', vary: 'Origin' };
    if (m === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    let res;
    try { res = await publicApi(req, env, url, p, '/interest', m, ip); }
    catch (e) { console.error(e && e.stack || e); res = bad('Something went sideways on our end. Please try again.', 500); }
    const out = new Response(res.body, res);
    for (const k in cors) out.headers.set(k, cors[k]);
    return out;
  }
  if (path.startsWith('/api/public/')) return publicApi(req, env, url, p, path.slice(11), m, ip);
  if (path.startsWith('/api/member')) return memberApi(req, env, url, p, path.slice(11), m, ip);

  if (path.startsWith('/api/studio/')) {
    const sub = path.slice(11);
    if (sub === '/login' && m === 'POST') return login(req, env, p, ip);
    if (sub === '/logout' && m === 'POST') return json({ ok: true }, 200, { 'set-cookie': 'ctg_s=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict' });
    if (!(await sessionOk(req, env, p))) return bad('Please sign in', 401);
    // CSRF guard: studio writes must come from our own page script
    if (m !== 'GET' && req.headers.get('x-ctg') !== '1') return bad('Missing header', 403);
    return studioApi(req, env, url, p, sub, m);
  }
  return bad('Not found', 404);
}

// ───────────────────────── public: booking + forms ─────────────────────────

async function publicApi(req, env, url, p, sub, m, ip) {
  if (sub === '/services' && m === 'GET') {
    const svcs = (await env.DB.prepare('SELECT * FROM services WHERE pid=? AND active=1 ORDER BY sort, name').bind(p.pid).all()).results.map(pubService);
    return json({ practitioner: { name: p.name, timezone: p.timezone, location: p.settings.location || '', online_note: p.settings.online_note || '' }, services: svcs });
  }
  if (sub === '/forms' && m === 'GET') {
    const slugs = (url.searchParams.get('slugs') || '').split(',').map(s => s.trim()).filter(Boolean).slice(0, 10);
    if (!slugs.length) return json({ forms: [] });
    const rows = (await env.DB.prepare(`SELECT * FROM forms WHERE pid=? AND active=1 AND slug IN (${slugs.map(() => '?').join(',')})`).bind(p.pid, ...slugs).all()).results;
    return json({ forms: slugs.map(s => rows.find(r => r.slug === s)).filter(Boolean).map(pubForm) });
  }
  if (sub === '/slots' && m === 'GET') {
    const svc = await env.DB.prepare('SELECT * FROM services WHERE pid=? AND slug=? AND active=1').bind(p.pid, url.searchParams.get('service') || '').first();
    if (!svc) return bad('That reading isn\'t open for booking right now.', 404);
    const month = url.searchParams.get('month') || '';
    if (!/^\d{4}-\d{2}$/.test(month)) return bad('month must be YYYY-MM');
    const own = url.searchParams.get('t') ? await bookingByToken(env, p, url.searchParams.get('t')) : null;
    return json({ timezone: p.timezone, days: await slotsForMonth(env, p, svc, month, own?.service_id === svc.id ? own.id : '') });
  }
  if (sub === '/book' && m === 'POST') return book(req, env, p, ip);
  if (sub === '/booking' && m === 'GET') {
    const b = await bookingByToken(env, p, url.searchParams.get('t'));
    return b ? json(await pubBooking(env, p, b)) : bad('We couldn\'t find that booking.', 404);
  }
  if (sub === '/booking.ics' && m === 'GET') {
    const b = await bookingByToken(env, p, url.searchParams.get('t'));
    if (!b) return bad('Not found', 404);
    const svc = await env.DB.prepare('SELECT * FROM services WHERE id=?').bind(b.service_id).first();
    return icsResponse(ics(p, [{ ...b, service_name: svc.name }], { forClient: true, origin: url.origin }), 'reading.ics');
  }
  if (sub === '/cancel' && m === 'POST') {
    const body = await req.json().catch(() => ({}));
    const b = await bookingByToken(env, p, body.t);
    if (!b) return bad('We couldn\'t find that booking.', 404);
    if (b.status !== 'booked') return bad('This booking is already ' + b.status + '.');
    if (new Date(b.start_utc) - Date.now() < p.settings.cancel_hours * 3600e3)
      return bad(`Online changes close ${p.settings.cancel_hours} hours before we meet. Please email me and we'll sort it out.`);
    await env.DB.prepare("UPDATE bookings SET status='cancelled', cancelled_at=datetime('now') WHERE id=?").bind(b.id).run();
    return json({ ok: true });
  }
  if (sub === '/forms/submit' && m === 'POST') return submitStandalone(req, env, p, ip);
  if (sub === '/reschedule' && m === 'POST') {
    const body = await req.json().catch(() => ({}));
    const b = await bookingByToken(env, p, body.t);
    if (!b) return bad('We couldn\'t find that booking.', 404);
    if (b.status !== 'booked') return bad('This booking is already ' + b.status + '.');
    if (new Date(b.start_utc) - Date.now() < p.settings.cancel_hours * 3600e3)
      return bad(`Online changes close ${p.settings.cancel_hours} hours before we meet. Please email me and we'll sort it out.`);
    const svc = await env.DB.prepare('SELECT * FROM services WHERE id=?').bind(b.service_id).first();
    const start = Date.parse(body.start);
    if (!start) return bad('Please choose a time.');
    const day = tzParts(start, p.timezone).date;
    const startISO = new Date(start).toISOString();
    if (!((await slotsForRange(env, p, svc, day, day, b.id))[day] || []).includes(startISO)) return bad('That time was just taken. Please choose another.', 409);
    const modes = J(svc.modes, []);
    const mode = modes.includes(body.mode) ? body.mode : b.mode;
    await env.DB.prepare('UPDATE bookings SET start_utc=?, end_utc=?, mode=? WHERE id=?').bind(startISO, new Date(start + svc.minutes * 60e3).toISOString(), mode, b.id).run();
    return json({ ok: true });
  }
  if (sub === '/interest' && m === 'POST') {
    const body = await req.json().catch(() => ({}));
    if (body.website) return json({ ok: true });
    const email = clip(body.email, 200).toLowerCase();
    if (!EMAIL.test(email)) return bad('Please add your email.');
    const topic = clip(body.topic, 60).replace(/[^\w-]/g, '');
    if (!topic) return bad('Missing topic');
    await env.DB.prepare(`INSERT INTO interest (id, pid, topic, topic_name, name, email, note) VALUES (?,?,?,?,?,?,?)
      ON CONFLICT (pid, topic, email) DO UPDATE SET name=CASE WHEN excluded.name<>'' THEN excluded.name ELSE interest.name END, note=CASE
        WHEN excluded.note='' OR instr(interest.note, excluded.note)>0 THEN interest.note
        WHEN interest.note='' THEN excluded.note
        ELSE substr(interest.note || ' / ' || excluded.note, 1, 4000) END`)
      .bind(uid('in'), p.pid, topic, clip(body.topic_name, 120), clip(body.name, 120), email, clip(body.note, 1000)).run();
    return json({ ok: true });
  }
  return bad('Not found', 404);
}

const pubService = s => ({ slug: s.slug, name: s.name, kicker: s.kicker, blurb: s.blurb, minutes: s.minutes, price_label: s.price_label, modes: J(s.modes, []), forms: J(s.forms, []), people: s.people, pays_online: !!s.pay_link });
const pubForm = f => ({ slug: f.slug, title: f.title, kind: f.kind, intro: f.intro, agreement: f.agreement, fields: J(f.fields, []), version: f.version });

async function bookingByToken(env, p, t) {
  if (!t || typeof t !== 'string' || t.length > 64) return null;
  return env.DB.prepare('SELECT * FROM bookings WHERE pid=? AND token=?').bind(p.pid, t).first();
}

async function pubBooking(env, p, b) {
  const svc = await env.DB.prepare('SELECT * FROM services WHERE id=?').bind(b.service_id).first();
  const c = await env.DB.prepare('SELECT name, email FROM clients WHERE id=?').bind(b.client_id).first();
  return {
    service: svc.name, service_slug: svc.slug, modes: J(svc.modes, []), minutes: svc.minutes, price_label: svc.price_label,
    start_utc: b.start_utc, end_utc: b.end_utc, when: fmtLocal(b.start_utc, p.timezone), timezone: p.timezone,
    mode: b.mode, status: b.status, paid: !!b.paid, name: c?.name || '',
    pay_url: !b.paid && b.status === 'booked' ? payUrl(svc, c?.email, b.id) : '',
    can_cancel: b.status === 'booked' && new Date(b.start_utc) - Date.now() >= p.settings.cancel_hours * 3600e3,
    cancel_hours: p.settings.cancel_hours,
    practitioner: p.name, location: p.settings.location || '', online_note: p.settings.online_note || '',
  };
}

function payUrl(svc, email, bookingId) {
  if (!svc.pay_link) return '';
  try {
    const u = new URL(svc.pay_link);
    if (email) u.searchParams.set('prefilled_email', email);
    u.searchParams.set('client_reference_id', bookingId);
    return u.toString();
  } catch { return svc.pay_link; }
}

// ── availability engine ──

async function busyBetween(env, p, fromISO, toISO, ignoreId = '') {
  return (await env.DB.prepare(
    `SELECT b.start_utc, b.end_utc, s.buffer_min FROM bookings b JOIN services s ON s.id=b.service_id
     WHERE b.pid=? AND b.status IN ('booked','completed') AND b.end_utc > ? AND b.start_utc < ? AND b.id <> ?`
  ).bind(p.pid, fromISO, toISO, ignoreId).all()).results.map(r => [Date.parse(r.start_utc), Date.parse(r.end_utc) + r.buffer_min * 60e3]);
}

// Returns { 'YYYY-MM-DD': ['2026-12-10T15:00:00.000Z', ...] } for open days in the month.
async function slotsForMonth(env, p, svc, month, ignoreId = '') {
  const [y, mo] = month.split('-').map(Number);
  const days = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const first = `${month}-01`, last = `${month}-${String(days).padStart(2, '0')}`;
  return slotsForRange(env, p, svc, first, last, ignoreId);
}

async function slotsForRange(env, p, svc, firstDay, lastDay, ignoreId = '') {
  const tz = p.timezone, st = p.settings;
  const now = Date.now();
  const earliest = now + st.notice_hours * 3600e3;
  const latest = now + st.horizon_days * 86400e3;
  const hours = (await env.DB.prepare('SELECT weekday, start_min, end_min FROM availability WHERE pid=?').bind(p.pid).all()).results;
  const off = (await env.DB.prepare('SELECT date_from, date_to FROM time_off WHERE pid=? AND date_to >= ? AND date_from <= ?').bind(p.pid, firstDay, lastDay).all()).results;
  const busy = await busyBetween(env, p, new Date(localToUtc(firstDay, 0, tz) - 86400e3).toISOString(), new Date(localToUtc(lastDay, 1440, tz) + 86400e3).toISOString(), ignoreId);
  const dur = svc.minutes * 60e3, buf = svc.buffer_min * 60e3, step = Math.max(5, st.slot_step || 30);
  const out = {};
  for (let day = firstDay; day <= lastDay; day = addDaysISO(day, 1)) {
    if (off.some(o => day >= o.date_from && day <= o.date_to)) continue;
    const wd = weekdayOf(day);
    const list = [];
    for (const h of hours.filter(h => h.weekday === wd)) {
      for (let t = h.start_min; t + svc.minutes <= h.end_min; t += step) {
        const s = localToUtc(day, t, tz), e = s + dur;
        if (s < earliest || s > latest) continue;
        if (busy.some(([bs, be]) => s < be && e + buf > bs)) continue;
        list.push(new Date(s).toISOString());
      }
    }
    if (list.length) out[day] = [...new Set(list)].sort();
  }
  return out;
}

// ── form validation ──

function cleanAnswers(form, raw, people) {
  const fields = J(form.fields, []);
  const out = {}, missing = [];
  for (const f of fields) {
    if (f.for2 && people < 2) continue;
    if (f.type === 'signature') continue;
    let v = raw?.[f.k];
    if (f.type === 'checkbox') v = !!v;
    else if (f.type === 'checks') v = Array.isArray(v) ? v.filter(x => (f.opts || []).includes(x)) : [];
    else v = clip(v, f.type === 'textarea' ? 5000 : 300);
    if ((f.type === 'select' || f.type === 'radio') && v && !(f.opts || []).includes(v)) v = '';
    if (f.type === 'email' && v && !EMAIL.test(v)) missing.push(f.label + ' (check the email)');
    // A birth time can be skipped when "I don't know" is ticked
    if (f.req && !v || f.req && Array.isArray(v) && !v.length) missing.push(f.label);
    out[f.k] = v;
  }
  return { answers: out, missing };
}

function signatureBytes(dataUrl) {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png;base64,') || dataUrl.length > 400000) return null;
  try {
    const bin = atob(dataUrl.slice(22));
    const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u.length > 200 ? u : null; // a blank canvas is tiny
  } catch { return null; }
}

const CLIENT_KEYS = ['name', 'email', 'phone', 'pronouns', 'birth_date', 'birth_time', 'birth_place'];

async function upsertClient(env, p, a) {
  const email = clip(a.email, 200).toLowerCase();
  const existing = await env.DB.prepare('SELECT * FROM clients WHERE pid=? AND email=?').bind(p.pid, email).first();
  const vals = {};
  for (const k of CLIENT_KEYS) if (a[k] !== undefined && a[k] !== '') vals[k] = clip(a[k], 300);
  if (a.birth_time_unknown) vals.birth_time = '';
  vals.email = email;
  if (existing) {
    const keys = Object.keys(vals);
    if (keys.length) await env.DB.prepare(`UPDATE clients SET ${keys.map(k => k + '=?').join(', ')}, updated_at=datetime('now') WHERE id=?`).bind(...keys.map(k => vals[k]), existing.id).run();
    return existing.id;
  }
  const id = uid('cl');
  await env.DB.prepare('INSERT INTO clients (id, pid, name, email, phone, pronouns, birth_date, birth_time, birth_place) VALUES (?,?,?,?,?,?,?,?,?)')
    .bind(id, p.pid, vals.name || email, email, vals.phone || '', vals.pronouns || '', vals.birth_date || '', vals.birth_time || '', vals.birth_place || '').run();
  return id;
}

async function saveResponses(env, p, forms, cleaned, sigs, clientId, bookingId, ip, ua, signedName) {
  const stmts = [];
  for (const f of forms) {
    const id = uid('fr');
    let sigKey = '';
    const needsSig = J(f.fields, []).some(x => x.type === 'signature');
    if (needsSig) {
      sigKey = `${p.pid}/signatures/${id}.png`;
      await env.FILES.put(sigKey, sigs[f.slug], { httpMetadata: { contentType: 'image/png' } });
    }
    stmts.push(env.DB.prepare(`INSERT INTO form_responses (id, pid, form_id, form_version, form_title, client_id, booking_id, answers, agreement_text, signed_name, signature_key, ip, user_agent)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(id, p.pid, f.id, f.version, f.title, clientId, bookingId, JSON.stringify(cleaned[f.slug]),
      f.agreement || '', needsSig ? signedName : '', sigKey, ip, clip(ua, 300)));
  }
  if (stmts.length) await env.DB.batch(stmts);
}

// Validate every form in the set. Returns {forms, cleaned, sigs, intake} or an error message.
async function validateForms(env, p, slugs, body, people) {
  const forms = slugs.length ? (await env.DB.prepare(`SELECT * FROM forms WHERE pid=? AND slug IN (${slugs.map(() => '?').join(',')})`).bind(p.pid, ...slugs).all()).results : [];
  const cleaned = {}, sigs = {}, missing = [];
  for (const f of forms) {
    const { answers, missing: miss } = cleanAnswers(f, body.answers?.[f.slug] || {}, people);
    cleaned[f.slug] = answers; missing.push(...miss);
    if (J(f.fields, []).some(x => x.type === 'signature')) {
      const bytes = signatureBytes(body.signatures?.[f.slug]);
      if (!bytes) missing.push(`Your signature on "${f.title}"`); else sigs[f.slug] = bytes;
    }
  }
  // Merge all answers so client details can come from any form
  const merged = Object.assign({}, ...Object.values(cleaned));
  if (!missing.length && !merged.name) missing.push('Your name');
  if (!missing.length && (!merged.email || !EMAIL.test(merged.email))) missing.push('Your email');
  if (missing.length) return { error: 'Please fill in: ' + [...new Set(missing)].join(', ') };
  return { forms, cleaned, sigs, merged };
}

async function book(req, env, p, ip) {
  const body = await req.json().catch(() => null);
  if (!body) return bad('Please try again.');
  if (body.website) return json({ ok: true }); // honeypot
  const svc = await env.DB.prepare('SELECT * FROM services WHERE pid=? AND slug=? AND active=1').bind(p.pid, String(body.service || '')).first();
  if (!svc) return bad('That reading isn\'t open for booking right now.');
  const modes = J(svc.modes, []);
  const mode = modes.includes(body.mode) ? body.mode : modes[0] || '';
  const start = Date.parse(body.start);
  if (!start) return bad('Please choose a time.');

  const v = await validateForms(env, p, J(svc.forms, []), body, svc.people);
  if (v.error) return bad(v.error);

  // Re-check the time is still open (someone may have just taken it)
  const day = tzParts(start, p.timezone).date;
  const open = (await slotsForRange(env, p, svc, day, day))[day] || [];
  const startISO = new Date(start).toISOString();
  if (!open.includes(startISO)) return bad('That time was just taken. Please choose another.', 409);

  const clientId = await upsertClient(env, p, v.merged);
  const id = uid('bk'), token = randId(18);
  const guest = svc.people > 1 ? Object.fromEntries(Object.entries(v.merged).filter(([k]) => k.startsWith('guest_'))) : {};
  await env.DB.prepare(`INSERT INTO bookings (id, pid, service_id, client_id, start_utc, end_utc, mode, guest, client_note, token)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).bind(id, p.pid, svc.id, clientId, startISO, new Date(start + svc.minutes * 60e3).toISOString(),
    mode, JSON.stringify(guest), clip(v.merged.focus || v.merged.calling || '', 2000), token).run();

  // Guard against a double booking that slipped in between check and insert
  const clash = await env.DB.prepare(`SELECT COUNT(*) n FROM bookings WHERE pid=? AND status='booked' AND id<>? AND start_utc < ? AND end_utc > ?`)
    .bind(p.pid, id, new Date(start + svc.minutes * 60e3).toISOString(), startISO).first();
  if (clash.n > 0) {
    await env.DB.prepare('DELETE FROM bookings WHERE id=?').bind(id).run();
    return bad('That time was just taken. Please choose another.', 409);
  }

  await saveResponses(env, p, v.forms, v.cleaned, v.sigs, clientId, id, ip, req.headers.get('user-agent'), v.merged.name);
  return json({ ok: true, token, pay_url: payUrl(svc, v.merged.email, id) });
}

// A form filled on its own (for in-person clients, or before a session booked elsewhere)
async function submitStandalone(req, env, p, ip) {
  const body = await req.json().catch(() => null);
  if (!body || body.website) return json({ ok: true });
  const slugs = (Array.isArray(body.forms) ? body.forms : []).map(String).slice(0, 5);
  const active = slugs.length ? (await env.DB.prepare(`SELECT slug FROM forms WHERE pid=? AND active=1 AND slug IN (${slugs.map(() => '?').join(',')})`).bind(p.pid, ...slugs).all()).results.map(r => r.slug) : [];
  if (!active.length) return bad('That form isn\'t available.');
  const b = body.t ? await bookingByToken(env, p, body.t) : null;
  const svc = b ? await env.DB.prepare('SELECT people FROM services WHERE id=?').bind(b.service_id).first() : null;
  const v = await validateForms(env, p, active, body, svc?.people || 1);
  if (v.error) return bad(v.error);
  const clientId = b ? b.client_id : await upsertClient(env, p, v.merged);
  if (b) await upsertClient(env, p, v.merged);
  await saveResponses(env, p, v.forms, v.cleaned, v.sigs, clientId, b?.id || null, ip, req.headers.get('user-agent'), v.merged.name);
  return json({ ok: true });
}

// ───────────────────────── studio ─────────────────────────

async function login(req, env, p, ip) {
  const pw = passwordFor(env, p.pid);
  if (!pw) return bad('The studio password hasn\'t been set yet. Add STUDIO_PASSWORD as a secret in Cloudflare.', 503);
  const since = Date.now() - 15 * 60e3;
  const tries = await env.DB.prepare('SELECT COUNT(*) n FROM login_attempts WHERE ip=? AND at>?').bind(ip, since).first();
  if (tries.n >= 8) return bad('Too many tries. Please wait 15 minutes.', 429);
  const body = await req.json().catch(() => ({}));
  const a = await crypto.subtle.digest('SHA-256', enc.encode(String(body.password || '')));
  const b = await crypto.subtle.digest('SHA-256', enc.encode(pw));
  if (!safeEq(b64url(a), b64url(b))) {
    await env.DB.batch([
      env.DB.prepare('INSERT INTO login_attempts (ip, at) VALUES (?, ?)').bind(ip, Date.now()),
      env.DB.prepare('DELETE FROM login_attempts WHERE at < ?').bind(Date.now() - 86400e3),
    ]);
    return bad('That password didn\'t match.', 401);
  }
  const exp = Date.now() + 30 * 86400e3;
  const sig = await sign(env, p.pid, 'session', `${p.pid}.${exp}`);
  return json({ ok: true }, 200, { 'set-cookie': `ctg_s=${encodeURIComponent(`${p.pid}.${exp}.${sig}`)}; Path=/; Max-Age=${30 * 86400}; HttpOnly; Secure; SameSite=Strict` });
}

async function studioApi(req, env, url, p, sub, m) {
  const DB = env.DB, pid = p.pid;
  const body = m === 'GET' || m === 'DELETE' || (req.headers.get('content-type') || '').startsWith('multipart/') ? null : await req.json().catch(() => ({}));
  let r;

  if (sub === '/interest' && m === 'GET') {
    const rows = (await DB.prepare('SELECT * FROM interest WHERE pid=? ORDER BY topic, created_at DESC').bind(pid).all()).results;
    return json({ interest: rows });
  }
  if ((r = sub.match(/^\/interest\/([\w-]+)$/)) && m === 'DELETE') {
    await DB.prepare('DELETE FROM interest WHERE pid=? AND id=?').bind(pid, r[1]).run();
    return json({ ok: true });
  }
  if (sub === '/clients.csv' && m === 'GET') {
    const rows = (await DB.prepare(`SELECT c.name, c.email, c.phone, c.pronouns, c.birth_date, c.birth_time, c.birth_place, c.created_at,
      (SELECT COUNT(*) FROM bookings b WHERE b.client_id=c.id AND b.status<>'cancelled') bookings
      FROM clients c WHERE c.pid=? ORDER BY c.name`).bind(pid).all()).results;
    const cols = ['name', 'email', 'phone', 'pronouns', 'birth_date', 'birth_time', 'birth_place', 'bookings', 'created_at'];
    // Prefix risky leading characters so spreadsheet apps don't run them as formulas
    const cell = v => { let x = String(v ?? ''); if (/^[=+\-@]/.test(x)) x = "'" + x; return /[",\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x; };
    const csv = [cols.join(','), ...rows.map(r => cols.map(c => cell(r[c])).join(','))].join('\r\n');
    return new Response(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="clients.csv"', 'cache-control': 'no-store' } });
  }
  if (sub === '/me') return json({ pid, name: p.name, email: p.email, timezone: p.timezone, settings: p.settings, origin: url.origin });

  // ── bookings
  if (sub === '/bookings' && m === 'GET') {
    const scope = url.searchParams.get('scope') || 'upcoming';
    const now = new Date(Date.now() - 3 * 3600e3).toISOString();
    const where = scope === 'past' ? 'b.start_utc < ?' : scope === 'all' ? "b.start_utc > ''" : 'b.start_utc >= ?';
    const order = scope === 'upcoming' ? 'ASC' : 'DESC';
    const stmt = DB.prepare(`SELECT b.*, c.name client_name, c.email client_email, s.name service_name, s.price_label
      FROM bookings b JOIN clients c ON c.id=b.client_id JOIN services s ON s.id=b.service_id
      WHERE b.pid=? AND ${where} ORDER BY b.start_utc ${order} LIMIT 200`);
    const rows = (await (scope === 'all' ? stmt.bind(pid) : stmt.bind(pid, now)).all()).results;
    return json({ bookings: rows.map(b => ({ ...b, guest: J(b.guest, {}), when: fmtLocal(b.start_utc, p.timezone) })) });
  }
  if ((r = sub.match(/^\/bookings\/([\w-]+)$/)) && m === 'PATCH') {
    const b = await DB.prepare('SELECT * FROM bookings WHERE pid=? AND id=?').bind(pid, r[1]).first();
    if (!b) return bad('Not found', 404);
    const sets = [], vals = [];
    if (['booked', 'cancelled', 'completed', 'no_show'].includes(body.status)) { sets.push('status=?'); vals.push(body.status); if (body.status === 'cancelled') sets.push("cancelled_at=datetime('now')"); }
    if (typeof body.paid === 'boolean') { sets.push('paid=?'); vals.push(body.paid ? 1 : 0); }
    if (typeof body.mode === 'string') { sets.push('mode=?'); vals.push(clip(body.mode, 100)); }
    if (body.start) {
      const s = Date.parse(body.start); if (!s) return bad('Bad time');
      const svc = await DB.prepare('SELECT minutes FROM services WHERE id=?').bind(b.service_id).first();
      sets.push('start_utc=?', 'end_utc=?'); vals.push(new Date(s).toISOString(), new Date(s + svc.minutes * 60e3).toISOString());
    }
    if (!sets.length) return bad('Nothing to change');
    await DB.prepare(`UPDATE bookings SET ${sets.join(', ')} WHERE id=?`).bind(...vals, b.id).run();
    return json({ ok: true });
  }
  if (sub === '/bookings' && m === 'POST') {
    // Book someone in by hand (phone, in person). Skips the open-hours check on purpose.
    const svc = await DB.prepare('SELECT * FROM services WHERE pid=? AND slug=?').bind(pid, body.service || '').first();
    const s = Date.parse(body.start);
    if (!svc || !s) return bad('Choose an offering and a time');
    if (!body.email || !EMAIL.test(body.email)) return bad('Add their email');
    const clientId = await upsertClient(env, p, { name: body.name, email: body.email, phone: body.phone });
    const id = uid('bk');
    await DB.prepare('INSERT INTO bookings (id, pid, service_id, client_id, start_utc, end_utc, mode, paid, token) VALUES (?,?,?,?,?,?,?,?,?)')
      .bind(id, pid, svc.id, clientId, new Date(s).toISOString(), new Date(s + svc.minutes * 60e3).toISOString(), clip(body.mode, 100), body.paid ? 1 : 0, randId(18)).run();
    return json({ ok: true, id });
  }

  // ── clients
  if (sub === '/clients' && m === 'GET') {
    const q = `%${clip(url.searchParams.get('q'), 100)}%`;
    const rows = (await DB.prepare(`SELECT c.id, c.name, c.email, c.birth_date, c.updated_at,
        (SELECT MAX(start_utc) FROM bookings b WHERE b.client_id=c.id AND b.status<>'cancelled') last_booking,
        (SELECT COUNT(*) FROM form_responses f WHERE f.client_id=c.id) forms
      FROM clients c WHERE c.pid=? AND (c.name LIKE ? OR c.email LIKE ?) ORDER BY c.updated_at DESC LIMIT 300`).bind(pid, q, q).all()).results;
    return json({ clients: rows });
  }
  if (sub === '/clients' && m === 'POST') {
    if (!body.email || !EMAIL.test(body.email)) return bad('Add their email');
    return json({ ok: true, id: await upsertClient(env, p, body) });
  }
  if ((r = sub.match(/^\/clients\/([\w-]+)$/))) {
    const c = await DB.prepare('SELECT * FROM clients WHERE pid=? AND id=?').bind(pid, r[1]).first();
    if (!c) return bad('Not found', 404);
    if (m === 'GET') {
      const [bk, fr, nt, fl] = await DB.batch([
        DB.prepare('SELECT b.*, s.name service_name FROM bookings b JOIN services s ON s.id=b.service_id WHERE b.client_id=? ORDER BY start_utc DESC').bind(c.id),
        DB.prepare('SELECT * FROM form_responses WHERE client_id=? ORDER BY signed_at DESC').bind(c.id),
        DB.prepare('SELECT * FROM notes WHERE client_id=? ORDER BY created_at DESC').bind(c.id),
        DB.prepare('SELECT * FROM files WHERE client_id=? ORDER BY created_at DESC').bind(c.id),
      ]);
      return json({
        client: { ...c, profile: J(c.profile, {}) },
        bookings: bk.results.map(b => ({ ...b, guest: J(b.guest, {}), when: fmtLocal(b.start_utc, p.timezone) })),
        responses: fr.results.map(x => ({ ...x, answers: J(x.answers, {}), signed_local: fmtLocal(x.signed_at.replace(' ', 'T') + 'Z', p.timezone) })),
        notes: nt.results, files: fl.results,
      });
    }
    if (m === 'PATCH') {
      const allowed = ['name', 'email', 'phone', 'pronouns', 'birth_date', 'birth_time', 'birth_place'];
      const sets = [], vals = [];
      for (const k of allowed) if (typeof body[k] === 'string') { sets.push(k + '=?'); vals.push(k === 'email' ? clip(body[k], 200).toLowerCase() : clip(body[k], 300)); }
      if (body.profile && typeof body.profile === 'object') { sets.push('profile=?'); vals.push(JSON.stringify(body.profile).slice(0, 20000)); }
      if (!sets.length) return bad('Nothing to change');
      await DB.prepare(`UPDATE clients SET ${sets.join(', ')}, updated_at=datetime('now') WHERE id=?`).bind(...vals, c.id).run();
      return json({ ok: true });
    }
  }

  // ── notes
  if (sub === '/notes' && m === 'POST') {
    const c = await DB.prepare('SELECT id FROM clients WHERE pid=? AND id=?').bind(pid, body.client_id || '').first();
    if (!c || !clip(body.body)) return bad('Write a note first');
    const id = uid('nt');
    await DB.prepare('INSERT INTO notes (id, pid, client_id, booking_id, body) VALUES (?,?,?,?,?)').bind(id, pid, c.id, body.booking_id || null, clip(body.body, 20000)).run();
    return json({ ok: true, id });
  }
  if ((r = sub.match(/^\/notes\/([\w-]+)$/)) && m === 'DELETE') {
    await DB.prepare('DELETE FROM notes WHERE pid=? AND id=?').bind(pid, r[1]).run();
    return json({ ok: true });
  }

  // ── files (R2)
  if (sub === '/files' && m === 'POST') {
    const form = await req.formData();
    const file = form.get('file');
    const clientId = String(form.get('client_id') || '');
    if (!file || typeof file === 'string') return bad('Choose a file');
    if (file.size > 50 * 1024 * 1024) return bad('Files up to 50 MB for now');
    if (clientId && !(await DB.prepare('SELECT id FROM clients WHERE pid=? AND id=?').bind(pid, clientId).first())) return bad('Unknown client');
    const id = uid('fl');
    const key = `${pid}/files/${id}/${file.name.replace(/[^\w.\- ]+/g, '_').slice(0, 120)}`;
    await env.FILES.put(key, file.stream(), { httpMetadata: { contentType: file.type || 'application/octet-stream' } });
    await DB.prepare('INSERT INTO files (id, pid, client_id, r2_key, name, type, size) VALUES (?,?,?,?,?,?,?)').bind(id, pid, clientId || null, key, file.name.slice(0, 200), file.type || '', file.size).run();
    return json({ ok: true, id });
  }
  if ((r = sub.match(/^\/files\/([\w-]+)$/))) {
    const f = await DB.prepare('SELECT * FROM files WHERE pid=? AND id=?').bind(pid, r[1]).first();
    if (!f) return bad('Not found', 404);
    if (m === 'GET') {
      const obj = await env.FILES.get(f.r2_key);
      if (!obj) return bad('Not found', 404);
      return new Response(obj.body, { headers: { 'content-type': f.type || 'application/octet-stream', 'content-disposition': `inline; filename="${f.name.replace(/"/g, '')}"`, 'cache-control': 'private, no-store' } });
    }
    if (m === 'DELETE') {
      await env.FILES.delete(f.r2_key);
      await DB.prepare('DELETE FROM files WHERE id=?').bind(f.id).run();
      return json({ ok: true });
    }
  }
  if ((r = sub.match(/^\/signature\/([\w-]+)$/)) && m === 'GET') {
    const x = await DB.prepare('SELECT signature_key FROM form_responses WHERE pid=? AND id=?').bind(pid, r[1]).first();
    const obj = x?.signature_key && await env.FILES.get(x.signature_key);
    if (!obj) return bad('Not found', 404);
    return new Response(obj.body, { headers: { 'content-type': 'image/png', 'cache-control': 'private, no-store' } });
  }

  // ── hours
  if (sub === '/hours' && m === 'GET') {
    const [a, o] = await DB.batch([
      DB.prepare('SELECT weekday, start_min, end_min FROM availability WHERE pid=? ORDER BY weekday, start_min').bind(pid),
      DB.prepare('SELECT id, date_from, date_to, note FROM time_off WHERE pid=? AND date_to >= date(\'now\', \'-1 day\') ORDER BY date_from').bind(pid),
    ]);
    return json({ hours: a.results, time_off: o.results, timezone: p.timezone });
  }
  if (sub === '/hours' && m === 'PUT') {
    const hours = (Array.isArray(body.hours) ? body.hours : []).filter(h => h.weekday >= 0 && h.weekday <= 6 && h.start_min >= 0 && h.end_min <= 1440 && h.end_min > h.start_min).slice(0, 50);
    const off = (Array.isArray(body.time_off) ? body.time_off : []).filter(o => /^\d{4}-\d{2}-\d{2}$/.test(o.date_from) && /^\d{4}-\d{2}-\d{2}$/.test(o.date_to) && o.date_to >= o.date_from).slice(0, 100);
    await DB.batch([
      DB.prepare('DELETE FROM availability WHERE pid=?').bind(pid),
      DB.prepare('DELETE FROM time_off WHERE pid=?').bind(pid),
      ...hours.map(h => DB.prepare('INSERT INTO availability (pid, weekday, start_min, end_min) VALUES (?,?,?,?)').bind(pid, h.weekday | 0, h.start_min | 0, h.end_min | 0)),
      ...off.map(o => DB.prepare('INSERT INTO time_off (pid, date_from, date_to, note) VALUES (?,?,?,?)').bind(pid, o.date_from, o.date_to, clip(o.note, 200))),
    ]);
    return json({ ok: true });
  }

  // ── offerings
  if (sub === '/services' && m === 'GET') {
    const rows = (await DB.prepare('SELECT * FROM services WHERE pid=? ORDER BY sort, name').bind(pid).all()).results;
    return json({ services: rows.map(s => ({ ...s, modes: J(s.modes, []), forms: J(s.forms, []) })) });
  }
  if ((r = sub.match(/^\/services(?:\/([\w-]+))?$/)) && (m === 'PUT' || m === 'POST')) {
    const id = m === 'POST' ? uid('svc') : r[1];
    const slug = clip(body.slug || body.name, 60).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (!slug || !clip(body.name)) return bad('Give it a name');
    const vals = [slug, clip(body.name, 120), clip(body.kicker, 80), clip(body.blurb, 1000), Math.max(10, body.minutes | 0), Math.max(0, body.buffer_min | 0),
      clip(body.price_label, 60), JSON.stringify((body.modes || []).map(x => clip(x, 80)).filter(Boolean)), clip(body.pay_link, 500),
      JSON.stringify((body.forms || []).map(x => clip(x, 60)).filter(Boolean)), Math.min(2, Math.max(1, body.people | 0)), body.active ? 1 : 0, body.sort | 0];
    if (m === 'POST') await DB.prepare(`INSERT INTO services (slug, name, kicker, blurb, minutes, buffer_min, price_label, modes, pay_link, forms, people, active, sort, id, pid) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(...vals, id, pid).run();
    else await DB.prepare(`UPDATE services SET slug=?, name=?, kicker=?, blurb=?, minutes=?, buffer_min=?, price_label=?, modes=?, pay_link=?, forms=?, people=?, active=?, sort=? WHERE id=? AND pid=?`).bind(...vals, id, pid).run();
    return json({ ok: true, id });
  }

  // ── forms
  if (sub === '/forms' && m === 'GET') {
    const rows = (await DB.prepare(`SELECT f.*, (SELECT COUNT(*) FROM form_responses r WHERE r.form_id=f.id) responses FROM forms f WHERE f.pid=? ORDER BY f.active DESC, f.kind, f.title`).bind(pid).all()).results;
    return json({ forms: rows.map(f => ({ ...f, fields: J(f.fields, []) })) });
  }
  if ((r = sub.match(/^\/forms(?:\/([\w-]+))?$/)) && (m === 'PUT' || m === 'POST')) {
    const fields = Array.isArray(body.fields) ? body.fields.slice(0, 80).map(f => ({
      k: clip(f.k, 60).replace(/[^\w]/g, '_') || 'q' + randId(3), label: clip(f.label, 300), type: clip(f.type, 20) || 'text',
      ...(f.req ? { req: true } : {}), ...(f.help ? { help: clip(f.help, 300) } : {}), ...(f.for2 ? { for2: true } : {}),
      ...(f.section ? { section: clip(f.section, 100) } : {}), ...(Array.isArray(f.opts) ? { opts: f.opts.map(o => clip(o, 120)).filter(Boolean) } : {}),
    })) : [];
    const slug = clip(body.slug || body.title, 60).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (!slug || !clip(body.title)) return bad('Give it a title');
    if (m === 'POST') {
      const id = uid('frm');
      await DB.prepare('INSERT INTO forms (id, pid, slug, title, kind, intro, fields, agreement, active) VALUES (?,?,?,?,?,?,?,?,?)')
        .bind(id, pid, slug, clip(body.title, 200), body.kind === 'consent' ? 'consent' : 'intake', clip(body.intro, 1000), JSON.stringify(fields), clip(body.agreement, 20000), body.active ? 1 : 0).run();
      return json({ ok: true, id });
    }
    const f = await DB.prepare('SELECT * FROM forms WHERE pid=? AND id=?').bind(pid, r[1]).first();
    if (!f) return bad('Not found', 404);
    // Changing the wording of an agreement or its questions starts a new version, so past signatures keep theirs.
    const changed = f.agreement !== clip(body.agreement, 20000) || f.fields !== JSON.stringify(fields);
    await DB.prepare(`UPDATE forms SET slug=?, title=?, kind=?, intro=?, fields=?, agreement=?, active=?, version=version+?, updated_at=datetime('now') WHERE id=?`)
      .bind(slug, clip(body.title, 200), body.kind === 'consent' ? 'consent' : 'intake', clip(body.intro, 1000), JSON.stringify(fields), clip(body.agreement, 20000), body.active ? 1 : 0, changed ? 1 : 0, f.id).run();
    return json({ ok: true });
  }

  // ── members (paid and gifted)
  if (sub === '/members' && m === 'GET') {
    const rows = (await DB.prepare(`SELECT m.id, m.token, m.name, m.email, m.status, m.kind, m.note, m.created_at,
      (SELECT COUNT(*) FROM circle c WHERE c.member_id=m.id) people FROM members m WHERE m.pid=? AND m.status<>'pending' ORDER BY m.created_at DESC`).bind(pid).all()).results;
    return json({ members: rows.map(r => ({ ...r, link: `${url.origin}/#m=${r.token}` })) });
  }
  if (sub === '/members' && m === 'POST') {
    const id = uid('mb'), token = randId(24);
    await DB.prepare("INSERT INTO members (id, pid, token, name, email, status, kind, note) VALUES (?,?,?,?,?,'active','gift',?)")
      .bind(id, pid, token, clip(body.name, 80), clip(body.email, 200).toLowerCase(), clip(body.note, 300)).run();
    return json({ id, link: `${url.origin}/#m=${token}` });
  }
  if ((r = sub.match(/^\/members\/(mb_[\w-]+)$/)) && m === 'PATCH') {
    const st = body.status === 'active' ? 'active' : 'ended';
    await DB.prepare("UPDATE members SET status=?, updated_at=datetime('now') WHERE id=? AND pid=?").bind(st, r[1], pid).run();
    return json({ ok: true });
  }

  // ── settings + calendar feed
  if (sub === '/settings' && m === 'PUT') {
    const s = { ...p.settings };
    for (const k of ['notice_hours', 'horizon_days', 'slot_step', 'cancel_hours']) if (body[k] !== undefined) s[k] = Math.max(0, Math.min(400, body[k] | 0));
    for (const k of ['location', 'online_note']) if (typeof body[k] === 'string') s[k] = clip(body[k], 300);
    for (const k of ['member_link', 'member_portal', 'phoenix_link']) if (typeof body[k] === 'string') s[k] = /^https:\/\//.test(body[k].trim()) ? clip(body[k], 300) : '';
    const tz = typeof body.timezone === 'string' && body.timezone ? body.timezone : p.timezone;
    try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); } catch { return bad('Unknown timezone'); }
    await DB.prepare('UPDATE practitioners SET settings=?, timezone=?, name=?, email=? WHERE pid=?').bind(JSON.stringify(s), tz, clip(body.name || p.name, 100), clip(body.email ?? p.email, 200), pid).run();
    return json({ ok: true });
  }
  if (sub === '/feed' && m === 'GET') {
    const t = await sign(env, pid, 'feed', 'calendar');
    return json({ url: `${url.origin}/api/feed/${pid}/${t}.ics` });
  }
  return bad('Not found', 404);
}

// ───────────────────────── calendar files ─────────────────────────

const icsEsc = s => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, m => '\\' + m);
const icsTime = iso => iso.replace(/[-:]/g, '').replace(/\.\d{3}/, '');
function fold(line) { const out = []; while (line.length > 74) { out.push(line.slice(0, 74)); line = ' ' + line.slice(74); } out.push(line); return out.join('\r\n'); }

function ics(p, bookings, { forClient = false, origin = '' } = {}) {
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//come.to.gather//booking//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${icsEsc(forClient ? p.name : p.name + ' · bookings')}`];
  for (const b of bookings) {
    const title = forClient ? `${b.service_name} with ${p.name}` : `${b.service_name} · ${b.client_name || ''}${b.paid ? '' : ' (unpaid)'}`;
    const desc = forClient
      ? [b.mode, b.mode && /online/i.test(b.mode) ? p.settings.online_note : '', origin ? `Your booking: ${origin}/manage/?t=${b.token}` : ''].filter(Boolean).join('\n')
      : [b.mode, b.client_email, b.client_note].filter(Boolean).join('\n');
    L.push('BEGIN:VEVENT', `UID:${b.id}@cometogather.us`, `DTSTAMP:${icsTime(new Date().toISOString())}`, `DTSTART:${icsTime(b.start_utc)}`, `DTEND:${icsTime(b.end_utc)}`,
      fold(`SUMMARY:${icsEsc(title)}`), fold(`DESCRIPTION:${icsEsc(desc)}`),
      ...(b.mode && !/online/i.test(b.mode) && p.settings.location ? [fold(`LOCATION:${icsEsc(p.settings.location)}`)] : []),
      `STATUS:${b.status === 'cancelled' ? 'CANCELLED' : 'CONFIRMED'}`, 'END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return L.join('\r\n') + '\r\n';
}
const icsResponse = (body, name) => new Response(body, { headers: { 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'no-store' } });

async function calendarFeed(env, p) {
  const since = new Date(Date.now() - 60 * 86400e3).toISOString();
  const rows = (await env.DB.prepare(`SELECT b.*, c.name client_name, c.email client_email, s.name service_name FROM bookings b
    JOIN clients c ON c.id=b.client_id JOIN services s ON s.id=b.service_id WHERE b.pid=? AND b.start_utc>=? AND b.status<>'cancelled' ORDER BY b.start_utc`).bind(p.pid, since).all()).results;
  return new Response(ics(p, rows), { headers: { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'no-store' } });
}

// ───────────────────────── members + Your Circle ─────────────────────────
// A member is one private token (the link /#m=<token>). Paying through the $7
// Stripe Payment Link turns it on; cancelling in Stripe turns it off.
const TOKEN = /^[A-Za-z0-9_-]{16,64}$/;
const CIRCLE_MAX = 60;

function cleanBirth(b) {
  if (!b || typeof b !== 'object') return null;
  const date = String(b.date || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const noTime = !!b.noTime;
  const time = noTime ? '' : String(b.time || '');
  if (!noTime && !/^\d{2}:\d{2}$/.test(time)) return null;
  const pl = b.place || {};
  const lat = Number(pl.lat), lon = Number(pl.lon), tz = String(pl.tz || '');
  if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); } catch { return null; }
  return { name: clip(b.name, 80), date, time, noTime, place: { label: clip(pl.label, 160), lat, lon, tz } };
}

const memberView = (mb) => ({
  active: mb.status === 'active', status: mb.status, kind: mb.kind, name: mb.name,
  email: mb.email ? mb.email.replace(/^(.).*?(@.*)$/, '$1•••$2') : '',
  birth: J(mb.birth, null),
});
const circleView = (r) => ({ id: r.id, name: r.name, relation: r.relation, birth: J(r.birth, null) });

async function memberApi(req, env, url, p, sub, m, ip) {
  const body = m === 'GET' || m === 'DELETE' ? {} : await req.json().catch(() => ({}));

  // Start joining: make a pending member and hand back the Stripe link with our reference on it.
  if (sub === '/start' && m === 'POST') {
    const link = p.settings.member_link || env.MEMBER_LINK || '';
    if (!link) return bad('Membership opens soon. Please check back.', 503);
    await env.DB.prepare("DELETE FROM members WHERE pid=? AND status='pending' AND created_at < datetime('now','-3 days')").bind(p.pid).run();
    const id = uid('mb'), token = randId(24);
    const birth = cleanBirth(body.birth);
    await env.DB.prepare('INSERT INTO members (id, pid, token, name, birth) VALUES (?,?,?,?,?)')
      .bind(id, p.pid, token, clip(body.name || birth?.name, 80), birth ? JSON.stringify(birth) : '').run();
    const u = new URL(link);
    u.searchParams.set('client_reference_id', id);
    const email = clip(body.email, 200).toLowerCase();
    if (EMAIL.test(email)) u.searchParams.set('prefilled_email', email);
    return json({ token, pay_url: u.toString() });
  }

  const tm = sub.match(/^\/([A-Za-z0-9_-]{16,64})(\/.*)?$/);
  if (!tm || !TOKEN.test(tm[1])) return bad('Not found', 404);
  const mb = await env.DB.prepare('SELECT * FROM members WHERE pid=? AND token=?').bind(p.pid, tm[1]).first();
  if (!mb) return json({ active: false, status: 'unknown' });
  const rest = tm[2] || '';

  if (rest === '' && m === 'GET') return json({ ...memberView(mb), portal: p.settings.member_portal || env.MEMBER_PORTAL || '' });
  if (rest === '/birth' && m === 'PUT') {
    const b = cleanBirth(body);
    if (!b) return bad('Those birth details did not look complete.');
    await env.DB.prepare("UPDATE members SET birth=?, name=CASE WHEN name='' THEN ? ELSE name END, updated_at=datetime('now') WHERE id=?").bind(JSON.stringify(b), b.name, mb.id).run();
    return json({ ok: true });
  }
  if (rest === '/name' && m === 'PUT') {
    await env.DB.prepare("UPDATE members SET name=?, updated_at=datetime('now') WHERE id=?").bind(clip(body.name, 80), mb.id).run();
    return json({ ok: true });
  }

  // Everything below is Your Circle, for active members only.
  if (!rest.startsWith('/circle')) return bad('Not found', 404);
  if (mb.status !== 'active') return bad('Your Circle is part of the membership.', 402);
  if (rest === '/circle' && m === 'GET') {
    const rows = (await env.DB.prepare('SELECT * FROM circle WHERE member_id=? ORDER BY sort, created_at').bind(mb.id).all()).results;
    return json({ people: rows.map(circleView) });
  }
  if (rest === '/circle' && m === 'POST') {
    const n = await env.DB.prepare('SELECT COUNT(*) n FROM circle WHERE member_id=?').bind(mb.id).first();
    if (n.n >= CIRCLE_MAX) return bad(`Your Circle holds up to ${CIRCLE_MAX} people.`);
    const b = cleanBirth(body.birth), name = clip(body.name, 80);
    if (!name) return bad('Please add their name.');
    if (!b) return bad('Please add their birth date, city, and a time (or check that you don\'t know it).');
    const id = uid('cp');
    await env.DB.prepare('INSERT INTO circle (id, pid, member_id, name, relation, birth, sort) VALUES (?,?,?,?,?,?,?)')
      .bind(id, p.pid, mb.id, name, clip(body.relation, 40), JSON.stringify(b), n.n).run();
    return json({ person: { id, name, relation: clip(body.relation, 40), birth: b } });
  }
  const cm = rest.match(/^\/circle\/(cp_[\w-]+)$/);
  if (cm) {
    const row = await env.DB.prepare('SELECT * FROM circle WHERE id=? AND member_id=?').bind(cm[1], mb.id).first();
    if (!row) return bad('Not found', 404);
    if (m === 'DELETE') { await env.DB.prepare('DELETE FROM circle WHERE id=?').bind(row.id).run(); return json({ ok: true }); }
    if (m === 'PUT') {
      const b = body.birth ? cleanBirth(body.birth) : J(row.birth, null);
      if (!b) return bad('Those birth details did not look complete.');
      await env.DB.prepare('UPDATE circle SET name=?, relation=?, birth=? WHERE id=?')
        .bind(clip(body.name ?? row.name, 80) || row.name, clip(body.relation ?? row.relation, 40), JSON.stringify(b), row.id).run();
      return json({ ok: true });
    }
  }
  return bad('Not found', 404);
}

// ───────────────────────── Stripe ─────────────────────────
// In Stripe: Developers › Webhooks › add endpoint https://<app>/api/stripe/webhook,
// event checkout.session.completed (and async_payment_succeeded). Save its signing
// secret as the STRIPE_WEBHOOK_SECRET secret on this Worker.
async function stripeWebhook(req, env) {
  const secret = env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return bad('Not configured', 503);
  const raw = await req.text();
  const head = req.headers.get('stripe-signature') || '';
  const parts = Object.fromEntries(head.split(',').map(kv => kv.split('=')).filter(x => x.length === 2).map(([k, v]) => [k, k === 'v1' ? undefined : v]));
  const sigs = head.split(',').filter(x => x.startsWith('v1=')).map(x => x.slice(3));
  const t = Number(parts.t);
  if (!t || !sigs.length || Math.abs(Date.now() / 1000 - t) > 600) return bad('Bad signature', 400);
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = [...new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`${t}.${raw}`)))].map(b => b.toString(16).padStart(2, '0')).join('');
  if (!sigs.some(s => safeEq(s, mac))) return bad('Bad signature', 400);
  const evt = J(raw, {});
  const obj = evt.data?.object || {};
  const okEvent = evt.type === 'checkout.session.async_payment_succeeded' || (evt.type === 'checkout.session.completed' && obj.payment_status === 'paid');
  const ref = String(obj.client_reference_id || '');
  if (okEvent && /^bk_[\w-]+$/.test(ref)) {
    await env.DB.prepare('UPDATE bookings SET paid=1, paid_ref=? WHERE id=?').bind(String(obj.id || '').slice(0, 100), ref).run();
  }
  // $7 membership: the Payment Link carries client_reference_id=mb_…
  if (evt.type === 'checkout.session.completed' && /^mb_[\w-]+$/.test(ref) && (obj.payment_status === 'paid' || obj.payment_status === 'no_payment_required')) {
    const d = obj.customer_details || {};
    await env.DB.prepare(`UPDATE members SET status='active', email=CASE WHEN ?<>'' THEN ? ELSE email END,
      name=CASE WHEN name='' THEN ? ELSE name END, stripe_customer=?, stripe_subscription=?, updated_at=datetime('now') WHERE id=?`)
      .bind(clip(d.email, 200).toLowerCase(), clip(d.email, 200).toLowerCase(), clip(d.name, 80), String(obj.customer || ''), String(obj.subscription || ''), ref).run();
  }
  // Cancelled, unpaid or back on: follow the subscription.
  if (evt.type === 'customer.subscription.deleted' || evt.type === 'customer.subscription.updated') {
    const st = evt.type === 'customer.subscription.deleted' ? 'canceled' : String(obj.status || '');
    const on = ['active', 'trialing', 'past_due'].includes(st);
    const off = ['canceled', 'unpaid', 'incomplete_expired', 'paused'].includes(st);
    if ((on || off) && obj.id) {
      await env.DB.prepare(`UPDATE members SET status=?, updated_at=datetime('now') WHERE stripe_subscription=? AND kind='member' AND status<>'pending'`)
        .bind(on ? 'active' : 'ended', String(obj.id)).run();
    }
  }
  return json({ received: true });
}
