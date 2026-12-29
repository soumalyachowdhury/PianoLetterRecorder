# Melodiverse Accountant — web only

The supported owner interface is the private Cloudflare web manager:
https://pn-license-manager.piano-lessons-84b215718d.workers.dev/

The desktop License Manager is retired. There is no desktop owner application to
install or maintain. App users' piano software and its normal updates are separate
and unchanged.

## Source layout

- `web`: responsive owner-only manager, Cloudflare Access authentication and assets.
- `service`: license policies, private register, network/activation limits, usage reports and backend purchase API.
- `examples`: trusted website backend integration helper.
- `API.md`: purchaser/payment fields, idempotent creation, lookup and same-key upgrades.
- `DEPLOYMENT.md`: automatic tests and deployment of the two Cloudflare Workers.

Only soumalyachowdhury@gmail.com can access the private web manager under the
configured Cloudflare Access policy. App customers do not need a Cloudflare account.
Secrets, license registers, purchaser records, full private keys and reports must
never be committed to this public repository.

## Manage a license

Use the PN License Management tab to select a saved license on the left; Update existing license preserves its key.
Edit features, expiry, one selected limit method and the separate lifetime cap.
Purchaser & payment details includes email, Individual/Demo, amount/currency,
payment date, transaction ID and provider. Search matches email and transaction ID
as well as name, key and ID. Click Update existing license to publish the change.
The customer refreshes the license in their piano app; no reinstall is needed.

Create new license issues a separate key. Demo contact/payment fields can remain
blank. Saving an email does not itself send mail or prove a payment. See API.md
for payment verification and email-delivery integration requirements.

Access & usage opens searchable/grouped reports with call counts, last check time
and optional approximate IP-based city/country. IPs identify networks, not people
or devices. No MAC lookup, street-address lookup or GPS is performed.

## Deployment

The workflow tests the service and web manager, then deploys both Workers. It does
not build or publish a desktop owner application. Existing cloud licenses, usage,
backend integration secrets and the piano application's signed release feed remain
in their existing Cloudflare storage. Historical desktop source remains in Git
history only.

## Transaction History

The second tab lists saved purchases/upgrades, dates, names, emails, amounts and currencies, provider/transaction IDs, license IDs and original feature snapshots. Search and load older pages without resetting license edits. Purchases are append-only; current license changes do not overwrite prior amounts. Existing latest metadata is imported with an explicit label; missing older transactions are not invented. See API.md for verified-payment integration and duplicate handling.
