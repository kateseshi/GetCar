# GetCar — luxury car rental in Almaty (Design Patterns)

A university project: a car rental website for Almaty with an interactive
catalog, online booking, accounts and notifications, built around five design
patterns (Singleton, Observer, Strategy, Decorator, Factory).

Built with Astro 7, React 19, TypeScript (strict), Tailwind CSS v4,
shadcn/ui (Radix) and Lucide, with a small Node server and SQLite for accounts.

- Specification: `GetCar_Technical_Specification.docx`
- Build plan: `PLAN.md`
- Security and test reports: `reports/SECURITY.md`

## Team

| Name | Enrollment No. |
|---|---|
| Nurmash Aibar | 41093 |
| Bakytzhan Erzhan | 40653 |
| Rustem Zamanbek | 40804 |

## Requirements

- Node.js 22.23 or newer (developed on 26.15)

## Run

```sh
npm ci              # or: npm install
npm run dev         # http://localhost:4321
npm run build       # production build
npm run preview     # serve the production build
```

## Check

```sh
npm run check       # type-check (astro check)
npm run lint        # ESLint, including security rules
npm test            # unit and component tests (Vitest)
npm run coverage    # tests with coverage; fails below 80%
npm run e2e         # build, then browser and accessibility tests (Playwright, axe)
```

Results at hand-in: 64 unit and component tests and 24 browser tests pass
(Chromium, WebKit and iPhone-sized WebKit), coverage 93% of statements,
0 ESLint problems, 0 Semgrep findings, 0 `npm audit` vulnerabilities,
0 axe accessibility problems.
Firefox could not be started on the test PC.

## Where the design patterns are

| Pattern | File |
|---|---|
| Singleton + Observer | `src/lib/eventHub.ts` (used by `src/components/ShopBrowser.tsx`) |
| Strategy | `src/lib/rateStrategies.ts` (cards, car pages, calculator, booking price) |
| Decorator | `src/lib/withMileageAllowance.ts` |
| Factory | `src/components/createVehicleCard.tsx` |

## Accounts and booking

The marketing pages are static. Sign-in, booking, notifications and the profile
run on a small Node server (`@astrojs/node`) with a SQLite database (Node's
built-in `node:sqlite`, so nothing extra to install).

- Database file: `data/getcar.db`, created on first use and ignored by git.
  Set `GETCAR_DB_PATH` to use another file.
- Run the built site: `npm run build`, then `node dist/server/entry.mjs`
  (`npm run preview` also works).
- Passwords are hashed with scrypt; sessions are random tokens in an HttpOnly
  cookie and only their SHA-256 hash is stored. Cross-site form posts are
  rejected (`security.checkOrigin`), and repeated failed logins are blocked
  for 15 minutes.
- No payment is taken online: bookings are paid at pickup.
- Browser tests (`npm run e2e`) use a fresh throwaway database and
  `example.test` accounts made up for each run.

## Hero animation

The home page hero plays a one-time intro (spotlights, cars driving in, text
rising in). A standalone copy that opens by double-clicking is in
`hero-animation/hero-animation.html`.
