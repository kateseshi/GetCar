// Browser checks of the production build (NFR compatibility: Chrome, Firefox, Safari).
// Runs `astro build` + `astro preview` on port 4322 so it never clashes with `npm run dev`.
import { defineConfig, devices } from '@playwright/test';

// A fresh throwaway database for every run. Kept in the environment, so that every
// test process uses the same one (e2e/people.ts needs it to make someone an admin).
process.env.E2E_DB_PATH ??= `reports/tmp/e2e-${Date.now()}.db`;

export default defineConfig({
	testDir: 'e2e',
	outputDir: 'reports/tmp/playwright',
	fullyParallel: true,
	reporter: [['list'], ['html', { outputFolder: 'reports/playwright', open: 'never' }]],
	use: { baseURL: 'http://localhost:4322' },
	webServer: {
		command: 'npm run build && npx astro preview --port 4322',
		url: 'http://localhost:4322',
		timeout: 180_000,
		reuseExistingServer: false,
		env: { GETCAR_DB_PATH: process.env.E2E_DB_PATH },
	},
	projects: [
		{ name: 'chromium', use: { ...devices['Desktop Chrome'] } },
		{ name: 'firefox', use: { ...devices['Desktop Firefox'] } },
		{ name: 'webkit', use: { ...devices['Desktop Safari'] } },
		{ name: 'mobile-webkit', use: { ...devices['iPhone 13'] } },
	],
});
