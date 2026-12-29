# Website licensing API

Base URL: `https://piano-license-service.piano-lessons-84b215718d.workers.dev/api/v1`

This API is separate from the private License Manager webpage. A trusted website
**backend** uses its own `INTEGRATION_TOKEN` bearer credential. App users do not
need a Cloudflare account. The credential cannot access owner reports or releases.
Keep it in your website host's encrypted secrets/environment, never in browser
JavaScript, HTML, URLs, GitHub source, analytics or logs. CORS/browser-origin
requests are intentionally disabled. Use HTTPS and `Content-Type: application/json`.

The API does not process payments or authenticate your website's customers. Your
backend must verify the payment provider's signed webhook and order/customer
ownership, or validate a guest registration, **before** choosing the features and
calling this API. A browser's `payment: true` flag is not evidence of payment;
unrecognized fields, including that flag, are rejected. No payment-provider
integration is included because no provider has been selected.

## Create

`POST /licenses/create`, header `Authorization: Bearer <backend credential>`:

```json
{
  "reference": "your-customer-or-entitlement-123",
  "idempotency_key": "verified-order-or-guest-event-123",
  "customer": "Optional customer label",
  "features": ["base", "lyrics"],
  "expires_utc": "2027-03-09T00:00:00Z",
  "limit_mode": "public_ips",
  "max_public_ips": 2,
  "max_activations": 5
}
```

The server generates the license key and ID. `reference` is your stable external
entitlement/customer identifier (1–120 letters, digits, `_ . : @ -`, starting with
a letter or digit). Prefer opaque IDs, not personal information. One reference
maps to one license; use a different reference for a genuinely separate license.
Required `idempotency_key` is 8–120 characters from the same character set. Use the
same key **and exact request body** when retrying a timeout or transient failure.
Retries return the same license with `replayed: true`; a changed body with the same
key returns 409. Another create for the same reference also returns 409. These
mappings persist so old retries cannot silently issue duplicate licenses.

Features: `base` (instruments/rhythm/voice/exports), `lyrics` (words), `chords`
(basic chord transcription), `melody` (note transcription), `lessons` (partner
sharing/comparison). `base` must be included if you provide `features`; otherwise
create defaults to base only. Your website can map a guest to an expiring subset
and a paid order to more features. There are no hard-coded prices or guest plans.

Limits: `public_ips` counts distinct registered internet connections, **not devices**.
`max_public_ips` is 1–1000, default 2. `max_activations` is a lifetime distinct app
installation/restoration allowance, 0–1,000,000; 0 means unlimited, default 0.
Ordinary updates preserve the installation ID. Alternatively `limit_mode` may be
`installations`, the legacy simultaneous activation cap `max_devices` (1–20,
default 2). Only the selected mode's cap is enforced; lifetime allowance is separate.
Omitted create status defaults to active; valid values are active, draft, revoked.
Expiry is an ISO timestamp with `Z` or explicit time-zone offset, or null for none.
Use an explicit finite expiry for public guest/demo access.

## Look up and upgrade an existing license

`POST /licenses/get` with `{"reference":"your-customer-or-entitlement-123"}`
returns its key, current features, limits and `revision`. To handle a license
previously created in the owner manager, send `{"license_key":"PN-…"}` instead.
Do not send both selectors. Only licenses in the managed register are supported.

`POST /licenses/update`:

```json
{
  "reference": "your-customer-or-entitlement-123",
  "idempotency_key": "verified-upgrade-event-456",
  "expected_revision": 1,
  "features": ["base", "lyrics", "chords", "melody", "lessons"],
  "max_public_ips": 4,
  "max_activations": 10
}
```

Use the revision returned by get. An intervening owner/API edit returns 409; fetch
again and explicitly reconcile the change. Omitted fields stay unchanged. Providing
features **replaces** the complete feature set; it does not append. Null expiry
removes expiry. An update preserves the key, ID, installation history, registered
networks and usage; raising a cap does not reset history. New features take effect
when the user's app refreshes its license. Nothing is silently reinstalled.

Every successful response includes `license_id`, `license_key`, `reference`,
`revision`, `status`, `features`, `expires_utc` and the limit fields. It does not
include usage, locations, owner notes, signing secrets or activation credentials.
Responses are marked no-store. Do not log full responses or keys on your website.

Errors: 400 invalid input/not found; 401 missing/incorrect API credential; 403
browser-origin request; 405 wrong method; 409 duplicate/conflicting revision;
413 request over 16 KiB; 429 rate limit (300 authenticated requests/10 min per
connection, shared with license requests); 503 not configured/transient service
failure. Retry transient failures with exponential backoff and the original
idempotency key. Never retry 400/401/409 indefinitely.

## Owner setup and maintenance

The configured backend credential is kept locally in
`private-license-owner/website-api.json`; it is **not** in this public repository.
Transfer it privately into your website backend's secret store. The example
`examples/website_license_client.py` accepts the base URL and credential from
environment variables; it is a backend helper, not a public browser endpoint.
Protect your website endpoint with customer authentication/authorization and
payment webhook verification. The private manager remains available for manual
upgrades and reports.

