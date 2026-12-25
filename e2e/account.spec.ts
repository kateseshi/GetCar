import { expect, test, type Page } from '@playwright/test';

import { OFFICE_ADDRESS } from '../src/data/office';
import { expectAccessible, expectFitsWidth } from './a11y';
import { TEST_PASSWORD, dayOffset, hydrated, isoDay, newPerson, testEmail } from './people';
import { expectNotInSearch } from './preview';

/**
 * Sign-up → booking → notification → cancel → sign-out → sign-in.
 * Uses throwaway test accounts (example.test addresses, generated per run)
 * against the throwaway database set in playwright.config.ts.
 */

/**
 * Fails the test on any console error or uncaught exception in the page.
 * A form with invalid input is answered with 400/401/403, which the browser logs;
 * those are expected here.
 */
function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	const expected = /Failed to load resource: the server responded with a status of 40[0-3]/;
	page.on('console', (message) => message.type() === 'error' && !expected.test(message.text()) && errors.push(message.text()));
	page.on('pageerror', (error) => errors.push(error.message));
	return errors;
}

/** Turns the calendar on the open car page to `day` and returns that day. */
async function calendarDay(page: Page, day: string) {
	const next = page.getByRole('button', { name: 'Next month' });
	await expect(next).toBeVisible();
	const cell = page.locator(`time[datetime="${day}"]`).first();
	while ((await cell.count()) === 0) await next.click();
	return cell;
}

test('a visitor signs up, books a car, gets notified, cancels and signs back in', async ({ page }, info) => {
	const errors = watchErrors(page);
	const email = testEmail(info.project.name);
	// Each browser books its own dates so parallel runs don't clash.
	const offset = dayOffset(info.project.name);

	// Booking while signed out leads to sign-in, then sign-up, and back to the car.
	await page.goto('/cars/ferrari-roma/');
	await page.getByRole('link', { name: 'Book this car' }).click();
	await expect(page).toHaveURL(/\/login\/\?next=%2Fbook%2Fferrari-roma%2F/);
	await expectAccessible(page);
	await expectNotInSearch(page);
	await page.getByRole('link', { name: 'Create an account' }).click();

	// Invalid input shows errors and keeps what was typed.
	await page.getByLabel('Full name').fill('E2E Driver');
	await page.getByLabel('Email').fill('not-an-email');
	await page.getByLabel('Password').fill('short');
	await page.getByRole('button', { name: 'Create account' }).click();
	await expect(page.getByText('Enter a valid email address.')).toBeVisible();
	await expect(page.getByLabel('Full name')).toHaveValue('E2E Driver');
	await expectAccessible(page);
	await expectNotInSearch(page);

	await page.getByLabel('Email').fill(email);
	await page.getByLabel('Password').fill(TEST_PASSWORD);
	await page.getByRole('button', { name: 'Create account' }).click();
	await expect(page).toHaveURL(/\/book\/ferrari-roma\/$/);
	await expect(page.getByRole('heading', { name: 'Book the Ferrari Roma' })).toBeVisible();
	await hydrated(page);

	// 7 days uses the week rate.
	await page.getByLabel('Pickup date').fill(isoDay(offset));
	await page.getByLabel('Return date').fill(isoDay(offset + 7));
	await expect(page.getByText('7+ days: 10% off')).toBeVisible();
	await expectAccessible(page);
	await expectNotInSearch(page);
	await page.getByRole('button', { name: 'Confirm booking' }).click();

	await expect(page).toHaveURL(/\/account\/\?booked=\d+/);
	await expect(page.getByText('Your booking is confirmed.')).toBeVisible();
	await expect(page.getByText(`Pickup and return at ${OFFICE_ADDRESS}`)).toBeVisible();
	const booking = page.getByRole('listitem').filter({ hasText: 'Ferrari Roma' });
	await expect(booking).toContainText('7 days');
	await expect(booking).toContainText('Confirmed');

	// The car page shows the booking at once, without a rebuild. The return day is free for the next pickup.
	await page.goto('/cars/ferrari-roma/');
	await expect(await calendarDay(page, isoDay(offset + 6))).toContainText('booked');
	await expectAccessible(page);
	await expect(await calendarDay(page, isoDay(offset + 7))).not.toContainText('booked');

	// The bell shows the unread notifications (welcome + booking).
	const bell = page.getByRole('link', { name: 'Notifications, 2 unread' });
	await expect(bell).toBeVisible();
	await bell.click();
	await expect(page.getByText('Booking confirmed: Ferrari Roma')).toBeVisible();
	await expect(page.getByText('Welcome to GetCar')).toBeVisible();
	await expectAccessible(page);
	await expectNotInSearch(page);
	await page.screenshot({ path: `reports/screenshots/${info.project.name}-notifications.jpg`, quality: 80 });
	await page.reload();
	await expect(page.getByRole('link', { name: 'Notifications', exact: true })).toBeVisible();

	// Cancelling takes two steps. Opening the question and keeping the booking changes nothing.
	await page.goto('/account/');
	const askToCancel = page.locator('summary').filter({ hasText: 'the Ferrari Roma booking' });
	const confirmCancel = page.getByRole('button', { name: 'Yes, cancel booking' });
	await expect(confirmCancel).toBeHidden();
	await askToCancel.click();
	await expect(confirmCancel).toBeVisible();
	await expect(page.getByText(/^Cancel the Ferrari Roma from .+ to .+\? This can’t be undone\.$/)).toBeVisible();
	await expectAccessible(page);
	await expectNotInSearch(page);
	await expectFitsWidth(page);
	await askToCancel.click();
	await expect(confirmCancel).toBeHidden();
	await page.reload();
	await expect(page.getByRole('listitem').filter({ hasText: 'Ferrari Roma' })).toContainText('Confirmed');

	await askToCancel.click();
	await confirmCancel.click();
	await expect(page.getByText('The booking is cancelled.')).toBeVisible();
	await expect(page.getByRole('listitem').filter({ hasText: 'Ferrari Roma' })).toContainText('Cancelled');
	await page.screenshot({ path: `reports/screenshots/${info.project.name}-account.jpg`, quality: 80, fullPage: true });

	// Sign out, then account pages need sign-in again.
	await page.getByRole('button', { name: 'Sign out' }).click();
	await expect(page).toHaveURL(/\/$/);
	await page.goto('/account/');
	await expect(page).toHaveURL(/\/login\//);

	// The cancelled days are free again, also for visitors who aren't signed in.
	await page.goto('/cars/ferrari-roma/');
	await expect(await calendarDay(page, isoDay(offset + 6))).not.toContainText('booked');
	await page.goto('/login/');

	// Wrong password, then the right one. Only once in all the tests: the site blocks an address
	// after 5 wrong passwords, and every browser here comes from the same one.
	await page.getByLabel('Email').fill(email);
	await page.getByLabel('Password').fill('wrong-password');
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page.getByText('The email or password is wrong.')).toBeVisible();
	await page.getByLabel('Password').fill(TEST_PASSWORD);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page).toHaveURL(/\/account\/$/);
	await expect(page.getByRole('heading', { name: 'Hello, E2E' })).toBeVisible();

	expect(errors).toEqual([]);
});

