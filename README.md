# GetCar — Carsharing Website (Design Patterns)

Short-term car rental catalog for Almaty. Built with Astro 7, React 19, TypeScript (strict), Tailwind CSS v4, shadcn/ui (Radix) and Lucide.

See `GetCar_Technical_Specification.docx` for the spec and `PLAN.md` for the build plan.

## Requirements
- Node.js ≥ 22 (developed on 26.x)

## Run
```sh
npm ci           # or: npm install
npm run dev      # http://localhost:4321
npm run check    # type-check
npm run build
npm run preview
```

## Accounts and booking

The marketing pages are still static, but sign-in, booking, notifications and
the profile run on a small Node server (`@astrojs/node`) with a SQLite database
(Node's built-in `node:sqlite`, so nothing extra to install).

- Database file: `data/getcar.db`, created on first use and ignored by git.
  Set `GETCAR_DB_PATH` to use another file.
- Run the built site: `npm run build`, then `node dist/server/entry.mjs`
  (`npm run preview` also works).
- Passwords are hashed with scrypt; sessions are random tokens in an HttpOnly
  cookie and only their SHA-256 hash is stored. Cross-site form posts are
  rejected (`security.checkOrigin`), and repeated failed logins are slowed down.
- No payment is taken online: bookings are paid at pickup.
- Browser tests (`npm run e2e`) use a fresh throwaway database and
  `example.test` accounts made up for each run.
