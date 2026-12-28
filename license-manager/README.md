# Private PN License Manager

Owner-only Cloudflare web manager, native Python manager, and the existing license service. The public repository contains source code only. Customer registers, full license keys, reports, signing keys and owner credentials must never be committed.

## Layout on the `license-manager-cloud` branch

- `license-manager/web`: responsive owner web page and authentication gateway.
- `license-manager/service`: existing license API, private register, quota enforcement and optional usage reports.
- `license-manager/desktop`: Python/Tk manager, search/group pop-up, inline help and local/cloud register loading.
- `.github/workflows/license-manager.yml`: source tests, Windows owner-manager artifact and controlled Cloudflare deployment.

## Owner sign-in and URLs

Private manager: `https://pn-license-manager.piano-lessons-84b215718d.workers.dev/`.

Protect this Worker with Cloudflare Access, production **and** previews, allowing only the owner's verified email `soumalyachowdhury@gmail.com`. Enable the One-time PIN identity provider. The code separately checks Cloudflare's verified identity against `OWNER_EMAIL`. On runtimes without `ctx.access`, it verifies the Access JWT with the pinned `jose` library, the exact team issuer and application audience, Cloudflare's signing keys, required claims, expiry and RS256 algorithm. A forged email or JWT request header does not authenticate. Until Access is configured, every page and API request returns 403 rather than exposing an unprotected manager.

Do not protect the public piano-license-service Worker with Access: customer activation and updates must continue working without Cloudflare accounts. Its `/admin/*` endpoints remain protected by the existing owner bearer secret.

The web Worker's `LICENSE_SERVICE` binding calls that existing service internally; its `ADMIN_TOKEN` is a Cloudflare Worker secret. It is never returned to the browser or stored in localStorage. Responses use no-store and no-referrer headers. Writes require same-origin JSON requests. The page does not enable CORS.

## Cloud data

The existing `LicenseRegistry` Durable Object stores:

- License policies, activation seats, registered networks and optional usage statistics (existing data preserved).
- `owner-register:<license hash>`: private register row, customer label, license key, notes, revision and UTC update time.

Register import stores metadata only; it does not change policy, features, expiry or activation counts. `/admin/manage-license` atomically saves the row and policy, preserving the existing key and activation history. A stale revision returns 409 with no changes. Customer keys do not appear in URLs. Local import/load creates a backup before replacing a local register.

Street/postal addresses and hardware MACs are not inferred. City/region/country are optional approximate IP estimates. Request counters are distinct from successful license checks and opt-in usage sessions. See the existing `/privacy` notice for retention and limitations.

## Using the web manager

1. Sign in with the approved owner email.
2. Select an existing license. Choose additional feature checkboxes, limits or expiry, then **Update existing license**. The license key stays unchanged.
3. Or select **Create new license** to generate a separate key.
4. Choose one limit-method radio option: registered public IPs or legacy active installations. Only its cap appears. The separate lifetime allowance applies with either option; 0 is unlimited.
5. Use **? Help** for field explanations. The customer clicks **Refresh license** in the piano app after an upgrade.
6. **Access & usage** opens a searchable, grouped report. Click a row for request totals, last-request time and registered-network release controls.

## Native Python manager

Python 3.11+ with Tk is enough to run `desktop/publisher.py`. Copy `publisher.example.json` to `publisher.json` in the PRIVATE owner folder and configure it locally. Keep the real file out of source control. Run the program from that folder, or place a packaged executable below it so it can locate the private configuration.

Use **Load cloud register** before editing to get the latest revisions. **Private web manager** opens the browser page. Local and web updates use the same revision checks and backend. Retire older managers that publish through the legacy `/admin/upsert` endpoint: they do not participate in register revision control.

Build a credential-free owner executable:

```text
python -m pip install pyinstaller==6.22.3
python -m PyInstaller --noconfirm --windowed --name "PN License Manager" desktop/publisher.py
```

The binary does not include `publisher.json` or any register. Actions artifacts contain source/binaries only, never customer records.

## Deploy

```text
cd license-manager/web
npm ci
npx wrangler deploy --config ../service/wrangler.jsonc
npx wrangler deploy
npx wrangler secret put ADMIN_TOKEN
```

The existing service needs its saved `ADMIN_TOKEN` and `SIGNING_KEY`, plus `PUBLIC_DEMO_KEY` if the public download page offers a demo. Do not rotate or replace the signing key during this setup. The web Worker's ADMIN_TOKEN must match the existing service's owner token. Set secrets locally or in the Cloudflare dashboard, never in source.

Before enabling Actions deployments, configure a scoped `PN_CLOUDFLARE_DEPLOY_TOKEN` GitHub secret and repository variable `PN_CLOUDFLARE_ACCOUNT_ID`. Restrict the token to the owner's account and the permissions needed to deploy the two Workers. Existing Worker secrets are preserved by deployment; the workflow does not receive or replace the licensing signing key or customer register.

Set repository variable `PN_LICENSE_DEPLOY_ENABLED=true` after Access protection has been configured and tested. The workflow tests and builds the owner executable on pushes to this branch; deployment is skipped until explicitly enabled. It deploys the service first, then the private web manager. It does not release the customer piano installers or change their update feed. Save/import data is not part of deployment.

If the GitHub workflow file is new on a non-default branch, its first push triggers CI; GitHub may not list a manual dispatch until the workflow is present on the default branch. You can still view its push runs under Actions.

## Later custom domain or embedding

The temporary URL can remain stable until a private domain is chosen. Add the new hostname to the Access-protected Worker. The current Content Security Policy permits same-origin framing only. To embed on a different private site, explicitly allow that exact parent origin and protect both applications; do not use a wildcard frame policy. Cross-site Access cookies may require a top-level sign-in or opening the manager in a separate tab.

## Tests

```text
cd license-manager/web
npm ci
cd ../..
node --test license-manager/service/tests/*.test.mjs license-manager/web/tests/*.test.mjs
python -m unittest discover -s license-manager/desktop/tests -p test_access_browser.py -v
```

Tests use synthetic identities and register rows. Production has no authentication bypass for local previews or tests.

## Website backend API

See [API.md](API.md) for separately authenticated, idempotent license creation and upgrades from a trusted website backend. Payments/guest eligibility are verified by that backend, not by browser flags.
