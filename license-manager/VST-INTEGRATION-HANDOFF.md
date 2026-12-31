# Melodiverse VST integration — DRAFT, not deployed

## Existing service and catalog
Base: https://piano-license-service.piano-lessons-84b215718d.workers.dev
The PN license key stays the same. The implementation uses an independent `vst-entitlements:<SHA256(normalized PN key)>` record with optimistic revision and an audit event in the existing purchase ledger. The admin gateway grants access to primary administrator only. No grants are inherited from the Piano Recorder catalog, free-license grants, or payment history. No data migration or production data changes are required. Default: no grants.

**IDs below are provisional:** the native repository's catalog/products.json was not accessible from this workspace. Confirm the actual four IDs before merging or issuing any grants. No plugin should pin these provisional IDs or assume activation works yet.

| Proposed ID | Product | Status |
|---|---|---|
| melodiverse-instruments | Melodiverse Instruments | Draft |
| melodiverse-vocal-space | Melodiverse Vocal Space | Draft |
| melodiverse-capture-transcribe | Melodiverse Capture & Transcribe | Draft |
| melodiverse-audio-to-midi | Melodiverse Audio to MIDI | Draft |

All four prices are null (unset, not free). No Stripe checkout or public download. Capture Windows VST3 0.1.0 compilation and pluginval level 5, WAV/MP3 Record/Stop and isolated explicit MIDI worker were reported by the native project, not independently verified here. Ableton/REAPER validation and Mac build pending. No other native plugins built as of handoff.

## Staged API
- GET /api/v1/vst/catalog → {schema_version:1,products:[{id,name,description,status:"draft",price:null,checkout_enabled:false,download_enabled:false,id_provisional:true}]}
- GET /api/v1/vst/releases/{id}/latest → {release:{payload:{schema_version:1,product_id,channel:"stable",available:false,version:null,artifacts:{},reason:"release_not_ready",id_provisional:true},signature:"base64 Ed25519"}}. Unknown ID: 404. Always fail closed.
- POST /api/v1/vst/activate → HTTP 409 {error,code:"release_unavailable"} regardless of entitlement. This deliberately issues no lease or seat.
- GET /download/vst/{id}/{target} → HTTP 404, no download.
- Authenticated same-origin private API POST /api/vst-entitlements {key_hash} and /api/vst-entitlements-save {key_hash,expected_revision,enabled:[product IDs]}. The admin token is server-side only, never sent to plugins. Both return catalog, revision, enabled; save can return changed. Revision conflict: 409. Audit event: vst_entitlement_change, amount null, separate from paid transaction history.
- The update signature uses existing service Ed25519 private signing key and canonicalization: recursive sorted object keys, arrays retain order, compact JSON, U+007F–U+FFFF escaped as lowercase unicode sequences, UTF-8, signature standard base64. Native config needs the matching existing **public** verification key from the Piano app/source; the actual key was not verified in this workspace. Never embed admin/integration tokens or private signing key in the plugin.

## Proposed release-phase activation contract (NOT implemented)
POST /api/v1/vst/activate with {product_id,license_key,installation_id,version,platform}; no license key in query parameters, no hardware/public IP as sole identity. Validate independently entitled product, existing active non-expired PN policy, release status, version and installation limits; issue signed product-bound lease and per-product refresh secret. Store product-specific seats isolated from Piano seats; define expiry/refresh/revocation policy before enabling. Refresh/deactivate should require product + installation + secret (not key hash alone). Use TLS, rate limits, redacted logs, short-lived signed leases and pinned public verification key. Never grant every product by activating the first.

Future signed manifest: product_id, channel, version, published_at, artifacts keyed by platform/arch (HTTPS URL, SHA-256, bytes, format), validation evidence identifier, documentation version. Client checks signature, product ID, channel, version/rollback, platform, and SHA-256 before installing. Release publisher requires exact installer/checksum, verified target validation evidence and explicit release approval. No automatic publishing from build success; no path that makes arbitrary R2 content public. These future fields are proposed, not current API guarantees.

## Demo / help storyboards — draft, not actual product footage
Use real native UI recordings only after the relevant build is validated. Use an original exercise, authorized local music/audio, or silent captions. No social-media downloads.

- Instruments: add plug-in to a MIDI track; select a tone; play an original exercise; demonstrate sustain/expression and tone shaping. End on settings.
- Vocal Space: insert on an authorized vocal track; bypass vs preset; adjust EQ/compression/reverb/delay. Label the seven presets only when confirmed in the UI.
- Capture & Transcribe: choose authorized local source; record/stop; inspect WAV/MP3; demonstrate available transcription modes only after validation. Exclude recorder/DAW outputs. No protected YouTube fetching, URL import, or unsupported host claims.
- Audio to MIDI: choose authorized local recording; explicitly start conversion; inspect timing, duration and velocity in MIDI; export and use actual supported host import workflow.
- Piano Letter Recorder “Copy audio from computer”: select Copy audio from computer, explicitly select authorized local app audio source and exclude recorder/DAW output, record/stop, review and save. Do not show online protected work fetching. Verify real button labels/menu path in the released version. Preserve existing help/video until real updated footage is ready and version-linked.

## Verification
Local node --check on five JavaScript files; node --test service/tests/vst-catalog.test.mjs: 2 passing tests covering all draft flags, first-read default, selected grants, conflict and invalid inputs, no duplicate audit, existing app policy and prior payment retained, explicit revoke event and deleted key denial. Not a full deployed browser or real-license test. No live data, pricing, checkout, release feed, or download was changed.
