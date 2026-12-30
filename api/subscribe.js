// Receives signups from the join form and fans them out to the places we keep
// them. Runs as a Vercel Node function; the site is otherwise static.
//
// Environment variables, set in the Vercel project:
//   SHEET_WEBHOOK_URL  Apps Script web app that appends a row. The durable record.
//   RESEND_API_KEY     Resend key, for the notification email.
//   NOTIFY_TO          Where the notification goes.
//   NOTIFY_FROM        A verified sender on the Resend domain.
//
// The rule this file exists to enforce: a signup is never reported as saved
// unless somewhere actually accepted it. Every submission is also written to
// the function log, so a destination outage costs us delivery, never the data.

const INTENTS = ['brief', 'community', 'summit'];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LIMIT = 4000; // bytes; the form cannot legitimately send more

// community asks for the full details, the other two are email only.
const needsDetails = (intent) => intent === 'community';

const clean = (v, max) => String(v == null ? '' : v).trim().slice(0, max);

function validate(body) {
  const intent = clean(body.intent, 20) || 'community';
  if (!INTENTS.includes(intent)) return { error: 'Unrecognised intent.' };

  const email = clean(body.email, 200);
  if (!EMAIL.test(email)) return { error: 'A valid email address is required.' };

  const entry = { intent, email };

  if (needsDetails(intent)) {
    entry.name = clean(body.name, 120);
    entry.phone = clean(body.phone, 40);
    entry.description = clean(body.description, 2000);
    if (!entry.name) return { error: 'Name is required.' };
    if (!entry.phone) return { error: 'Phone number is required.' };
    if (!entry.description) return { error: 'Tell us what you do.' };
  }
  return { entry };
}

// Sheets evaluates any cell that opens with = + - @, so a phone number loses
// its country code and a description can become a live formula. A leading
// apostrophe forces text and is consumed on the way in, so it never shows.
// This belongs here rather than in the Apps Script: it is the boundary where
// untrusted form input meets a spreadsheet, and it is covered by tests.
const forSheet = (v) => {
  const t = String(v == null ? '' : v);
  return /^[=+\-@\t\r]/.test(t) ? `'${t}` : t;
};

async function toSheet(entry) {
  const url = process.env.SHEET_WEBHOOK_URL;
  if (!url) return { name: 'sheet', skipped: true };
  const row = { receivedAt: new Date().toISOString() };
  for (const [k, v] of Object.entries(entry)) row[k] = forSheet(v);
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(row)
  });
  if (!r.ok) throw new Error(`sheet responded ${r.status}`);

  // Apps Script answers 200 even when its own code threw, so the status alone
  // proves nothing. It reports what it managed in the body: row is the record,
  // welcome is the email to the subscriber, which can fail on its own.
  let body = {};
  try { body = await r.json(); } catch { throw new Error('sheet returned no readable result'); }
  if (!body.row) throw new Error(`sheet did not write the row: ${(body.errors || []).join('; ') || 'no reason given'}`);
  return { name: 'sheet', ok: true, welcome: !!body.welcome, errors: body.errors || [] };
}

async function toEmail(entry) {
  const key = process.env.RESEND_API_KEY;
  const to = process.env.NOTIFY_TO;
  const from = process.env.NOTIFY_FROM;
  if (!key || !to || !from) return { name: 'email', skipped: true };

  const lines = Object.entries(entry).map(([k, v]) => `${k}: ${v}`).join('\n');
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from,
      to: [to],
      reply_to: entry.email,
      subject: `New ${entry.intent} signup: ${entry.email}`,
      text: `${lines}\n\nReceived ${new Date().toISOString()}`
    })
  });
  if (!r.ok) throw new Error(`resend responded ${r.status}`);
  return { name: 'email', ok: true };
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    if (body.length > LIMIT) return res.status(413).json({ error: 'Too large.' });
    try { body = JSON.parse(body); } catch { return res.status(400).json({ error: 'Malformed request.' }); }
  }
  if (!body || typeof body !== 'object') return res.status(400).json({ error: 'Malformed request.' });

  const { entry, error } = validate(body);
  if (error) return res.status(422).json({ error });

  // Logged before anything is attempted, so the submission survives any outage.
  console.log('signup', JSON.stringify(entry));

  const results = await Promise.allSettled([toSheet(entry), toEmail(entry)]);
  const accepted = [];
  const failed = [];
  const skipped = [];
  results.forEach((r, i) => {
    const name = i === 0 ? 'sheet' : 'email';
    if (r.status === 'fulfilled' && r.value.ok) {
      accepted.push(name);
      // The row landing is what makes the signup safe; a welcome email that did
      // not go is worth knowing about but is not a lost signup.
      if (name === 'sheet' && entry.intent === 'community' && !r.value.welcome) {
        console.error('welcome email not sent', JSON.stringify({ email: entry.email, errors: r.value.errors }));
      }
    } else if (r.status === 'fulfilled' && r.value.skipped) skipped.push(name);
    else failed.push(`${name}: ${r.reason && r.reason.message}`);
  });

  if (failed.length) console.error('signup delivery failed', JSON.stringify({ email: entry.email, failed }));
  if (skipped.length) console.warn('signup destination not configured', JSON.stringify({ skipped }));

  // Nothing accepted it: tell the visitor, rather than showing a success panel
  // over a signup that no destination holds.
  if (!accepted.length) {
    console.error('signup not stored anywhere', JSON.stringify({ email: entry.email, failed, skipped }));
    return res.status(502).json({ error: 'We could not record your details. Please try again.' });
  }

  return res.status(200).json({ ok: true, stored: accepted });
};
