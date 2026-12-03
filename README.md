# Salesapp Calling and Follow-ups

This version replaces the broad sales workspace with a calling desk for Admin and Staff. Its Firebase project remains salesapp-aaa7b. CISapp (cisapp-236ab) remains the source for financial balances and normal order dates. No source financial record is written by this app.

## Daily use

Admin creates Staff in **Staff & access** and selects SMPA (SINDHANUR), ASHOKA (MASKI), or both. Staff can view and update customers in those branches. Existing Staff with a single branch retain that scope; legacy Manager accounts need Admin to change their role to Staff. New Staff passwords have the existing six-character minimum. Admin and Staff use the same email/password sign-in form; the assigned account profile determines their role. The same email/password as CISapp may be used when configured in both projects; no cross-app sign-in is performed. Creating Staff uses a temporary secondary Auth session, keeping Admin signed in.

**Calling list** shows customer name, area, phone, overdue amount, total pending, last payment date, and days since last payment. Customers without any recorded payment appear first. Then customers are ordered by oldest last payment date; the same date is ordered by highest overdue amount. Lists load 25 records per page. There is no search or duplicate All overdue list. Critical missed promises appear first; other records retain last-payment and amount ordering. Cards also show the oldest unpaid overdue invoice due date, with day counts red after three days.

Staff can save Unreachable or Promised payment with reference amount and notes. Responses are shared across all Staff. Unreachable hides the customer until the next daily update. Promises are held until their date and remain in the view-only Promised list. After the date, no receipt means a red CRITICAL record at the top of Call now. A positive cash receipt recorded after the promise clears the hold and critical flag at the next noon update; partial overdue balances return as normal calls. Critical records permit notes only so a new response cannot hide them. When overdue is cleared, the active calling record disappears at the next noon copy. Payments must be entered in CISapp.

**Follow-ups** retains existing follow-up notes and shows days since the last normal order. The existing automatic threshold is ten days, including customers with no normal order after a source check. **Remove from follow-ups** persistently hides a customer from this list. It does not remove unpaid calling work, delete the CISapp customer, or delete historical follow-up records. Admin can restore it from Removed. A new order does not undo a deliberate removal.

## When data is checked

The automatic CISapp check is scheduled once daily at **12:00 PM IST (06:30 UTC)**. There is no manual Check action. Normal login, reopening the app, switching tabs, saving a promise, and refreshing a list read Salesapp only.

The CISapp-hosted worker sends a saved-summary copy once daily at noon IST. There is no request queue or five-minute polling. A transaction lease prevents overlapping copies and a successful day is not repeated. CISapp builds a frozen summary at 11:58 AM IST; Salesapp receives it at noon. Payments after that snapshot are included in the following day’s snapshot. Staff can use the saved data at any time.

## Financial calculation and reads

CISapp reads source financial records once daily at 11:58 AM IST using a consistent read snapshot and writes compact per-customer facts. Changes during the day do not trigger summary rebuilds. The daily copy reads only this saved generation and initialization metadata. Repeated successful runs are skipped. A busy day avoids repeated summary recalculation; a full daily scan is not guaranteed cheaper than event-driven updates on a quiet day. Normal login, reopening, branch filters and promises read Salesapp only. Staff work and dismissed order follow-ups survive a new copy. Source-confirmed zero overdue removes records from active calling views. Firestore still charges daily source/saved-summary reads, Salesapp listeners, writes and applicable index/security reads.

## Worker configuration

The worker runs in CISapp as copyCisCollectionsToSales. Its dedicated keyless identity has user-approved read-only access to CISapp and read/write access to Salesapp, limited to each default database. No source password, staff password, private key, shared sign-in session or project-admin role is required. App login remains manual Salesapp login. Sign-in survives refresh within the same tab using session persistence; explicit logout clears it.

The password-based GitHub sync schedule is retired. Legacy import scripts remain historical and must not be run alongside the summary push. Frontend public Firebase configuration remains required for building the apps.

## Local validation

Use the demo-salesapp Auth and Firestore emulators for all synthetic accounts and balances. No test needs production financial writes.

~~~powershell
npm.cmd install
npm.cmd run build
npm.cmd test
npx.cmd -y firebase-tools@latest emulators:exec --project demo-salesapp --only firestore,auth "npx vitest run tests/calling.rules.test.ts tests/spark.rules.test.ts tests/manager.rules.test.ts"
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
