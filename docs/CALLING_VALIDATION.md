# Calling release validation

Validated on 2 December 2026. Final behavior follows the user's manual-login instruction: Admin and Staff sign in to Salesapp, no cross-app Admin bridge is published, and a full page reload requires signing in again. Existing Salesapp account passwords are unchanged. Matching CISapp credentials must be configured separately.

## Verification

- Final TypeScript/Vite production build passed; approximately 778 kB JavaScript before gzip, 235 kB gzip. The bundle-size warning is nonfatal.
- Final ordinary unit regression run: 76 passed. Emulator-only suites are exercised separately.
- Firestore calling/rules/sync and legacy Spark/Manager emulator suites previously passed all 73 checks. The same protected rules also compiled successfully during production deployment.
- Production PWA check passed: standalone manifest, 192/512px icons, service-worker registration, static-only cache, and offline shell reopening while external auth/data services were blocked.
- Browser tests cover manual Admin and Staff sign-in, reload sign-out, no CISapp browser requests, both-branch Admin defaults/filtering, Staff creation, mobile layouts, promises, persistent follow-up dismissal, icon-only logout, and install instructions/prompt.
- The first updated browser run passed three tests; its older Staff reload step expected a persistent login and failed. It was corrected to sign in again before verifying persistent follow-up dismissal.
- No demo production financial records or source financial writes were made. Local emulator fixtures and screenshots are ignored by Git.

## Production dependencies

Salesapp rules and indexes have been deployed. The scheduled/manual worker still needs the four Admin credentials documented in README in GitHub Actions secrets. Those secret names were absent during release inspection, so no initial source reconciliation was performed. Noon refresh and queued staff checks must not be represented as operational until configured and successfully exercised.

Automatic approval review rejected provisioning cross-project IAM and replacing the source Admin check with keyless IAM authorization. That model was not deployed; the original password-authenticated Admin worker remains. The user then requested manual app login, superseding the proposed cross-app sign-in bridge.

CISapp dev commits were already contained in main b3cb474. Its main frontend was rebuilt and redeployed without adding the superseded bridge or overwriting the older dirty working copy.