Rotate with `wrangler secret put INTEGRATION_TOKEN` in the service directory,
then update the website backend secret. This revokes the previous integration
credential; it does not change existing licenses, owner authentication or release
signatures. Source deployments preserve the Cloudflare secret. There is currently
one trusted integration credential, not separate merchant/tenant accounts.


## Purchaser and payment fields

Create and update accept these optional fields, and get returns them:

| Field | Meaning |
| --- | --- |
| `customer` | Purchaser name or readable label (existing field). |
| `email` | Purchaser/contact email, up to 254 characters. Empty string clears it. |
| `license_kind` | `individual` (create default) or `demo`. A label, not a quota override. |
| `amount_paid_minor` | Nonnegative integer in the currency's minor unit, or null if not recorded. For a two-decimal currency, 1999 means 19.99. Zero means a recorded zero amount. |
| `currency` | Three-letter currency code, e.g. USD or INR. Required with a non-null amount. |
| `paid_at` | Payment timestamp including UTC Z or a time-zone offset; returned normalized to UTC. Empty string clears it. |
| `transaction_id` | Gateway's transaction/payment ID, up to 200 characters. |
| `payment_provider` | Gateway name/account namespace, up to 80 characters. |

Example additions to the create request:

```json
{
  "customer": "Example purchaser",
  "email": "buyer@example.com",
  "license_kind": "individual",
  "amount_paid_minor": 1999,
  "currency": "USD",
  "paid_at": "2026-12-28T22:00:00Z",
  "transaction_id": "payment-98765",
  "payment_provider": "your-gateway"
}
```

Keep the stable `reference` and unique `idempotency_key` too. Prefer a provider
payment/entitlement reference to using email as the unique key: a person may buy
more than once and email addresses can change. Email is a searchable contact,
not a verified identity, and does not force one license per email. Each individual
license normally has one purchaser/contact record. Distinct licenses can have the
same email. Omitted fields are preserved during upgrades; explicit values replace
that field. These fields describe the latest purchase in the license register. Melodiverse
Accountant also keeps a separate append-only history of saved purchases and
feature changes; the gateway remains the authority for actual payment status.

All purchaser/payment fields remain in the private register and authenticated
backend response. They are not included in app entitlement tokens or public
reports. The private web manager's Purchaser & payment details section lets the
owner view/edit them; the license search also matches email and transaction ID.
The desktop owner manager is retired. Use the private web manager as the sole owner interface.

Free demo licenses may omit email and all payment fields. Do not collect children's
personal information unnecessarily; a parent/guardian or teacher contact may be
used. `license_kind: demo` does not itself make a shared unlimited key: explicitly
set expiry, allowed features and applicable network/activation limits as before.
Existing special shared-public-demo keys keep their server policy.

Storing an email does **not** send an email. Delivery still requires connecting a
mail provider to the verified purchase workflow; no mail provider is configured by
this API change. Only verified backend payment notifications should populate paid
fields. Idempotent retries return the original response snapshot; use get for the
latest contact or entitlement values after subsequent updates.


## Append-only transaction history

The private web page is **Melodiverse Accountant**, with **PN License Management**
and **Transaction History** tabs at the same existing URL. Each newly saved
purchase/paid upgrade keeps a snapshot of its amount/currency, supplied payment
UTC time, provider/transaction ID, purchaser name/email, license ID and all
features included at that moment. Later contact or feature edits do not overwrite
that snapshot. Both manual owner saves and the backend API use the same atomic
history writer.

For a paid upgrade, update the existing license with a **new transaction ID**,
new amount/payment time and its resulting complete feature set. The response adds
`history_entry_id` and `transaction_recorded`. Idempotency retries do not append
another row. A provider/transaction pair already used by another license returns
409. Changing an already recorded payment's amount/currency/date also returns
409; do not reuse its ID for a new purchase. Ordinary contact/limit edits create
no new payment. Feature-only changes get a separately labeled, unpriced feature
change entry, not another copy of the old amount. Free/demo issuance may have no
payment details; unknown amounts and dates remain unknown.

On first use, history imports only the latest payment metadata actually present
in existing private register rows. Such entries are labeled imported snapshots,
not reconstructed original transactions. Missing earlier purchases, original
feature sets or dates cannot be recovered from overwritten data. Historical
conflicting transaction identifiers are retained and flagged for review.

The owner-only history API is `POST /admin/transactions`, using the existing owner
credential, or `/api/transactions` through the authenticated same-origin manager.
The website integration credential cannot access it. It accepts optional `query`
(up to 200 characters) and `after` (the previous response's opaque `next` cursor),
returning up to 100 matching records and a `next` cursor. Each call scans at most
500 records; continue with `next` to search older history, including when a page
has no matches. Records order by time recorded, newest first; supplied payment
date appears separately. `import_pending` indicates more existing rows remain
for the bounded metadata import. No full license keys are included in history.
There is no history edit/delete endpoint. This is purchase/entitlement history,
not an invoice, tax, refund, chargeback or bank-reconciliation system. A payment
gateway connection is still required to record real gateway activity automatically.