test('a car cannot be booked twice for the same days', async ({ browser }, info) => {
	const offset = dayOffset(info.project.name) + 20;
	const bookAs = async (tag: string) => {
		const { context, page } = await newPerson(browser, `Driver ${tag}`, '/book/bmw-i7/');
		await hydrated(page);
		await page.getByLabel('Pickup date').fill(isoDay(offset));
		await page.getByLabel('Return date').fill(isoDay(offset + 2));
		return { context, page };
	};

	const first = await bookAs('a');
	const second = await bookAs('b');
	await first.page.getByRole('button', { name: 'Confirm booking' }).click();
	await expect(first.page).toHaveURL(/\/account\/\?booked=/);

	// The second visitor's page was loaded before the first booking: the server still refuses.
	await second.page.getByRole('button', { name: 'Confirm booking' }).click();
	await expect(second.page.getByRole('alert')).toContainText('already booked');

	await first.context.close();
	await second.context.close();
});

test('a visitor deletes the account, and nothing of it is left', async ({ browser, request }, info) => {
	const { context, page, email } = await newPerson(browser, 'Leaving Soon', '/book/mclaren-artura/');
	await hydrated(page);
	const start = isoDay(dayOffset(info.project.name));
	await page.getByLabel('Pickup date').fill(start);
	await page.getByLabel('Return date').fill(isoDay(dayOffset(info.project.name) + 2));
	await page.getByRole('button', { name: 'Confirm booking' }).click();
	await expect(page).toHaveURL(/\/account\/\?booked=/);
	const bookedDays = async () => ((await (await request.get('/api/availability/mclaren-artura/')).json()).booked as { start: string }[]).map((days) => days.start);
	expect(await bookedDays()).toContain(start);

	// Nothing happens before the button is opened, and not with a wrong password.
	const section = page.getByRole('region', { name: 'Delete account' });
	await expect(section).toContainText('Your upcoming booking is cancelled.');
	const forGood = section.getByRole('button', { name: 'Delete account for good' });
	await expect(forGood).toBeHidden();
	await section.getByText('Delete my account').click();
	await section.getByLabel('Your password').fill('not-my-password');
	await forGood.click();
	await expect(section.getByRole('alert')).toHaveText('The password is wrong. Nothing was deleted.');
	await expect(section.getByRole('alert')).toBeInViewport();
	await expectAccessible(page);

	await section.getByLabel('Your password').fill(TEST_PASSWORD);
	await forGood.click();
	await expect(page).toHaveURL('/login/?deleted=1#top');
	await expect(page.getByRole('status')).toContainText('Your account is deleted');
	expect(await context.cookies()).toEqual([]);
	expect(await bookedDays()).not.toContain(start);

	// The email address is free again, and a new account with it starts empty.
	await page.getByRole('link', { name: 'Create an account' }).click();
	await page.getByLabel('Full name').fill('Back Again');
	await page.getByLabel('Email').fill(email);
	await page.getByLabel('Password').fill(TEST_PASSWORD);
	await page.getByRole('button', { name: 'Create account' }).click();
	await expect(page.getByRole('heading', { name: 'Hello, Back' })).toBeVisible();
	await expect(page.getByText('No bookings yet')).toBeVisible();
	await context.close();
});
