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

## The sheet and the welcome email

Both live in the "ZeroToAct Onboarding" Apps Script project. Its `doPost`
appends the row and sends the welcome email in the same request.

The welcome email used to work by polling Gmail for unread Formspree
notifications and replying to whatever address was in the Reply-To header.
That broke the moment Formspree stopped sending, and it broke silently. It is
now driven by the signup itself, so there is no polling trigger, no unread
state to get out of step, and no third party between a signup and its welcome.

Re-deploy the Apps Script after any edit, or the URL serves the old version.
Changing the Version dropdown to "New version" is the step that actually
publishes the code; pressing Deploy without it republishes the old snapshot.

Values are escaped before they reach the sheet, in `forSheet`. Sheets
evaluates any cell opening with `= + - @`, which stripped the country code off
every phone number and let a public form write live formulas into the
spreadsheet. That escaping lives in this repo rather than in the Apps Script
so it is covered by tests.

Only `community` signups get the welcome email, which is what the Formspree
version did: its Gmail query filtered on "New submission from community".

## What arrives

`intent` is `brief` (Weekly Signal), `community` or `summit`. Only `community`
carries name, phone and description; the other two are email only, which is
what the form asks for.

## If signups stop again

Vercel → the project → Logs, and filter for `signup`. Every submission is
logged before any delivery is attempted, so the data is there even when a
destination is down. `signup delivery failed` names which one and why.
