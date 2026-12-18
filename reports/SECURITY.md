# GetCar security and quality report (spec §7.4)

Run on 18 December 2026, on branch `setup/phase-0`. Re-run before submission with the commands below.

## Summary

| Check | Tool | Result |
|---|---|---|
| Static analysis (lint + security rules) | ESLint 10, typescript-eslint, eslint-plugin-security, eslint-plugin-astro, eslint-plugin-react-hooks | 0 errors, 0 warnings, after fixes (see below) |
| Static analysis (SAST) | Semgrep 1.190, rule sets `p/typescript`, `p/react`, `p/javascript`, `p/secrets` | 110 rules, 41 files, **0 findings** |
| Dependency vulnerabilities | `npm audit` | **0 vulnerabilities**, after one override (see below) |
| Secrets and payment data | Pattern search of source, built site and the full git history | None found |
| Types | `astro check` | 0 errors, 0 warnings, 0 hints |
| Unit and component tests | Vitest | 39 / 39 passed, 100% coverage of `src/lib` and the catalog components |
| Browsers (production build) | Playwright | 15 / 15 passed in Chromium, WebKit (Safari engine) and WebKit on an iPhone 13 viewport. Firefox not run, see below |

Raw outputs: [eslint.json](eslint.json), [semgrep.json](semgrep.json), [npm-audit.json](npm-audit.json), [screenshots/](screenshots/).

## Attack surface

GetCar is a static site. It has no server code, database, accounts, cookies, payment or third-party scripts.

- **Only input:** the catalog search and the home page search bar. The search bar submits by GET to `/cars/`, the site's own page. The query is cut to 100 characters, only matched against car data in memory, and rendered by React, which escapes it. Category and rental length from the URL are accepted only if they are one of the known values.
- **No raw HTML:** there is no `dangerouslySetInnerHTML`, `set:html`, `innerHTML` or `eval` in the source, and an ESLint rule now blocks `dangerouslySetInnerHTML`.
- **No network calls:** there is no `fetch` or XHR. The only external link is `mailto:hello@getcar.kz`.
- **No secrets:** no `.env` files and no `import.meta.env` or `process.env` reads in client code.
- **Booking is off:** "Reserve online" is disabled (FR-12). No personal or payment data is collected anywhere.

## Findings and fixes

| # | Finding | Severity | Action |
|---|---|---|---|
| 1 | `npm audit`: `css-what` ≤ 8.0.0 (GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942, GHSA-9j36-46c5-8qff), reached through `astro → svgo → css-select`. npm's only fix was downgrading Astro to v5. | Moderate. Not reachable: `svgo` runs only if Astro's SVG optimisation is enabled, and it is not. It never ships to the browser. | Forced the patched `css-what@^8.1.0` with an `overrides` entry in `package.json`. Checked that `svgo` still optimises SVGs with complex selectors. |
| 2 | ESLint `no-irregular-whitespace` (error): literal non-breaking spaces in `formatPrice`. `security/detect-unsafe-regex` on its grouping regex. | Low | Rewrote `formatPrice` with an explicit `\u00a0` and a loop instead of a regex. Output unchanged; tests pass. |
| 3 | `security/detect-object-injection` (5 warnings) in `RateCalculator`, `createVehicleCard`, `CategoryTiles` | False positive | The keys are TypeScript unions (`'day' \| 'week'`, the four categories), never user strings. Each line is marked with the reason; the rule stays on. |
| 4 | `security/detect-non-literal-fs-filename` in `images.ts` | False positive | Runs only at build time, with paths defined in the same file. Marked with the reason. |
| 5 | Browser test found that the **production build showed the "Photo coming soon" placeholder for every image**. `images.ts` located `public/` relative to its own file, which moves after bundling. | Functional bug | `images.ts` now resolves `public/` from the project folder. The built pages now use all 19 photos, and the browser test fails if any card shows the placeholder. |
| 6 | `shadcn` (a CLI for adding components) was a runtime dependency | Hygiene | Moved to `devDependencies`. |

## Not covered

- **Firefox:** Playwright's Firefox does not start on this PC. Windows reports a "side-by-side configuration" error, usually a missing Microsoft Visual C++ runtime. Install it (admin), then run `npx playwright test --project=firefox`, or check the site by hand in Firefox.
- **Real Safari on macOS / iOS:** WebKit was tested on Windows through Playwright. It is the same engine, but not Apple's Safari build.
- **`.astro` templates and Semgrep:** Semgrep does not parse `.astro` files. Their frontmatter and markup are covered by ESLint (`eslint-plugin-astro`) and the browser tests.
- **HTTP security headers** (CSP, HSTS, X-Frame-Options): these depend on the host the site is deployed to, which is not chosen yet.

## How to re-run

```powershell
npm run lint
npm audit
semgrep scan --metrics=off --config p/typescript --config p/react --config p/javascript --config p/secrets src tests
npm run coverage
npm run e2e
```

Semgrep is installed with `pip install semgrep`. `npm run e2e` builds the site and serves it on port 4322; `npx playwright install` downloads the browsers on a new machine.
