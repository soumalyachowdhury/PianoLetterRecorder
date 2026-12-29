# Owner controls

Open the private Melodiverse Accountant manager and sign in with the owner's Cloudflare Access account.

## Remove licenses from the main list

In **PN License Management**, tick the checkboxes beside the licenses you want to remove. **Select all shown** selects the current search results; **Clear selection** removes your selection. **Delete selected licenses** lists their names for confirmation before permanently deleting them.

Deletion removes each selected license's policy, private register row, usage summaries, sessions, daily activity, device activations, network registrations, and request counts. The usage report is refreshed too. Other licenses and payment history remain. It does not refund payments or cancel subscriptions. Deleted licenses cannot activate or refresh, although an existing offline lease may remain valid until it expires. A changed cloud revision requires you to reload and select the license again. A deleted key cannot be republished accidentally; create a new key if needed.

## Main Transaction History

Each saved purchase, paid upgrade, feature change, renewal, revocation, or reinstatement appears as a separate entry for the same license. The **Reason** column explains the event, including added or removed features and changed expiry. The original amount and feature snapshot remain on each entry. Contact and device-limit edits do not create extra purchase entries. Older entries show the facts that were saved; earlier events that were never retained cannot be reconstructed.

Use the search field to find a license and see its entries together. **Load older transactions** continues through earlier pages. Tick individual entries, or choose **Select all shown**, then **Delete selected transactions**. The confirmation names the selected transactions and their licenses. Only the selected history entries are removed. The license, features, activations, usage history, and other transactions remain unchanged. Searching or refreshing clears the selection. Internal deletion markers prevent imports or payment retries from recreating deleted history entries. This does not delete Stripe records, refund payments, or cancel subscriptions.

## Remove test records

In **Payment testing**, select individual test licenses or use **Select all**, then **Delete selected licenses**. Confirm the selected records. Deleting a test license also removes its usage summaries, daily activity, sessions, activation seats, registered networks, and request counts. Other licenses remain unchanged. Deleted licenses can no longer activate or refresh; already issued offline leases can last until their expiry.

The test transaction list has its own selection boxes and **Delete selected transactions** button. This removes the selected local test ledger entries and receipt records without deleting their licenses or usage. Deleting a license leaves its transaction records until you select those separately. Neither action cancels a Stripe subscription, refunds a payment, or removes records from Stripe. Cancel recurring test subscriptions separately in the Stripe test dashboard when needed.

Minimal internal deletion markers prevent repeated payment notifications from recreating deleted records. Production licenses and production accounting records are outside these test deletion controls. No existing records are deleted merely by opening the page or installing an update.

## Edit prices

Open **Pricing**, choose **Edit prices**, change the required amounts, and choose **Save & publish prices**. Existing purchases retain their recorded amounts. Payment testing shows its separate sandbox catalog; live payments remain disabled. No prices change until you save.

## Admin users and invitations

Only the primary owner can open **Admin users**. Enter a name and email, then **Create & send invitation**. The recipient follows the one-use link within 48 hours and sets a password of 12–128 characters. Passwords are never emailed. They subsequently sign in at https://pn-accountant-team.piano-lessons-84b215718d.workers.dev/login/ using that email and password.

Managers can manage licenses, transactions and prices, and view P&L. They cannot manage users or expenses, or use owner-only sandbox controls. The primary owner remains at the existing protected owner URL and cannot be replaced, deactivated, reset or removed through these controls. **Deactivate** immediately invalidates the manager's sessions; **Reactivate** permits a new sign-in. **Reset password / reinvite** revokes previous sign-ins and sends a fresh invitation. Sessions last up to eight hours and sign-out revokes the current session.

If Cloudflare does not accept the invitation email, the page says so and shows a private copy link. On the Free plan, recipients may need to be verified destinations; unrestricted sending requires the account's suitable email-sending setup. The app never reports an email as delivered merely because it was submitted. Share an invitation link only with its intended recipient.

## P&L and expenses

Open **P&L** and choose a month, the calendar quarter containing that month, year to date, or since inception. Dates use UTC and stop at the report's creation time. Revenue comes from recorded positive purchase amounts with payment dates in the chosen period; it is not an independent Stripe reconciliation. Sandbox payments, non-payment feature-change events, and undated amounts are excluded. Currencies are reported separately.

The owner can add and edit actual subscription and infrastructure expenses with date, vendor, currency, amount, paid/due status and notes. Paid and due costs appear separately; profit/loss subtracts both from recorded revenue for that expense period. Cloudflare and other subscription bills are not fetched automatically. Processing fees, taxes and other costs are included only if entered. Deleting a main transaction also excludes it from P&L revenue, without changing its license.

Customer totals count distinct normalized emails in the current license register; licenses with no email each count separately. Multiple transactions or multiple licenses with the same email do not inflate that customer count. These are registered license customers, not measured physical people or active app users. Added-in-period counts use known creation dates. Historical dates that were never saved remain unknown rather than being invented. Current total, new customers with known dates, unknown creation dates, total licenses and active licenses are shown separately.

## App purchase testing

Piano Letter Recorder 8.33 desktop and iPhone 0.1.6 (13) offer **License → Purchase features**. Choose features and a term, continue to Stripe test checkout, return to the app and choose **Check purchase**, then apply the verified test license. The original license can be restored from the same page. Test licenses are separate from production licenses; no real money is collected.

## Team portal publishing

The team address forwards requests through a Cloudflare service binding to the same application that serves the protected owner manager. The main application chooses the appropriate login flow from the actual request hostname. The primary owner address continues to require the existing Cloudflare Access identity, while the team address requires an invited manager session.

Every normal GitHub release updates the shared application and its assets, so both addresses immediately use the same deployed version. There is no separate team publishing step and no broader publishing credential is needed. The tiny team forwarding Worker is configured once and holds no application assets or direct license-service binding. `npm run deploy:team` remains available only for setup or recovery of that forwarding address. The existing deployment key remains limited to the license service and main admin Worker; its role and expiry stay unchanged.
