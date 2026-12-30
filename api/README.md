# Signup handling

The join form on every page posts JSON to `/api/subscribe`, which is
`api/subscribe.js`, a Vercel Node function. It writes the signup to a Google
Sheet, emails a notification, and logs it. It replaced Formspree in December
2026.

The function returns 200 only if at least one destination accepted the
signup. If none did, it returns 502 and the visitor sees an error and can try
again. It will not show anyone "You're on the list" over a signup that nothing
is holding.

## Set these before deploying

Vercel project → Settings → Environment Variables. **Set them first.** With
none of them set the function has nowhere to put a signup, so it answers 502
and the form is down until they exist.

| Variable | What it is |
|---|---|
| `SHEET_WEBHOOK_URL` | Apps Script web app URL. The durable record. |
| `RESEND_API_KEY` | Resend API key, for the notification email. |
| `NOTIFY_TO` | Where notifications go. |
| `NOTIFY_FROM` | A sender on a domain verified in Resend. |

Either destination works on its own. Configure one and the other is skipped
with a warning in the log; configure both and a failure on one still records
the signup.

## The sheet

Create a sheet with a header row: `receivedAt, intent, email, name, phone,
description`. Then Extensions → Apps Script, paste this, Deploy → New
deployment → Web app, execute as yourself, access "Anyone". Copy the web app
URL into `SHEET_WEBHOOK_URL`.

```js
function doPost(e) {
  var d = JSON.parse(e.postData.contents);
  SpreadsheetApp.getActiveSheet().appendRow([
    d.receivedAt || new Date().toISOString(),
    d.intent || '', d.email || '', d.name || '', d.phone || '', d.description || ''
  ]);
  return ContentService.createTextOutput(JSON.stringify({ ok: true }))
    .setMimeType(ContentService.MimeType.JSON);
}
```

Re-deploy the Apps Script after any edit, or the URL serves the old version.

## What arrives

`intent` is `brief` (Weekly Signal), `community` or `summit`. Only `community`
carries name, phone and description; the other two are email only, which is
what the form asks for.

## If signups stop again

Vercel → the project → Logs, and filter for `signup`. Every submission is
logged before any delivery is attempted, so the data is there even when a
destination is down. `signup delivery failed` names which one and why.
