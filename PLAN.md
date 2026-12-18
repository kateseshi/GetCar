# GetCar — Step-by-Step Build Plan

Based on `GetCar_Technical_Specification.docx`. Right now `C:\GetCar` holds only the spec: there is no code yet, and Node.js/npm is not installed on this PC. So this plan builds the site from scratch so that it matches the spec exactly.

Each step ends with a **Done when** check. The spec IDs (FR-xx, TC-xx) are noted so you can trace every requirement.

---

## Phase 0 — Environment

**Step 1. Install tools**
- Install Node.js LTS (22.x). This also installs npm. Run `winget install OpenJS.NodeJS.LTS`, then restart the terminal.
- Run `git init` in `C:\GetCar` and add a `.gitignore` (`node_modules`, `dist`, `.astro`, `coverage`).
- **Done when:** `node -v` and `npm -v` both print versions.

**Step 2. Create the Astro project (spec §1.4)**
- `npm create astro@latest .` → choose the minimal template, TypeScript *strict*.
- `npx astro add react` (React 19) and `npx astro add tailwind` (Tailwind v4 via Vite plugin).
- `npx shadcn@latest init` → then add only the components you need: `button`, `input`, `select`, `toggle-group`, `badge`, `card`. You don't need all 54.
- `npm i lucide-react`
- **Done when:** `npm run dev` serves a blank page with no errors.

**Step 3. Folder structure**
```
src/
  data/cars.ts              ← Car type, cars[], formatPrice()
  lib/eventHub.ts           ← Singleton + Observer
  lib/rateStrategies.ts     ← Strategy
  lib/withMileageAllowance.ts ← Decorator
  components/createVehicleCard.tsx ← Factory → VehicleCard
  components/ShopBrowser.tsx ← catalog island (filter/search/sort/trip)
  components/Header.astro, Footer.astro, Hero.astro, HowItWorks.astro
  layouts/BaseLayout.astro
  pages/index.astro, cars/index.astro, cars/[slug].astro,
        about.astro, faq.astro, contact.astro
tests/                      ← Vitest + RTL
```

---

## Phase 1 — Data layer (spec §5.2)

**Step 4. `src/data/cars.ts`**
- `Car` interface: `slug, name, category, subtitle, price, exterior, badge, seats, transmission, fuel`.
- Make `category` a union: `'Electric' | 'SUV' | 'Sedan' | 'Compact'`.
- Add 8–12 cars. They must include **Polestar 2 (48 900 ₸)**, **Toyota Yaris Cross** and **Range Rover Velar** (spec §6.1–6.2). Cover every category.
- `formatPrice(n)` → `"48 900 ₸"`. Use `Intl.NumberFormat('ru-KZ')` or a manual thin-space format.
- Put the images in `public/cars/{slug}.jpg`. Every image needs alt text (NFR accessibility).
- **Done when:** the types compile and every car has a unique slug.

---

## Phase 2 — The five design patterns (spec §4)

Write each one as a small, pure, testable module. The spec puts them all in one ShopBrowser file. Splitting them up is better for maintainability (NFR) and for TC-01…TC-09.

**Step 5. Singleton + Observer — `lib/eventHub.ts` (§4.1, §4.2)**
- `FilterEvent = { category: Category | 'All'; query: string; trip: 'day' | 'week' }`.
- `GetCarEventHub` has a `private static instance`, a `private constructor`, `static shared()`, `subscribe(listener)` (returns an unsubscribe function) and `publish(event)`.
- Add a `static resetForTests()` helper. This fixes the "shared state hurts test isolation" drawback the spec lists.

**Step 6. Strategy — `lib/rateStrategies.ts` (§4.3, FR-06/07)**
- `day: daily → { daily, label: 'per day' }`
- `week: daily → { daily: Math.round(daily*0.9/100)*100, label: 'avg. per day · 7 days' }`
- Type the keys as `type Trip = keyof typeof rateStrategies`, so adding a new tariff updates the types automatically.
- Check: 48 900 → 44 000 (44 010 rounded to the nearest 100).

**Step 7. Decorator — `lib/withMileageAllowance.ts` (§4.4, FR-08)**
- `(car) => ({ ...car, includedDistance: '100 km included daily' })`. Never mutate the input.

**Step 8. Factory — `components/createVehicleCard.tsx` (§4.5, FR-02/08/09)**
- `createVehicleCard()` returns `VehicleCard({ car, trip })`.
- The card shows: the image (linked to `/cars/{slug}/`), badge, name, category, subtitle, the price from `rateStrategies[trip]`, seats / transmission / fuel (Lucide icons), the decorated `includedDistance`, and an "Explore this car" link.
- `export const VehicleCard = createVehicleCard();` — call the factory once, at module level.

---

## Phase 3 — Catalog island (FR-03…FR-12, Use Cases 1–3)

**Step 9. `components/ShopBrowser.tsx`**
- Props: `cars: Car[]`.
- Category toggle: All cars / Electric / SUV / Sedan / Compact (FR-03). Use a shadcn `ToggleGroup`, so it works from the keyboard.
- Search input: case-insensitive match on name, category and subtitle (FR-04).
- Sort select: Featured (original order) / Price low→high / high→low (FR-05). Sort a **copy** (`[...filtered].sort`) so the original array is never changed (UC-1 postcondition).
- Trip toggle: 1 day / 7 days (FR-06).
- Controls `publish()` to the hub, and `useEffect(() => hub.subscribe(setState), [])` receives the events (Observer). Keep `sort` as separate local state, as §3.4 says.
- Results header: "N cars · Pickup in Almaty" (FR-10).
- Empty state: "No cars found" + a **Clear filters** button that resets the category and the query (FR-10/11).
- A **Reserve online** button that is `disabled` and has a note: "Online booking and payment are not available yet" (FR-12).
- Mount it in Astro with `<ShopBrowser client:load cars={cars} />`.

