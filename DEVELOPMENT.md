# Development and live releases

D:/SALESapp is the dev checkout for testing. It was fast-forwarded to the live origin/main before these changes. Dev will intentionally be ahead while features await approval.

Main must match live users. Ask explicit user permission before every merge into main; earlier permission does not authorize a later merge. Keep old feature/release branches as history, not active workspaces.

From a separate clean checkout matching latest origin/main, run npm run deploy:main. New retry permissions and indexes must be deployed before the frontend; the noon-copy backend changes live in CISapp dev and must be released together. No automatic production deployment from dev.
