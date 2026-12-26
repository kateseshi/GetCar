# GetCar security and quality report (spec §7.4)

Run on 26 December 2026, on branch `setup/phase-0`. Re-run before submission with the commands below.

## Summary

| Check | Tool | Result |
|---|---|---|
| Static analysis (lint + security rules) | ESLint 10, typescript-eslint, eslint-plugin-security, eslint-plugin-astro, eslint-plugin-react-hooks | 0 errors, 0 warnings, after fixes (see below) |
| Static analysis (SAST) | Semgrep 1.190, rule sets `p/typescript`, `p/react`, `p/javascript`, `p/secrets` | 110 rules, 82 files, **0 findings** |
| Dependency vulnerabilities | `npm audit` | **0 vulnerabilities**, after three overrides (see below) |
| Secrets and payment data | Pattern search of source, built site and the full git history | None found |
| Types | `astro check` | 0 errors, 0 warnings, 1 hint (a deprecated helper in `eslint.config.js`) |
| Unit and component tests | Vitest | 160 / 160 passed. Coverage: 96.9% of statements, 92.97% of branches (minimum 80%) |
| Browsers (production build) | Playwright | 39 / 39 passed in Chromium, WebKit (Safari engine) and WebKit on an iPhone 13 viewport. Firefox not run, see below |
| Accessibility | axe-core, run inside the browser tests | 0 problems on the public, sign-in, sign-up, booking, payment, account, notification and staff pages |

Raw outputs: [eslint.json](eslint.json), [semgrep.json](semgrep.json), [npm-audit.json](npm-audit.json), [screenshots/](screenshots/).

## Attack surface

The home, catalog, car and information pages are static. Sign-in, sign-up, booking, payment, account, notification and staff pages run on a small Node server with an SQLite database. No third-party scripts run on the site. Two outside services are used: Halyk Bank's test mode for online payment, and OpenStreetMap for the pictures of the map on the Contact page.

**Data stored:** name, email, optional phone, password hash, bookings (with the times of pickup and return), payments (amount, number and state) and notifications, in `data/getcar.db`. The file is ignored by git. Card numbers are typed on the bank's page and never reach GetCar. The Privacy page tells customers the same.

| Entry point | Protection |
|---|---|
| Passwords | scrypt with a random 16-byte salt, compared in constant time. An unknown email takes as long to check as a wrong password. |
| Sessions | Random 32-byte token in an `HttpOnly`, `SameSite=Lax` cookie, also `Secure` over HTTPS. The database keeps only its SHA-256 hash. Sessions end after 30 days, at sign-out, and on other devices after a password change. |
| Sign-in attempts | 5 failures in 15 minutes block that email or IP address. |
| Forms (Astro Actions) | Every field is validated on the server with Zod. Posts from other websites are rejected (`security.checkOrigin`). |
| Database | Parameterised queries only. |
| Bookings | The server recomputes the price and checks dates and overlaps in one transaction. People can see and cancel only their own bookings. |
| `?next=` after sign-in | Same-site paths only (finding 7). |
| Staff pages (`/admin/`) | One check in `src/middleware.ts` covers every page under `/admin/`: signed-out visitors go to sign-in, everyone else gets "Page not found". Each staff action checks the role again on the server. The role is given only by `scripts/make-admin.mjs` on the computer that runs the site. |
| Online payment | The amount comes from the database, never from the form. The server asks the bank for the result and compares the number, amount, currency and shop, so a made-up "I have paid" link does nothing. A booking can be paid only once (a unique index in the database), and only its owner can open its payment page. |
| Payment return address | Built from the `Origin` header that the browser sends with the form. Pages on other sites can't change it, and forms from other sites are rejected before. |
| Deleting an account | Asks for the password. Refused during a rental or while money is on its way. Removes the account with its sessions, bookings, payments and notifications in one step. |
| `GET /api/availability/{car}` | Returns only the booked dates of a car, never who booked it. |
| `GET /api/session` | Returns only the signed-in person's own first name, unread count, and whether to show the Admin link. |
| Catalog search and link filters | The query is cut to 100 characters, matched in memory and escaped by React. Category and rental length must be known values. |

- **No raw HTML from people:** there is no `dangerouslySetInnerHTML`, `set:html` or `eval` in the source, and an ESLint rule blocks `dangerouslySetInnerHTML`. The map (`src/lib/officeMap.ts`) sets three fixed pieces of HTML: its pin, its label and one button. Nothing that anyone typed ends up in them.
- **Network calls:** the browser calls the site's own `/api/session` and `/api/availability/…`, and loads map pictures from `tile.openstreetmap.org` on the Contact page. OpenStreetMap then sees the visitor's IP address and the site's address. The server calls only the bank's two test addresses, and waits 5 seconds at most. It sends the amount, a payment number and a made-up name and email, never the customer's.
- **Links to other sites:** 2GIS and Google Maps (Contact page) and the bank's list of test cards (payment page).
- **No secrets:** no `.env` files in the repository. The code reads two environment variables: `GETCAR_DB_PATH`, used only on the server, and `SITE_URL`, the public address of the site, read during the build. The key of the test shop in `src/lib/server/halyk.ts` is not a secret: the bank publishes it for everyone who tries out its test mode.

## Findings and fixes

