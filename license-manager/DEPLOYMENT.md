# Owner deployment configuration

Automatic deployment is enabled for pushes affecting `license-manager/**` or its workflow on the `license-manager-cloud` branch. Service/web tests must pass before deployment. The desktop owner manager is retired; the workflow does not build or distribute it.

- Private manager: https://pn-license-manager.piano-lessons-84b215718d.workers.dev/
- Targets: `piano-license-service` and `pn-license-manager` only.
- Credential: encrypted repository secret `PN_CLOUDFLARE_DEPLOY_TOKEN`, account-owned, Individual Workers Editor for these two Workers. It has no grant for other Workers.
- Credential expiry: December 28, 2027. Rotate it before expiry and replace the encrypted secret. Never commit or print it.
- Repository variables: `PN_CLOUDFLARE_ACCOUNT_ID`, `PN_LICENSE_DEPLOY_ENABLED=true`.
- Existing Worker secrets, private registers, activation history and customer app update manifests are retained across code deployment.
- Cloudflare Access continues restricting all manager production/preview URLs to the approved owner email.

License records and owner credentials are not part of this public repository or its Actions artifacts. The customer app installers are released separately.
