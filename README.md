# GetCar — luxury car rental in Almaty (Design Patterns)

A university project: a car rental website for Almaty with an interactive
catalog, online booking, accounts, payment in test mode, a staff page and a map
of the office, built around five design patterns (Singleton, Observer, Strategy,
Decorator, Factory). Two more joined them later: State for the bookings and an
Adapter to the bank.

Built with Astro 7, React 19, TypeScript (strict), Tailwind CSS v4,
shadcn/ui (Radix) and Lucide, with a small Node server and SQLite for accounts.

- Defence video (12 minutes): https://youtu.be/f48e0U_txUw
- Slides: [GetCar_Presentation.pptx](GetCar_Presentation.pptx)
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

Results at hand-in: 160 unit and component tests and 39 browser tests pass
(Chromium, WebKit and iPhone-sized WebKit), coverage 97% of statements,
0 ESLint problems, 0 Semgrep findings, 0 `npm audit` vulnerabilities,
0 axe accessibility problems.
Firefox could not be started on the test PC.

## Where the design patterns are

| Pattern | File |
|---|---|
| Singleton + Observer | `src/lib/eventHub.ts` (two listeners: `src/components/ShopBrowser.tsx` updates the cards, `src/lib/urlSync.ts` keeps the filters in the page address) |
| Strategy | `src/lib/rateStrategies.ts` (cards, car pages, calculator, booking price) and `src/lib/server/banks.ts` (ways to pay) |
| Decorator | `src/lib/withMileageAllowance.ts` |
| Factory | `src/components/createVehicleCard.tsx` |
| State | `src/lib/bookingStates.ts` (what can be done with a booking; asked by the server and by the account, payment and staff pages) |
| Adapter | `src/lib/server/halyk.ts` (makes the bank's system fit the `Bank` interface in `banks.ts`) |

## Accounts and booking

The marketing pages are static. Sign-in, booking, payment, notifications, the
profile and the staff page run on a small Node server (`@astrojs/node`) with a
SQLite database (Node's built-in `node:sqlite`, so nothing extra to install).

- Database file: `data/getcar.db`, created on first use and ignored by git.
  Set `GETCAR_DB_PATH` to use another file. An older database is upgraded at the
  first start and keeps its data (`MIGRATIONS` in `src/lib/server/db.ts`).
- Run the built site: `npm run build`, then `node dist/server/entry.mjs`
  (`npm run preview` also works).
- Passwords are hashed with scrypt; sessions are random tokens in an HttpOnly
  cookie and only their SHA-256 hash is stored. Cross-site form posts are
  rejected (`security.checkOrigin`), and repeated failed logins are blocked
  for 15 minutes.
- Car pages show which days are booked, but never by whom.
- Customers can delete their account with everything that belongs to it. The
  Privacy page says what is stored and why.
- Browser tests (`npm run e2e`) use a fresh throwaway database and
  `example.test` accounts made up for each run.

## Online payment (test mode)

Customers pay online or at pickup. No real money moves. There are two ways to pay
online:

- **Halyk Bank:** the bank's real payment page in its public test mode, with the
  bank's made-up test card, which the site shows. The card is typed on the bank's
  page, so GetCar never sees it. This needs the internet.
- **Practice card:** always works, or is always declined. It needs no internet, so
  payment can be shown anywhere.

When the customer comes back, the server asks the bank what happened. Cancelling a
paid booking sends the money back. The test shop and card are in
`src/lib/server/halyk.ts`. The card expires in January 2027: after that, copy a
newer one from <https://epayment.kz/docs/Test-credentials>.

## Staff page

`/admin/` shows every booking and customer. Staff cancel bookings there and record
when a car is picked up and brought back. Everyone else gets "Page not found".
Someone becomes an admin only on the computer that runs the site, never through the
website. They sign up first, then run:

```sh
node scripts/make-admin.mjs you@example.com            # give the role
node scripts/make-admin.mjs you@example.com --remove   # take it away
```

## Office and map

The Contact page has a map of the office (Leaflet, with map pictures from
OpenStreetMap). The address, its place on the map and the opening hours are in
`src/data/office.ts`, and every page takes them from there.

## Link previews and search engines

Every page has a title, a description and a picture for links shared in
WhatsApp, Telegram and other apps. Car pages use the car's own photo.
`npm run build` also writes `robots.txt` and `sitemap-index.xml` for search
engines. Sign-in, booking and account pages stay out of search results.

All of this needs the site's public address. Set `SITE_URL` when building for a
real server (the default is `http://localhost:4321`):

```sh
SITE_URL=https://example.com npm run build                 # macOS, Linux
$env:SITE_URL = "https://example.com"; npm run build       # Windows PowerShell
```

## Hero animation

The home page hero plays a one-time intro (spotlights, cars driving in, text
rising in). A standalone copy that opens by double-clicking is in
`hero-animation/hero-animation.html`.
