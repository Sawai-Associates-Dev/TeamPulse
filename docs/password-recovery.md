# Password recovery and notification review

## What changed

Password recovery uses three steps: request an email code, verify the code, then set a new password. The 6-digit OTP expires in five minutes and has a five-incorrect-attempt limit. Resend is available after 60 seconds; creating a new code invalidates every earlier OTP and unspent reset authorization. The subsequent password form receives a short-lived, single-use authorization only after backend OTP verification.

`requestPasswordReset` returns the same acknowledgement for existing, unknown, disabled, unprovisioned, throttled and mail-failure cases. It applies a 2.5-second response floor, a 60-second per-normalized-email resend cooldown, five requests per email per hour and twenty requests overall per fifteen minutes. OTP verification also has a 2.5-second response floor and global/per-email rate limits, in addition to the five attempts per issued code. Password submissions are limited to fifty per fifteen minutes overall. MailApp and Sheets network latency is not constant-time.

The backend uses the owner-generated 256-bit `PASSWORD_RESET_SECRET` with Utilities HMAC-SHA256 to produce OTPs and reset authorizations. A lock-protected monotonic counter plus nonce provides unique HMAC inputs. Only keyed HMAC hashes of the OTP and reset authorization are stored; neither plaintext is written to Sheets, returned in the request response (OTP), or logged. The `passwordResets` sheet also binds each challenge to the current credential and email hashes. Password reset uses the existing bcrypt cost-12 hashing and 12-character / 72-UTF-8-byte policy, consumes authorization before changing credentials, revokes all existing sessions, and does not sign the user in. Fixed-text logs avoid recording email content, OTP, authorization, password or mail exception details.

Reset emails use the approved pink MailTest HTML design and the subject `TeamPulse - Password Reset OTP`. The sender display name is `TeamPulse | Sawai Associates`; Apps Script MailApp sends as the account that owns/runs the deployment. Authorize and deploy it using the official sender account `teampulse7875@gmail.com` to send from that address. No live emails are sent by local tests.

## Required configuration

Set these only in Apps Script Project Settings > Script Properties:

| Property | Purpose |
| --- | --- |
| `PASSWORD_RESET_SECRET` | 64 lowercase hex characters generated with a cryptographic random generator. Keep private; never put in React, Git or an email. |
| `SPREADSHEET_ID` | Required existing backing workbook; preserve its current value. The backend refuses to open a workbook if this property is absent; there is no hard-coded fallback. |
| `REPORT_EOD_TIME` | IST EOD as `HH:mm`; defaults to `18:30`. |
| `REPORT_REMINDER_MINUTES` | Integer 5-180 minutes before EOD on the same IST day; defaults to 30. |
| `PUNCH_IN_TIME` / `PUNCH_OUT_TIME` | IST shift start/end; defaults to `09:30` / `18:30`. |

Generate the secret on a trusted local computer, then paste the result directly into Script Properties:

```powershell
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
```

`PASSWORD_RESET_COUNTER`, `RESET_REQUEST_GLOBAL`, `RESET_VERIFY_GLOBAL`, `RESET_SUBMIT_GLOBAL`, and hashed `RESET_EMAIL_*` / `RESET_VERIFY_EMAIL_*` properties are maintained by the backend. Do not reset the counter during normal operations. No email credentials or additional React environment variables are needed. MailApp uses the deployment owner's authorization and account identity.

## Migration and Apps Script deployment (manual)

1. Run `npm test` and `npm run build` locally. This creates the packaged files under `deployment/`; it does not publish or send email.
2. In the existing Apps Script project, replace its combined `Code.gs`, `Index.html`, and manifest using `deployment/Code.gs`, `deployment/Index.html`, and `deployment/appsscript.json`. `deployment/Code.gs` bundles `Bcrypt.gs`, `Code.gs`, and `Auth.gs`. Keep the existing project, properties, workbook and deployment identity.
3. Keep the existing `PASSWORD_RESET_SECRET` or create a 32-byte cryptographically random secret if none exists. Confirm `SPREADSHEET_ID` and deploy/execute as `teampulse7875@gmail.com`. Do not add a sender password or expose the secret to the frontend.
4. Run `preparePasswordRecovery_()` from the Apps Script editor as the owner. It validates the secret and additively creates the recovery sheet or appends missing OTP columns to the existing `passwordResets` header; it preserves existing sheet rows, employee data and credentials. **Do not rerun initial-admin `setup()` for this upgrade.**
5. Confirm the manifest retains every scope from the supplied backup (`spreadsheets`, `script.send_mail`, `script.external_request`, and `userinfo.email`) plus `script.scriptapp` for notification triggers. Authorize the MailApp scope as the official sender account.
6. Manually create a new version of the existing web-app deployment. Preserve its access setting and execute-as-owner configuration. Updating source alone does not update the `/exec` deployment.

