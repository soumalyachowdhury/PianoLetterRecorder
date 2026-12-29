# Melodiverse website

Production website: https://sound.melodiverse.cc

## Source
- Repository branch: `melodiverse-website`
- Static website directory: `melodiverse-website/dist/`
- Cloudflare Pages project: `melodiverse-website`

All three HTML pages, styling and original WebP images are committed as ordinary editable files. No build step is necessary.

## Deployments
The first production deployment was uploaded directly to Cloudflare Pages and associated with `sound.melodiverse.cc`. The current production branch in Pages is `main` (independent of the source branch in GitHub).

Preferred automation: connect Cloudflare Pages to **only** the PianoLetterRecorder GitHub repository, selecting `melodiverse-website` as the production branch, Framework preset None, no build command, and build output directory `melodiverse-website/dist`. This connection requires authorization in GitHub; it is pending until that grant is completed.

GitHub Actions validates the website files on pushes to `melodiverse-website`. If the owner chooses direct-upload automation instead of the native Git integration, configure repository variable `MELODIVERSE_DEPLOY_METHOD=wrangler`, encrypted Actions secrets `MELODIVERSE_CLOUDFLARE_API_TOKEN` (Cloudflare Pages Edit) and `MELODIVERSE_CLOUDFLARE_ACCOUNT_ID`, and optional variable `MELODIVERSE_PAGES_PRODUCTION_BRANCH` to match the Pages production branch. No tokens are stored in this repository. Only one deployment method should be active.

## Access
Home and Products are public at the custom domain. My Melodiverse is gated by Cloudflare Access, using the existing owner-only policy. The default Pages hostname and preview URLs are also restricted. The license manager is a separately authenticated service; never put its records or credentials in static assets or Git.

Payment checkout and VST purchasing are not yet implemented.