---

## Phase 4 — Pages & layout (FR-01, spec §6)

**Step 10. Layout, header, footer**
- `BaseLayout.astro`: `<html lang="en">`, meta tags, Tailwind.
- Header nav: **Cars, About, FAQ, Contact** (FR-01), with a mobile menu.
- Footer (§6.4): a "Browse the cars" CTA, links, `hello@getcar.kz`, Almaty, opening hours.

**Step 11. Home page `index.astro` (§6.1–6.3)**
- Hero: headline, an **Explore the cars** button (→ `/cars/`), and "from 48 900 ₸/day — Polestar 2".
- A featured cars strip with 3 cards (Polestar 2, Yaris Cross, Velar).
- How it works: **Find your fit → Choose your pickup → Enjoy the day**.

**Step 12. Catalog and detail pages**
- `/cars/` renders `ShopBrowser`.
- `/cars/[slug].astro` uses `getStaticPaths()` from `cars[]` (FR-09). It shows a large image, specs, day and week prices, the disabled Reserve button, and a back link. Add a 404 page for unknown slugs.

**Step 13. About / FAQ / Contact**
- These are simple static pages. The FAQ can use the shadcn `Accordion`. The contact page shows the email and hours only, with no form (there is no backend).

---

## Phase 5 — Design pass

**Step 14. Visual design and accessibility** (the `ui-ux-pro-max` skill can help here)
- Pick a palette and font pair that fit a car-rental product, and set them as Tailwind v4 `@theme` tokens.
- Check the NFRs: no horizontal scroll at **360 / 768 / 1440 px**, visible focus rings, labels on every control, alt text on images, and a 4.5:1 contrast ratio.

---

## Phase 6 — Testing (spec §7)

**Step 15. Set up the test tools**
- `npm i -D vitest @vitest/coverage-v8 @testing-library/react @testing-library/jest-dom @testing-library/user-event jsdom`
- `vitest.config.ts` with `environment: 'jsdom'`, plus `"test": "vitest run"` and `"coverage": "vitest run --coverage"` in `package.json`.

**Step 16. Write TC-01…TC-12**

| TC | File | What to check |
|---|---|---|
| 01 | eventHub.test.ts | `shared() === shared()` |
| 02 | eventHub.test.ts | the listener gets the event; after unsubscribe it gets no more calls |
| 03 | ShopBrowser.test.tsx | "polestar" and "POLESTAR" give the same results |
| 04 | ShopBrowser.test.tsx | SUV → only SUVs |
| 05 | ShopBrowser.test.tsx | prices are in ascending / descending order |
| 06–07 | rateStrategies.test.ts | 48 900 → 48 900 / 44 000 |
| 08 | withMileageAllowance.test.ts | `includedDistance` is set; the original object is unchanged |
| 09 | createVehicleCard.test.tsx | one `<article>` per car |
| 10 | ShopBrowser.test.tsx | "No cars found" + Clear filters resets the category and the query |
| 11 | ShopBrowser.test.tsx | Reserve online is `disabled` |
| 12 | createVehicleCard.test.tsx | `href` contains `/cars/{slug}/` |

- **Done when:** all tests pass, with ≥ 80 % coverage on `lib/` (§7.3).

**Step 17. Performance check (NFR)**
- Generate a test with 1000 cars and assert that filter + sort takes < 200 ms.

---

## Phase 7 — Security & quality (spec §7.4)

**Step 18. Static analysis**
- ESLint with `typescript-eslint` + `eslint-plugin-security`.
- Semgrep: `semgrep --config p/typescript --config p/react` (install it with `pip install semgrep`).
- Run `npm audit`.
- Save the reports in `reports/` (once by the end of week 4, and again before submission).
- Check that there are no secrets or payment data in the client code (NFR security).

**Step 19. Build & browser check**
- `npm run build && npm run preview`.
- Test manually in Chrome, Firefox and Safari (NFR compatibility). Take screenshots for §6.

---

## Phase 8 — Hand-in

**Step 20. Update the spec to match reality**
- Replace "path not specified / not verified / not run" with the real file paths, test results, coverage % and SAST results.
- Fix the small issues in the document: **"Bakytzhan Erhan" → "Erzhan"** in §11, the blank group number on the title page, the duplicated "6. Interfaces (continued)" heading, and the team contribution split.
- Write the README with the install and run steps (§8): `npm ci`, `npm run dev`, `npm run build`, `npm run preview`.
- Push to GitHub and add the repo link to §8.

---

## Out of scope (future work, spec §5.3–5.5, Appendix D)
User accounts, reservations, payments and the SQL database. Keep the "no online booking" notice until a backend exists.

## Suggested order / split for 3 people
- **Person A:** Steps 4–8 (data + patterns) + their unit tests.
- **Person B:** Steps 9, 12 (catalog island, detail page) + component tests.
- **Person C:** Steps 10–11, 13–14 (layout, static pages, design) + Steps 18–19.
- **All:** Step 20.
