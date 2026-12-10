---
name: deploy-test-build
description: Publish or update the player's test build for testers (Netlify now; Cloudflare Pages with Access when only invited people may open it). Use only when the owner asks in this session for the test build to go online.
---

# Deploy the test build

Only when the owner asked for it in this session, and never make the repo public. Only `dist/` is uploaded; anyone with the link can read the whole content bundle. Hosts, first-time setup and tester feedback: `docs/sharing.md`.

1. From a clean, pushed `main`, run the `verify` skill (at least `npm run check` and `npm test`).
2. `npm run build`. Confirm `dist/` holds `index.html`, `bundle.json`, `robots.txt` and `_headers`, and that `index.html` has the robots `noindex` meta tag. The response headers (Content-Security-Policy and the rest) come from `player/public/_headers` only.
3. **Netlify** (current host): `npx netlify-cli deploy --prod --dir dist`. If the owner's login or the linked site is missing, stop and ask the owner to drag `dist/` onto the site's Deploys page instead.
4. **Cloudflare Pages with Access** (only for a gated build): `npx wrangler pages deploy dist --project-name <name>`; the owner sets the Access policy in the dashboard (`docs/sharing.md`).
5. Open the link; the app must start and show the test-build notice.
6. Report the link, the commit it was built from and the bundle's `content_hash`. Run `npm run clean`.
