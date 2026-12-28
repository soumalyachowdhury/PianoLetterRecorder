"""Backend helper. Verify customer/payment/guest eligibility before calling.

Never embed WEBSITE_LICENSE_TOKEN in front-end code or print returned keys.
"""
import json
import os
from urllib.request import Request, urlopen


def license_request(operation, payload):
    if operation not in ("create", "get", "update"):
        raise ValueError("Choose create, get or update")
    base = os.environ.get("WEBSITE_LICENSE_API", "https://piano-license-service.piano-lessons-84b215718d.workers.dev/api/v1")
    if not base.startswith("https://"):
        raise ValueError("HTTPS API required")
    credential = os.environ["WEBSITE_LICENSE_TOKEN"]
    request = Request(base.rstrip("/") + "/licenses/" + operation,
                      data=json.dumps(payload).encode(), method="POST",
                      headers={"Authorization": "Bearer " + credential,
                               "Content-Type": "application/json"})
    with urlopen(request, timeout=30) as response:
        return json.load(response)


# After a verified payment webhook or validated guest registration, for example:
# result = license_request("create", {
#     "reference": "entitlement-123", "idempotency_key": "verified-event-123",
#     "features": ["base", "lyrics"], "expires_utc": "2027-03-09T00:00:00Z",
#     "max_public_ips": 2, "max_activations": 5,
# })
# Store/deliver result["license_key"] securely to the authorized customer.
# For upgrades: get by reference, then update using its revision and a new event ID.
