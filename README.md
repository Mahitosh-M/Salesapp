# Salesapp Calling and Follow-ups

This version replaces the broad sales workspace with a calling desk for Admin and Staff. Its Firebase project remains salesapp-aaa7b. CISapp (cisapp-236ab) remains the source for financial balances and normal order dates. No source financial record is written by this app.

## Daily use

Admin creates Staff in **Staff & access** and selects SMPA (SINDHANUR), ASHOKA (MASKI), or both. Staff can view and update customers in those branches. Existing Staff with a single branch retain that scope; legacy Manager accounts need Admin to change their role to Staff. New Staff passwords have the existing six-character minimum. Admin choose **Admin** at sign-in and use their Salesapp account. The same email/password as CISapp may be used when configured in both projects; no cross-app sign-in is performed. Creating Staff uses a temporary secondary Auth session, keeping Admin signed in.

**Calling list** shows customer name, area, phone, overdue amount, total pending, last payment date, and days since last payment. Customers without any recorded payment appear first. Then customers are ordered by oldest last payment date; the same date is ordered by highest overdue amount. Lists load 25 records per page. Search filters the current page only.

Staff can record **Call again**, **Unreachable**, or **Promised a date**. There is no Paid action. A future promise moves the customer out of Call now until the promised date. On that date it returns if the latest checked CISapp balance still has overdue money. The promised amount stays visible as a reference after partial payments; it never records a payment or proves a promise was met. A source-confirmed total balance of zero removes only the active calling record. Payments must be entered in CISapp.

**Follow-ups** retains existing follow-up notes and shows days since the last normal order. The existing automatic threshold is ten days, including customers with no normal order after a source check. **Remove from follow-ups** persistently hides a customer from this list. It does not remove unpaid calling work, delete the CISapp customer, or delete historical follow-up records. Admin can restore it from Removed. A new order does not undo a deliberate removal.

## When data is checked

The automatic CISapp check is scheduled once daily at **12:00 PM IST (06:30 UTC)**. Admin and Staff both have **Check latest amounts** for an additional check. Normal login, reopening the app, switching tabs, saving a promise, and refreshing a list read Salesapp only.

The check button queues a request in Salesapp. GitHub Actions polls Salesapp for pending requests every five minutes and contacts CISapp only when a request or the daily check is due. Requests present before the same source snapshot are fulfilled together, including multiple pages of requests. Requests arriving after that snapshot remain pending for the next check. Repeated taps while one person's request is pending do not create more requests. A transaction lease prevents overlapping source runs.

The noon check and manual checks can be delayed by the GitHub scheduler. The button is a queued background check, not an immediate browser refresh. Failed checks retain the previous successful time and existing balances and are retried on subsequent worker ticks. The screen displays when CISapp was last checked. Staff can continue using the last checked data at any time.

## Financial calculation and reads

Each scheduled/manual check reads projected customer, invoice, payment, and credit-day settings in bounded pages at one pinned source snapshot. It fully reconciles each time so deleted payments and older corrections without timestamps are reflected. Overdue calculation follows the CISapp Collections page: customer outstanding less outstanding invoice amounts not yet due, including invoice late charges and payment cash discounts. Missing or invalid source financial totals stop publication instead of treating them as zero.

Projected source mirrors are Admin-only in Salesapp. Staff see branch-scoped calling documents and order follow-ups, never source mirrors or CISapp credentials. Only a current 25-record list, the signed-in profile, sync status, and that person's check request stay subscribed. Other list pages are loaded on demand. Firestore still charges applicable document, index, and security-rule reads; this design reduces repeated source reads rather than eliminating all reads. Each manual check adds a source reconciliation, so use it when recent changes need checking.

Legacy source listeners and the former sales workspace are retained as historical code but are not mounted by src/main.tsx. The former 7 AM workflow is replaced by the noon/queued-request workflow. No Firebase billing change or Cloud Scheduler is introduced. No cross-app sign-in bridge is deployed; the Salesapp project remains on Spark.

## Worker configuration

Keep the existing GitHub repository secrets:

- VITE_FIREBASE_CONFIG — Salesapp public web configuration JSON
- VITE_CISAPP_FIREBASE_CONFIG — CISapp public web configuration JSON
- SALESAPP_SYNC_EMAIL and SALESAPP_SYNC_PASSWORD — existing active Salesapp Admin
- CISAPP_SYNC_EMAIL and CISAPP_SYNC_PASSWORD — existing CISapp Admin

Passwords belong only in server-side secrets, never in VITE variables. The worker uses read-only source REST calls and holds source tokens in memory. The source account retains its existing permissions; no source rules are changed. The worker fails if either configured identity lacks the required Admin profile.

The calling worker is scripts/calling-sync.ts; scripts/calling-preflight.mjs checks only Salesapp. The GitHub workflow is .github/workflows/daily-cisapp-sync.yml. The old sync runner remains historical and must not be scheduled alongside this one.

## Local validation

Use the demo-salesapp Auth and Firestore emulators for all synthetic accounts and balances. No test needs production financial writes.

~~~powershell
npm.cmd install
npm.cmd run build
npm.cmd test
npx.cmd firebase emulators:exec --project demo-salesapp --only firestore,auth "npx vitest run tests/calling.rules.test.ts tests/calling.sync.test.ts tests/spark.rules.test.ts tests/manager.rules.test.ts"
~~~

For browser checks, run **npx playwright test** inside the emulator session; Playwright starts the isolated Vite test server on port 5195. The browser suite prepares local-only fixtures, covers mobile Staff and desktop Admin, and writes screenshots under the ignored artifacts directory. Rule suites clear the isolated demo database; browser checks should run after them, not concurrently.

The worker import check is **npm.cmd run sync:calling:check** with local public configuration available. It does not authenticate or refresh production data.

## Release status and order

Admin and Staff use [manual Salesapp login](docs/CISAPP_ADMIN_SIGNIN.md). Deploy Salesapp rules and indexes before Hosting. The noon/manual balance worker requires SALESAPP_SYNC_EMAIL, SALESAPP_SYNC_PASSWORD, CISAPP_SYNC_EMAIL, and CISAPP_SYNC_PASSWORD in GitHub Actions secrets; these are not configured as of the release preparation. No live financial check has run. Main pushes verify the build; Hosting is published explicitly. Do not run the obsolete daily runner. Preserve all existing customers, invoices, payments, assignments, and historical follow-ups.

See [calling security audit](docs/CALLING_SECURITY_AUDIT.json) and [validation](docs/CALLING_VALIDATION.md). Earlier audits in docs describe the historical workspace.

## Mobile UI and installation

The FollowUp interface uses black page chrome, purple-to-blue customer cards, gold financial amounts, lavender controls, mobile bottom navigation, and accessible bottom-sheet forms. A top-right icon signs out. Admin start with both branches combined and can select one branch; new Staff also default to both unless Admin selects a narrower grant. Existing Staff grants are preserved. Page summaries calculate only from the loaded page and add no queries.

**Install app** is available on the login screen and in the menu. Supported browsers show their install prompt; others show Android/iPhone instructions. The manifest uses standalone display with 192/512px icons. The service worker caches static app-shell files only, so the shell can reopen offline; sign-in, current data, and saving work still need internet. Firebase auth/data responses are never cached by the service worker. On iPhone, open the link in Safari and use Share → Add to Home Screen.

To verify the production shell locally after building, run **npm.cmd run test:pwa**. The test blocks external account/data services and checks icons, registration, static-only cache contents, and offline reopening.
