# Melodiverse website

Production domain: https://sound.melodiverse.cc

This directory contains the complete static website (HTML, CSS, and original image assets). Keep the static web root at `melodiverse-website/dist/`. No build step is necessary.

## Deployment
- Branch: `melodiverse-website`
- Cloudflare Pages project: `melodiverse-website`
- Production branch of the Pages project: `melodiverse-website`
- GitHub Actions workflow: `.github/workflows/melodiverse-website.yml`

Create a Cloudflare Pages Direct Upload project if one does not already exist. Configure repository Actions secrets `MELODIVERSE_CLOUDFLARE_API_TOKEN` (account-scoped Cloudflare Pages Edit) and `MELODIVERSE_CLOUDFLARE_ACCOUNT_ID`. Never store the token in the repository. For the initial deployment or after configuration, push a change to the website branch or rerun its deployment workflow.

In the Pages project's Custom domains settings, associate `sound.melodiverse.cc` and verify the DNS record and TLS certificate. Do not replace an existing DNS record without checking its destination.

The My Melodiverse page links to the existing separately authenticated License Manager. It contains no private license records, keys, or credentials. Configure Cloudflare Access for the My Melodiverse route on the custom domain, with the owner-only allow policy, before treating it as a private page. Protect any Pages origin/preview hostname that would otherwise bypass the path policy; do not put sensitive records in static assets. The actual License Manager must retain its existing access policy.

Homepage and public product catalog need no login. Payment checkout and VST sales are not yet implemented.
