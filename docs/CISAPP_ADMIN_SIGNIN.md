# Manual Admin sign-in

Salesapp uses its own Firebase email/password sign-in for Admin and Staff. No CISapp sign-in bridge, cross-app session exchange, or new cloud IAM roles are deployed. Authentication stays in memory and a full reload requires signing in again. Roles and branch access are read from the active Salesapp user profile and enforced by Firestore rules.

An Admin may use the same email/password as CISapp if the Salesapp account is configured with those credentials. Firebase passwords are project-specific; this release cannot copy or verify an unknown CISapp password. Existing Salesapp accounts and passwords are preserved.

Admin defaults to both branches. Staff keep their configured branches. The icon at the top right signs out.

The previously proposed cross-app bridge is superseded by the user's manual-login instruction. Existing linked-Admin rule protections remain intact as defense in depth; ordinary Salesapp Admin accounts require no cross-app claims.
