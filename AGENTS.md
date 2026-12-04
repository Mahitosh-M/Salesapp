# Repository workflow

- Use dev for development and testing; main represents the live app.
- Preserve local work and historical branches. Do not force-push or reset user work.
- Before each merge into main, present the tested result and obtain explicit user permission.
- After approval, merge and push main, then deploy only that exact clean origin/main commit from a separate release checkout.
- Keep the normal terminal checkout on dev. Use npm run deploy:main for releases.
