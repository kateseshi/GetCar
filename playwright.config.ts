// Browser checks of the production build (NFR compatibility: Chrome, Firefox, Safari).
// Runs `astro build` + `astro preview` on port 4322 so it never clashes with `npm run dev`.
import { defineConfig, devices } from '@playwright/test';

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
		// A fresh throwaway database for every run.
		env: { GETCAR_DB_PATH: `reports/tmp/e2e-${Date.now()}.db` },
	},
	projects: [
		{ name: 'chromium', use: { ...devices['Desktop Chrome'] } },
		{ name: 'firefox', use: { ...devices['Desktop Firefox'] } },
		{ name: 'webkit', use: { ...devices['Desktop Safari'] } },
		{ name: 'mobile-webkit', use: { ...devices['iPhone 13'] } },
	],
});