Google quotas vary by account and can change. OTP requests check `MailApp.getRemainingDailyQuota()`; delivery/quota failure invalidates the unsent OTP and retains the generic acknowledgement. Users can retry after the cooldown; an administrator can inspect fixed-text execution-log failures if no email arrives. Confirmation-email failure does not undo a password change. See [MailApp](https://developers.google.com/apps-script/reference/mail/mail-app), [quotas](https://developers.google.com/apps-script/guides/services/quotas), and [Utilities HMAC-SHA256](https://developers.google.com/apps-script/reference/utilities/utilities#computeHmacSha256Signature(String,String,Charset)).

The app also retains the role-scoped Leave Report and its overlap-date filters/CSV export. Sessions use the existing 15-minute idle timeout and 8-hour absolute lifetime; the browser sends `sessionActivity` only after recent user interaction while the tab is visible. Session upgrades do not require a Sheet migration.

## Vercel deployment (manual)

Preserve the server-only `APPS_SCRIPT_URL` environment variable pointing at the updated existing `/exec` deployment. No backend secret goes into `VITE_*` variables. Deploy the updated frontend normally; the existing `/reset-password` rewrite remains available and now opens the OTP request screen. No new Vercel secret or rewrite is required. Do not deploy from this implementation task.

## Manual validation after deployment

1. Use a test account and request a code. Confirm the branded email subject, sender name, 6-digit code and 5-minute expiry notice.
2. Verify an incorrect code five times; confirm the challenge is rejected. Request a replacement after the 60-second cooldown and confirm the earlier code no longer works.
3. Verify the current code, set matching valid passwords, then sign in with the new password. Confirm the former password fails and other pre-reset sessions are signed out.
4. Confirm expired codes, expired reset authorizations, reused codes/authorizations and mismatched passwords are rejected.
5. Request a code for an unknown email and confirm the UI shows the same generic acknowledgement without email delivery.

## Notification review

Events are deduplicated at enqueue against the latest equivalent event snapshot and have deterministic event IDs; receipt IDs remain deterministic per event and recipient. All delivery/receipt writes stay under the script lock. Actor suppression removes routine self-notifications, while personal punch confirmations remain useful. Name/phone/photo-only profile edits do not queue events. Task labels distinguish assignment, reassignment, status changes and other updates. Message bodies, leave reasons, report details and punch locations are excluded from previews, including old message receipt text when serialized again. Only authorized record-open responses return the actual underlying details.

Request-local row caching returns copies and invalidates on storage writes, reducing repeated Sheets reads without sharing cached private data across requests. The inbox returns up to 50 items by default (maximum 100), with a stable timestamp/ID cursor. Unread totals and bulk read/dismiss operations apply to the full authorized visible inbox. Popup claims are limited to five per poll, separate from the displayed page; remaining claims wait when the 100-item client popup queue is full. Multiple tabs cannot claim the same receipt. Deleted and reassigned records recheck current access. Delivery failures leave source work saved; if the event queue itself cannot be written, that event has no durable retry record and a fixed-context failure is logged.

Daily reminders exclude report submissions, full-day approved leave (WFH still requires reporting), holidays, weekly offs, inactive employees and dates before joining. Resolved report reminders drop out of visible/unread results. Scheduling uses Asia/Kolkata and configurable EOD/lead time. The clock trigger operates within a time window; it is not an exact-minute guarantee.

These are **in-app notifications**, not browser/OS push. Closed tabs do not show popups; the server can queue reminders, and the app receives them on reopening. See also [notification setup](notifications.md).

## Verification

Local run on 27 November 2026: **416 tests passed**; production Vite build and combined Apps Script packaging passed. The build retains the existing large-bundle advisory.

Automated coverage includes real local HMAC/bcrypt calculations, reset expiry/reuse/replacement, cooldown/rate limits, invalid/status/email/credential binding, session revocation, mail/quota failures, additive migration, generic account continuation, and sequential/reentrant contention under a simulated script lock. Notification tests cover permissions, duplicate retries, multi-tab claims, persisted read/dismiss state, pagination/global counts, preview privacy, Sheet-read caching and reminder exclusions. React server-render smoke checks and production packaging validate the recovery UI and routes structurally.

Still requires live verification after manual deployment: Google authorization/quotas and actual email receipt/spam placement; direct Vercel links and header behavior; real simultaneous HTTP reset requests against Google's script lock; network timing for known/unknown/throttled email paths; click-through browser UX, two-tab popup behavior; trigger execution, owner identity, quota/runtime and actual IST reminder delivery. No production deployment, email send, Sheet migration, credential reset or trigger installation was performed by these local tests.
