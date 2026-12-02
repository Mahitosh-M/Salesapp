# Salesapp Calling and Follow-ups

This version replaces the broad sales workspace with a calling desk for Admin and Staff. Its Firebase project remains salesapp-aaa7b. CISapp (cisapp-236ab) remains the source for financial balances and normal order dates. No source financial record is written by this app.

## Daily use

Admin creates Staff in **Staff & access** and selects SMPA (SINDHANUR), ASHOKA (MASKI), or both. Staff can view and update customers in those branches. Existing Staff with a single branch retain that scope; legacy Manager accounts need Admin to change their role to Staff. New Staff passwords have the existing six-character minimum. Admin choose **Admin** at sign-in and use their Salesapp account. The same email/password as CISapp may be used when configured in both projects; no cross-app sign-in is performed. Creating Staff uses a temporary secondary Auth session, keeping Admin signed in.

**Calling list** shows customer name, area, phone, overdue amount, total pending, last payment date, and days since last payment. Customers without any recorded payment appear first. Then customers are ordered by oldest last payment date; the same date is ordered by highest overdue amount. Lists load 25 records per page. Search filters the current page only.

Staff can save a promise date, promised amount and optional notes. There are no Call again, Unreachable or Paid actions. A future promise moves the customer out of Call now until the promised date. On that date it returns if the latest checked CISapp balance still has overdue money. The promised amount stays visible as a reference after partial payments; it never records a payment or proves a promise was met. A source-confirmed total balance of zero removes only the active calling record. Payments must be entered in CISapp.

**Follow-ups** retains existing follow-up notes and shows days since the last normal order. The existing automatic threshold is ten days, including customers with no normal order after a source check. **Remove from follow-ups** persistently hides a customer from this list. It does not remove unpaid calling work, delete the CISapp customer, or delete historical follow-up records. Admin can restore it from Removed. A new order does not undo a deliberate removal.

## When data is checked

The automatic CISapp check is scheduled once daily at **12:00 PM IST (06:30 UTC)**. There is no manual Check action. Normal login, reopening the app, switching tabs, saving a promise, and refreshing a list read Salesapp only.

The CISapp-hosted worker sends a saved-summary copy once daily at noon IST. There is no request queue or five-minute polling. A transaction lease prevents overlapping copies and a successful day is not repeated. Payments update CISapp summaries when saved; Salesapp receives those updates at the next noon transfer. Staff can use the saved data at any time.

## Financial calculation and reads

CISapp maintains one compact summary per customer when customer balances, invoices or payments change. Credit-day policy changes rebuild affected summaries. Due-date buckets allow unpaid invoices to become overdue as time passes without rereading invoice history. The financial rules match the CISapp Collections page, including opening debt, invoice late charges, allocated payments and cash discounts.

The daily copy reads only saved summaries, initialization state and the credit-day policy; it does not scan original invoices or payments. Normal login, reopening, branch filters and promises read Salesapp only. Staff work and dismissed order follow-ups survive a new copy. Source-confirmed zero balances remove calling records. Firestore still charges summary reads, affected-customer maintenance reads, queue polling, writes and applicable index/security reads.

## Worker configuration

The worker runs in CISapp as copyCisCollectionsToSales. Its dedicated keyless identity has user-approved read-only access to CISapp and read/write access to Salesapp, limited to each default database. No source password, staff password, private key, shared sign-in session or project-admin role is required. App login remains manual Salesapp login.

The password-based GitHub sync schedule is retired. Legacy import scripts remain historical and must not be run alongside the summary push. Frontend public Firebase configuration remains required for building the apps.

## Local validation

Use the demo-salesapp Auth and Firestore emulators for all synthetic accounts and balances. No test needs production financial writes.

~~~powershell
npm.cmd install
npm.cmd run build
npm.cmd test
npx.cmd firebase emulators:exec --project demo-salesapp --only firestore,auth "npx vitest run tests/calling.rules.test.ts tests/calling.sync.test.ts tests/spark.rules.test.ts tests/manager.rules.test.ts"
~~~

For browser checks, run **npx playwright test** inside the emulator session; Playwright starts the isolated Vite test server on port 5195. The browser suite prepares local-only fixtures, covers mobile Staff and desktop Admin, and writes screenshots under the ignored artifacts directory. Rule suites clear the isolated demo database; browser checks should run after them, not concurrently.

The obsolete browser importer, preflight script and their package commands were removed.

## Release status and order

Admin and Staff use [manual Salesapp login](docs/CISAPP_ADMIN_SIGNIN.md). Salesapp rules and indexes remain unchanged. Deploy and initialize the CISapp summary functions before enabling the push worker. Main pushes verify builds; Hosting is published explicitly. Preserve source financial records and existing staff work.

See [calling security audit](docs/CALLING_SECURITY_AUDIT.json) and [validation](docs/CALLING_VALIDATION.md). Earlier audits in docs describe the historical workspace.

## Mobile UI and installation

The FollowUp interface uses black page chrome, purple-to-blue customer cards, gold financial amounts, lavender controls, mobile bottom navigation, and accessible bottom-sheet forms. A top-right icon signs out. Admin start with both branches combined and can select one branch; new Staff also default to both unless Admin selects a narrower grant. Existing Staff grants are preserved. Page summaries calculate only from the loaded page and add no queries.

**Install app** is shown on the login screen and menu only when installation has not been detected. Standalone mode, the browser appinstalled event and a local installed flag hide the control, including after reload. A new beforeinstallprompt can restore it after uninstall. Supported browsers show their install prompt; others show Android/iPhone instructions. The manifest uses standalone display with 192/512px icons. The service worker caches static app-shell files only, so the shell can reopen offline; sign-in, current data, and saving work still need internet. Firebase auth/data responses are never cached by the service worker. On iPhone, open the link in Safari and use Share → Add to Home Screen.

To verify the production shell locally after building, run **npm.cmd run test:pwa**. The test blocks external account/data services and checks icons, registration, static-only cache contents, and offline reopening.
