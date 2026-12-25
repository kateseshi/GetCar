import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

import { expect, type Browser, type Page } from '@playwright/test';

/** Throwaway test accounts: example.test addresses, made up for every run, in the run's own database. */
export const TEST_PASSWORD = 'getcar-e2e-test-pass';
export const testEmail = (tag: string) => `e2e-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`;

/** Each browser books its own block of days, so that parallel runs don't clash. The blocks are 40 days apart. */
export const dayOffset = (project: string) => 10 + 40 * Math.max(0, ['chromium', 'firefox', 'webkit', 'mobile-webkit'].indexOf(project));
export const isoDay = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

/** Waits until every React island on the page has loaded (Astro removes the ssr attribute). */
export const hydrated = (page: Page) => page.waitForFunction(() => document.querySelectorAll('astro-island[ssr]').length === 0);

/** A person with their own browser window, who has just signed up and landed on `next`. */
export async function newPerson(browser: Browser, name: string, next: string) {
	const context = await browser.newContext();
	const page = await context.newPage();
	const email = testEmail(name.toLowerCase().replace(/[^a-z]+/g, '-'));
	await page.goto(`/signup/?next=${encodeURIComponent(next)}`);
	await page.getByLabel('Full name').fill(name);
	await page.getByLabel('Email').fill(email);
	await page.getByLabel('Password').fill(TEST_PASSWORD);
	await page.getByRole('button', { name: 'Create account' }).click();
	await expect(page).toHaveURL(next);
	return { context, page, email };
}

/** Runs the real command that makes someone an admin, on the database of this test run. */
export function makeAdmin(email: string): string {
	const env = { ...process.env, GETCAR_DB_PATH: resolve(process.env.E2E_DB_PATH!) };
	return execFileSync(process.execPath, ['scripts/make-admin.mjs', email], { env, encoding: 'utf8' });
}