| # | Finding | Severity | Action |
|---|---|---|---|
| 1 | `npm audit`: `css-what` ≤ 8.0.0 (GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942, GHSA-9j36-46c5-8qff), reached through `astro → svgo → css-select`. npm's only fix was downgrading Astro to v5. | Moderate. Not reachable: `svgo` runs only if Astro's SVG optimisation is enabled, and it is not. It never ships to the browser. | Forced the patched `css-what@^8.1.0` with an `overrides` entry in `package.json`. Checked that `svgo` still optimises SVGs with complex selectors. |
| 2 | ESLint `no-irregular-whitespace` (error): literal non-breaking spaces in `formatPrice`. `security/detect-unsafe-regex` on its grouping regex. | Low | Rewrote `formatPrice` with an explicit `\u00a0` and a loop instead of a regex. Output unchanged; tests pass. |
| 3 | `security/detect-object-injection` (7 places) in `RateCalculator`, `createVehicleCard`, `CategoryTiles`, `BookingForm`, `booking.ts` | False positive | The keys are TypeScript unions (`'day' \| 'week'`, the four categories, the date problems), never free text: values from a link are checked against the list first (see finding 8). Each line is marked with the reason; the rule stays on. |
| 4 | `security/detect-non-literal-fs-filename` in `images.ts` and `db.ts` | False positive | The paths come from constants, catalog slugs and server settings, never from a request. Marked with the reason. |
| 5 | Browser test found that the **production build showed the "Photo coming soon" placeholder for every image**. `images.ts` located `public/` relative to its own file, which moves after bundling. | Functional bug | `images.ts` now resolves `public/` from the project folder. The built pages now use all 19 photos, and the browser test fails if any card shows the placeholder. |
| 6 | `shadcn` (a CLI for adding components) was a runtime dependency | Hygiene | Moved to `devDependencies`. |
| 7 | **Open redirect after sign-in and sign-up.** `?next=/<tab>/evil.example` passed the check, because browsers drop the tab and read the rest as another website. A crafted link could send someone to a fake site right after signing in. The same link with a line break gave a 500 error. | Medium. Needs the person to open a crafted link. | `safeNext` in `src/lib/server/forms.ts` now resolves the path the way a browser does and rejects anything that leaves the site. Covered by the "safe redirects" unit test and checked on the production build. |
| 8 | **A made-up rental length in a catalog link broke the prices.** `/cars/?trip=toString` passed the check `value in rateStrategies`, which also accepts names that every object has, so each price showed "NaN ₸". | Functional bug | `isTrip` in `src/lib/rateStrategies.ts` now compares with the list of rental lengths. Covered by the "ignores unknown values in the link" unit test (23 December 2026). |
| 9 | `npm audit`: `domutils` ≤ 4.0.2, reached through `astro → svgo → css-select` (five advisories, among them GHSA-42h4-gpjh-8xhf, GHSA-pvqx-4ghw-x6gp and GHSA-f3vc-4w2g-4762). Again, npm's only fix was downgrading Astro to v5. | High by npm's rating. Not reachable, for the same reason as finding 1. | Forced `domutils@^4.1.0` and the matching `css-select@^7.0.0` in `overrides`. Checked that `svgo` gives the same output as before. |
| 10 | **After paying, the built site could send the customer to `http://localhost:4321`** instead of the address they were using, because behind a web server the site doesn't know its own address. | Functional bug, found by the browser tests | The return address now comes from the customer's browser (`siteAddress` in `src/actions/index.ts`). |
| 11 | The booking page of a car that doesn't exist answered with a server error (500) | Functional bug | It now answers "Page not found" (404). Covered by a browser test. |
| 12 | Emails and IP addresses of failed sign-ins stayed in memory until the server was restarted | Low (privacy) | They are forgotten after 15 minutes, when they no longer count. Covered by a unit test. |
| 13 | **The server accepted two staff steps that the staff page never offers:** "Picked up" and "Cancel" for a booking whose days had passed without a pickup. The page and the server each had their own copy of the rules, and the copies had drifted apart. | Functional bug. Needs an admin and a hand-made request. | The rules are now written once, in `src/lib/bookingStates.ts`, and both the pages and the server ask there. A unit test tries every step in every state. |

## Known limits

- **Security headers:** the server-rendered pages send `X-Frame-Options`, `X-Content-Type-Options` and `Referrer-Policy`. The static pages do not, and no page has a Content Security Policy yet.
- **Address:** forms need HTTPS. On a plain `http://` address other than `localhost`, they are refused with a 403, because the server can't tell them from forged ones.
- **Payment is a test:** anyone can "pay" with the practice card. Before taking real money, remove it and use the bank's own keys for the company, kept in the environment. The bank's test card shown on the site expires in January 2027.
- **No limit on sign-ups or bookings:** one person can create many accounts or book many cars. Accepted for a local demo; review before going online.
- **Sign-in limit is kept in memory:** it resets when the server restarts.
- **No password reset or email confirmation:** the site does not send email.

## Not covered

- **Firefox:** Playwright's Firefox does not start on this PC. Windows reports a "side-by-side configuration" error, usually a missing Microsoft Visual C++ runtime. Install it (admin), then run `npx playwright test --project=firefox`, or check the site by hand in Firefox.
- **Real Safari on macOS / iOS:** WebKit was tested on Windows through Playwright. It is the same engine, but not Apple's Safari build.
- **`.astro` templates and Semgrep:** 30 of the 82 scanned files are `.astro` files, which Semgrep's TypeScript and React rules do not cover. ESLint (`eslint-plugin-astro`) and the browser tests cover them.
- **HTTPS and HSTS:** these depend on the host the site is deployed to, which is not chosen yet.

## How to re-run

```powershell
npm run lint
npm audit
semgrep scan --metrics=off --config p/typescript --config p/react --config p/javascript --config p/secrets src tests e2e scripts
npm run coverage
npm run e2e
```

Semgrep is installed with `pip install semgrep`. `npm run e2e` builds the site and serves it on port 4322; `npx playwright install` downloads the browsers on a new machine.
