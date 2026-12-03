Unified sign-in: the login page has one email/password form. The trusted account profile determines Admin or Staff access automatically. The browser tests sign in both roles without selecting a mode.

Current behavior (3 December 2026): manual sign-in uses browser session persistence. Admin and Staff remain signed in after refresh in the same tab. Explicit logout clears sign-in and remains logged out after refresh. Earlier in-memory/reload-sign-out notes below describe previous releases.

# Calling release validation

Validated on 2 December 2026. Final behavior follows the user's manual-login instruction: Admin and Staff sign in to Salesapp, no cross-app Admin bridge is published, and a full page reload requires signing in again. Existing Salesapp account passwords are unchanged. Matching CISapp credentials must be configured separately.

## Verification

- Final TypeScript/Vite production build passed; approximately 778 kB JavaScript before gzip, 235 kB gzip. The bundle-size warning is nonfatal.
- Final ordinary unit regression run: 76 passed. Emulator-only suites are exercised separately.
- Firestore calling/rules/sync and legacy Spark/Manager emulator suites previously passed all 73 checks. The same protected rules also compiled successfully during production deployment.
- Production PWA check passed: standalone manifest, 192/512px icons, service-worker registration, static-only cache, and offline shell reopening while external auth/data services were blocked.
- Browser tests cover manual Admin and Staff sign-in, reload sign-out, no CISapp browser requests, both-branch Admin defaults/filtering, Staff creation, mobile layouts, promises, persistent follow-up dismissal, icon-only logout, and install instructions/prompt.
- Final browser run: all four tests passed, including manual Admin login and sign-out on full reload. Persistent follow-up dismissal was verified after signing in again.
- No demo production financial records or source financial writes were made. Local emulator fixtures and screenshots are ignored by Git.

## Summary push release

The source summary functions and scheduled push replaces the unconfigured password-based GitHub worker. On 2 December 2026 the user explicitly approved the dedicated cross-project database permissions. They do not change manual login or Authentication roles. The source worker maintains compact per-customer summaries; the noon copy does not query invoice/payment history.

Four Firestore emulator checks passed for canonical due-date balances, day rollover without source rereads, legacy invoice-linked payments, deletion, credit-policy guards, promise preservation, confirmed-payment removal, daily-only gating and source-read gating. Deployment status and live verification are recorded in CISapp docs/SALES-COLLECTIONS-COPY.md.

Noon-only update: Log call now saves promises only; manual Check controls, request subscriptions, request permissions, source importer and preflight code are removed. Existing historical data is retained. Installation controls disappear when installed, including after reload. Generated follow-up notes and explanatory footer text are hidden. Payment-after-copy behavior is covered by an emulator test: unchanged today, removed after the next noon copy when fully paid.

Noon-only release checks passed: 71 ordinary unit tests, 24 calling security-rule tests, all four browser tests, the production PWA test and four CISapp summary/copy emulator cases. Browser fixtures are isolated from preceding rule tests. No production test customers, payments or invoices were created.

## Shared queue update — 3 December 2026

The shared queue supports Unreachable and Promised payment. Promised is view only; overdue promises become red CRITICAL records first in Call now until a positive receipt recorded after the promise is copied at noon. Search and the duplicate All overdue view are removed. Customer cards show name/area together, branch labels only, and three fact tiles including oldest unpaid due date.

Validation: production build, 11 queue unit cases, 25 permission emulator cases, three CISapp snapshot/copy emulator cases, and browser coverage for shared responses and critical views. Existing live rows received only the new metadata fields, with update-time preconditions; balances and Staff responses were preserved.
