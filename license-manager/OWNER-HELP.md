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

## App purchase testing

Piano Letter Recorder 8.33 desktop and iPhone 0.1.6 (13) offer **License → Purchase features**. Choose features and a term, continue to Stripe test checkout, return to the app and choose **Check purchase**, then apply the verified test license. The original license can be restored from the same page. Test licenses are separate from production licenses; no real money is collected.
