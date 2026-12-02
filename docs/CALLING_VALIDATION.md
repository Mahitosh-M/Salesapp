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

The source summary functions and scheduled push replace the unconfigured password-based GitHub worker. On 2 December 2026 the user explicitly approved the dedicated cross-project database permissions. They do not change manual login or Authentication roles. The source worker maintains compact per-customer summaries; the noon/manual copy does not query invoice/payment history.

Four Firestore emulator checks passed for canonical due-date balances, day rollover without source rereads, legacy invoice-linked payments, deletion, credit-policy guards, promise preservation, confirmed-payment removal, queued Staff checks and source-read gating. Deployment status and live verification are recorded in CISapp docs/SALES-COLLECTIONS-COPY.md.
