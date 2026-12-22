# GetCar security and quality report (spec §7.4)

Run on 22 December 2026, on branch `setup/phase-0`. Re-run before submission with the commands below.

## Summary

| Check | Tool | Result |
|---|---|---|
| Static analysis (lint + security rules) | ESLint 10, typescript-eslint, eslint-plugin-security, eslint-plugin-astro, eslint-plugin-react-hooks | 0 errors, 0 warnings, after fixes (see below) |
| Static analysis (SAST) | Semgrep 1.190, rule sets `p/typescript`, `p/react`, `p/javascript`, `p/secrets` | 110 rules, 55 files, **0 findings** |
| Dependency vulnerabilities | `npm audit` | **0 vulnerabilities**, after one override (see below) |
| Secrets and payment data | Pattern search of source, built site and the full git history | None found |
| Types | `astro check` | 0 errors, 0 warnings, 1 hint (a deprecated helper in `eslint.config.js`) |
| Unit and component tests | Vitest | 64 / 64 passed. Coverage: 93.52% of statements, 88.23% of branches (minimum 80%) |
| Browsers (production build) | Playwright | 24 / 24 passed in Chromium, WebKit (Safari engine) and WebKit on an iPhone 13 viewport. Firefox not run, see below |
| Accessibility | axe-core, run inside the browser tests | 0 problems on the public, sign-in, sign-up, booking, account and notification pages |

Raw outputs: [eslint.json](eslint.json), [semgrep.json](semgrep.json), [npm-audit.json](npm-audit.json), [screenshots/](screenshots/).

## Attack surface

The home, catalog, car and information pages are static. Sign-in, sign-up, booking, account and notification pages run on a small Node server with an SQLite database. There are no payments and no third-party scripts.

**Data stored:** name, email, optional phone, password hash, bookings and notifications, in `data/getcar.db`. The file is ignored by git. No card or payment data is collected.

| Entry point | Protection |
|---|---|
| Passwords | scrypt with a random 16-byte salt, compared in constant time. An unknown email takes as long to check as a wrong password. |
| Sessions | Random 32-byte token in an `HttpOnly`, `SameSite=Lax` cookie, also `Secure` over HTTPS. The database keeps only its SHA-256 hash. Sessions end after 30 days, at sign-out, and on other devices after a password change. |
| Sign-in attempts | 5 failures in 15 minutes block that email or IP address. |
| Forms (Astro Actions) | Every field is validated on the server with Zod. Posts from other websites are rejected (`security.checkOrigin`). |
| Database | Parameterised queries only. |
| Bookings | The server recomputes the price and checks dates and overlaps in one transaction. People can see and cancel only their own bookings. |
| `?next=` after sign-in | Same-site paths only (finding 7). |
| `GET /api/session` | Returns only the signed-in person's own first name and unread count. |
| Catalog search and link filters | The query is cut to 100 characters, matched in memory and escaped by React. Category and rental length must be known values. |

- **No raw HTML:** there is no `dangerouslySetInnerHTML`, `set:html`, `innerHTML` or `eval` in the source, and an ESLint rule blocks `dangerouslySetInnerHTML`.
- **Network calls:** the browser calls only the site's own `/api/session`. The only external link is `mailto:hello@getcar.kz`.
- **No secrets:** no `.env` files in the repository. The one environment variable read by the code, `GETCAR_DB_PATH`, is used only on the server.

## Findings and fixes

| # | Finding | Severity | Action |
|---|---|---|---|
| 1 | `npm audit`: `css-what` ≤ 8.0.0 (GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942, GHSA-9j36-46c5-8qff), reached through `astro → svgo → css-select`. npm's only fix was downgrading Astro to v5. | Moderate. Not reachable: `svgo` runs only if Astro's SVG optimisation is enabled, and it is not. It never ships to the browser. | Forced the patched `css-what@^8.1.0` with an `overrides` entry in `package.json`. Checked that `svgo` still optimises SVGs with complex selectors. |
| 2 | ESLint `no-irregular-whitespace` (error): literal non-breaking spaces in `formatPrice`. `security/detect-unsafe-regex` on its grouping regex. | Low | Rewrote `formatPrice` with an explicit `\u00a0` and a loop instead of a regex. Output unchanged; tests pass. |
| 3 | `security/detect-object-injection` (7 places) in `RateCalculator`, `createVehicleCard`, `CategoryTiles`, `BookingForm`, `booking.ts` | False positive | The keys are TypeScript unions (`'day' \| 'week'`, the four categories, the date problems), never user strings. Each line is marked with the reason; the rule stays on. |
| 4 | `security/detect-non-literal-fs-filename` in `images.ts` and `db.ts` | False positive | The paths come from constants, catalog slugs and server settings, never from a request. Marked with the reason. |
| 5 | Browser test found that the **production build showed the "Photo coming soon" placeholder for every image**. `images.ts` located `public/` relative to its own file, which moves after bundling. | Functional bug | `images.ts` now resolves `public/` from the project folder. The built pages now use all 19 photos, and the browser test fails if any card shows the placeholder. |
| 6 | `shadcn` (a CLI for adding components) was a runtime dependency | Hygiene | Moved to `devDependencies`. |
| 7 | **Open redirect after sign-in and sign-up.** `?next=/<tab>/evil.example` passed the check, because browsers drop the tab and read the rest as another website. A crafted link could send someone to a fake site right after signing in. The same link with a line break gave a 500 error. | Medium. Needs the person to open a crafted link. | `safeNext` in `src/lib/server/forms.ts` now resolves the path the way a browser does and rejects anything that leaves the site. Covered by the "safe redirects" unit test and checked on the production build. |

## Known limits

- **Security headers:** the server-rendered pages send `X-Frame-Options`, `X-Content-Type-Options` and `Referrer-Policy`. The static pages do not, and no page has a Content Security Policy yet.
- **Address:** forms work only on `localhost` until `security.allowedDomains` lists the site's real domain. Other addresses get a 403.
- **No limit on sign-ups or bookings:** one person can create many accounts or book many cars. Accepted for a local demo; review before going online.
- **Sign-in limit is kept in memory:** it resets when the server restarts.
- **No password reset or email confirmation:** the site does not send email.

## Not covered

- **Firefox:** Playwright's Firefox does not start on this PC. Windows reports a "side-by-side configuration" error, usually a missing Microsoft Visual C++ runtime. Install it (admin), then run `npx playwright test --project=firefox`, or check the site by hand in Firefox.
- **Real Safari on macOS / iOS:** WebKit was tested on Windows through Playwright. It is the same engine, but not Apple's Safari build.
- **`.astro` templates and Semgrep:** 24 of the 55 scanned files are `.astro` files, which Semgrep's TypeScript and React rules do not cover. ESLint (`eslint-plugin-astro`) and the browser tests cover them.
- **HTTPS and HSTS:** these depend on the host the site is deployed to, which is not chosen yet.

## How to re-run

```powershell
npm run lint
npm audit
semgrep scan --metrics=off --config p/typescript --config p/react --config p/javascript --config p/secrets src tests
npm run coverage
npm run e2e
```

Semgrep is installed with `pip install semgrep`. `npm run e2e` builds the site and serves it on port 4322; `npx playwright install` downloads the browsers on a new machine.
