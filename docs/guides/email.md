# Email

Two things send mail, and they are separate.

- **Supabase Auth** sends the sign-up, reset and email-change codes and the
  security notices. The Next.js server only asks Auth to send something
  (`signUp`, `resend`, `resetPasswordForEmail`, `updateUser`), and Auth sends a
  message with a 6-digit code. Everything up to
  [Mail the app sends](#mail-the-app-sends) is about this.
- **The app** sends everything else (invitations to join a company, and a
  customer's ticket confirmation, reply notice and new link) through an outbox. See [Mail the app sends](#mail-the-app-sends).

## Files

| File                                                    | Role                                                          |
| ------------------------------------------------------- | ------------------------------------------------------------- |
| `supabase/config.jsonc` (`auth.email`)                  | Code length and expiry, resend interval, template and subject |
| `supabase/templates/confirmation.html`                  | Sign-up verification code                                     |
| `supabase/templates/recovery.html`                      | Password reset code                                           |
| `supabase/templates/email_change.html`                  | Email change code (sent to the old and the new address)       |
| `supabase/templates/password_changed_notification.html` | Notice after a password change                                |
| `supabase/templates/email_changed_notification.html`    | Notice after an email change                                  |
| `e2e/helpers/mailpit.ts`                                | Reads codes from the local mail catcher in browser tests      |

## What is sent, and when

| Email                   | Trigger                                                     | Subject                        |
| ----------------------- | ----------------------------------------------------------- | ------------------------------ |
| Verification code       | sign-up; sign-in with an unverified address; "resend"       | Verify your email              |
| Password reset code     | forgot password                                             | Reset your password            |
| Email change code (two) | change email: one to the current and one to the new address | Confirm your email change      |
| Password changed notice | password changed or reset                                   | Your password was changed      |
| Email changed notice    | email change completed                                      | Your email address was changed |

Codes are 6 digits and valid for 300 seconds. A new code can be requested once
per 60 seconds per address, and Supabase also caps the number of emails sent
(`auth.rate_limit.email_sent`). Every code template must print `{{ .Token }}`:
the app asks for codes, not links. The notification templates use `{{ .Email }}`
and `{{ .OldEmail }}`.

Security messages always go out.

## Local development

`supabase start` runs a mail catcher (Mailpit). Every message from Auth arrives
at <http://localhost:54324> and nothing leaves your machine. The e2e helper
reads the same instance through its API (`MAILPIT_URL`, default
`http://127.0.0.1:54324`).

After editing a template or `config.jsonc`, restart the stack:
`pnpm supabase:stop && pnpm supabase:start`.

## Hosted project

The hosted project does **not** read `supabase/templates` or `config.jsonc`.
Set the same things in the Supabase dashboard (Authentication):

- paste the five templates and set the subjects;
- keep the code templates on `{{ .Token }}`, code length 6, expiry 300 s;
- turn on "Confirm email", "Secure email change" and "Secure password change",
  and "Require current password when updating password";
- configure **custom SMTP**. The built-in sender is for testing only and is
  heavily limited. Use a provider with SPF, DKIM and DMARC set up for your
  sending domain.

Brevo's relay works for this: host `smtp-relay.brevo.com`, port 587, the Brevo
login as username and an SMTP key as the password. See
[Hosting on Vercel, Supabase and Brevo](../operations/deployment.md#hosting-on-vercel-supabase-and-brevo)
for the sender address and limits.

These dashboard settings are on the [hosted-project checklist](../operations/deployment.md#check-on-a-hosted-project);
none of them has been verified against a real project.

## Add or change an email

1. Edit the HTML in `supabase/templates/`. Keep it self-contained (inline
   styles, no remote images you do not control). Follow the look of the other
   templates (see [Theming](theming.md#email)), and keep `{{ .Token }}` alone
   inside its element: the browser tests read the code from there.
2. Reference it from `auth.email.template` (or `auth.email.notification`) in
   `config.jsonc`, with a subject.
3. Restart the local stack and trigger the flow; open the message in Mailpit.
4. Mirror it in the hosted dashboard.

Supabase Auth only sends its own message types. Other mail goes through the
outbox, below. Do not log addresses or message bodies.

## Production checklist

- Custom SMTP with SPF, DKIM and DMARC for the sending domain.
- The five templates and subjects match `supabase/templates`.
- Codes are 6 digits and expire in 300 s; confirmation, secure email change and
  secure password change are on.
- Watch the Auth logs in the dashboard for delivery errors after each change.
- For the app's mail: `EMAIL_FROM_ADDRESS` is a verified Brevo sender,
  `BREVO_API_KEY` is set, and `net._http_response` shows 200 for the minute job.

## Mail the app sends

A change that causes a mail (an invitation, a ticket, a reply) writes a row to `app.outbound_emails`
in the same transaction, so there is never a change without its mail or a mail
without its change. Sending happens afterwards, in `src/features/email`:

1. `claimDueEmails` calls `private.claim_due_emails`, which hands out mail that is
   due and moves `next_attempt_at` forward by 2^attempts minutes. See
   [Database security](../architecture/database-security.md#mail) for the lease,
   the retry limit and the caps (50 per company, 200 per rolling 24 hours, which
   leave room in Brevo's 300 a day for sign-in mail).
2. `renderEmail` turns each row into a message. Each has plain text and HTML
   (`server/layout.ts`) made from the same fixed words; the values in
   it are the company name, which the database refuses to store with a link in
   it, a ticket number, a link token the database made, and addresses the app
   owns. A reply mail does not quote the reply or name its author, so neither
   the ticket form nor a reply can be used to mail a stranger chosen text.
3. `sendEmail` posts it: to Brevo's `POST /v3/smtp/email` (`api-key` header, `htmlContent`
   and `textContent`) when `BREVO_API_KEY` is set, otherwise to the local Mailpit's
   `POST /api/v1/send`. A request has 10 seconds.
   Mail about an invitation that was accepted, revoked or has run out is not sent:
   `claim_due_emails` closes it as failed with `invitation closed`.
4. `mark_email_sent`, or `mark_email_failed` with the provider's status and error
   code (never its message, which can quote the address).

**The ticket confirmation** carries a private link, `/ticket/<token>`. The token
is made inside `claim_due_emails`, in the same call that hands the mail out, and
exists nowhere else: the database keeps only its SHA-256. A retried mail therefore
carries a new link, and the earlier one stays valid until it expires (30 days).
A fourth confirmation to the same address within an hour is refused when the
ticket is submitted, whichever company it is for.

**A reply** is queued by a trigger on `messages`, so any public reply written by
staff has its mail and a private note never does. The mail goes to the address the
ticket has and carries only a link made when the mail is handed out, like the
confirmation's; the reply is read on the ticket page. Both mails say the link lets the customer read and reply. A reply is not throttled per address the way the form is:
whoever writes it is signed in, and the per-company and daily caps still apply.
An agent who replies on a ticket whose customer mistyped the address writes to
whoever owns that address; nothing here can tell, because customers never verify
their address.

**A new link** is queued when a customer whose link has expired or was revoked asks
for one on the ticket page. The mail goes to the address the ticket has, never to
one the visitor gives, and carries fixed text and a link made when the mail is
handed out. A ticket gets at most three of these an hour. A mail that is still
waiting when an agent revokes the ticket's links is not cancelled: the link it
carries is made when it is handed out, so it works.

**Right away.** The actions that create an invitation or a ticket, or send a public reply, call `deliverDueEmails()`
in `after()`, so the mail leaves once the response has gone out, without waiting
for the minute job.

**Every minute.** The database calls `POST /api/jobs/scheduled` once a minute
(`pg_cron` and `pg_net`, see
[Scheduled work](../operations/deployment.md#scheduled-work)), and the route runs
the same delivery. That is what retries mail that failed and sends mail whose
request ended before it could. It only does anything on a hosted project that
has the two Vault secrets; locally, trigger it yourself:

```bash
curl -X POST -H "Authorization: Bearer $JOB_SECRET" http://localhost:3000/api/jobs/scheduled
```

It answers with the counts: `{"emails":{"claimed":1,"sent":1,"failed":0},"targets":{"notified":0},"viewers":{"removed":0},"uploads":{"removed":0}}`.
Only `emails` is mail: the same job also announces missed response targets to
staff, forgets who had a ticket open and removes uploads that were never sent.

**At least once.** If the server dies after Brevo accepted a message and before
it was marked sent, the lease runs out and the message is sent again. A
recipient may very rarely get one twice.

**Free-tier limits.** Brevo's free plan allows 300 mails a day and replaces a
free-provider sender address (such as a Gmail address) with its own, so some
mail may land in spam. A verified domain fixes that later.

Locally the mail arrives in Mailpit, <http://localhost:54324>. Read the
configuration in [Environment variables](../reference/environment-variables.md#email-the-app-sends).
