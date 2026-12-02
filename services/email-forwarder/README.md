# SafeSight inbox forwarding

Independent Cloudflare Worker for the Resend `connect@safesight.ca` inbox.
New inbound messages remain in Resend and are forwarded using Resend's native
forward API, which includes the original attachments. Outbound messages and
other inboxes are ignored. This service does not change the safety application.

Endpoint: `https://safesight-mail-forwarder.ghorab-aut.workers.dev/webhook`

Configure encrypted secrets `RESEND_API_KEY` and `RESEND_WEBHOOK_SECRET`.
Configure `RESEND_INBOX_ID` with the connect inbox UUID and `FORWARD_TO` with the
owner's approved Gmail address. Bind a dedicated KV namespace as
`FORWARDED_MESSAGES`. KV retains only message identifiers for 60 days, no bodies
or addresses. Resend's idempotency key also protects concurrent retries for 24
hours. KV is eventually consistent, so very late concurrent replays are not an
exactly-once delivery guarantee.

Subscribe a Resend webhook to `inbox.email.received` at the endpoint above.
The handler verifies Svix HMAC signatures against the raw body, allows a five
minute timestamp window, and accepts only inbound mail from the configured inbox.
API failures return a failure status so Resend retries. Successful forwarding
means Resend accepted the copy; delivery must also be checked in Resend/Gmail.

Run local checks: `node --test services/email-forwarder/worker.test.mjs`.

Disable forwarding by disabling its Resend webhook. Mail remains available in
the Resend inbox. Native forwarding has Resend's attachment size/type limits;
oversized or unsupported attachments can require manual handling in the inbox.
Never commit API keys or webhook signing secrets.
