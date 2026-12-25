import { expect, test, type Page } from '@playwright/test';

import { formatPrice, getCarBySlug } from '../src/data/cars';
import { expectAccessible, expectFitsWidth } from './a11y';
import { dayOffset, hydrated, isoDay, makeAdmin, newPerson } from './people';
import { expectNotInSearch } from './preview';

/**
 * Paying with the practice card. These tests never open the bank's own test page, because
 * they shouldn't depend on someone else's server: tests/halyk.test.ts covers that part.
 */
const car = getCarBySlug('bentley-flying-spur')!;

/** Books two days on the open booking page, chooses to pay online, and returns the booking's number. */
async function bookToPayOnline(page: Page, offset: number): Promise<string> {
	await hydrated(page);
	await page.getByLabel('Pickup date').fill(isoDay(offset));
	await page.getByLabel('Return date').fill(isoDay(offset + 2));
	await page.getByRole('radio', { name: /^Online/ }).check();
	await expectAccessible(page);
	await page.getByRole('button', { name: 'Confirm booking' }).click();
	await expect(page).toHaveURL(/\/pay\/\d+\/$/);
	return new URL(page.url()).pathname.split('/')[2];
}

test('a customer pays online, and cancelling sends the money back', async ({ browser }, info) => {
	const { context, page } = await newPerson(browser, 'Online Payer', `/book/${car.slug}/`);
	const id = await bookToPayOnline(page, dayOffset(info.project.name));
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Pay for the ${car.name}`);
	await expect(page.getByText('Test mode: no real money moves.')).toBeVisible();
	await expect(page.getByText(formatPrice(2 * car.price), { exact: true })).toBeVisible();
	await expectAccessible(page);
	await expectNotInSearch(page);
	await expectFitsWidth(page);

	// A declined card changes nothing: the car stays booked and can be paid for at pickup.
	await page.getByRole('button', { name: 'Try a card that is declined' }).click();
	await expect(page).toHaveURL(`/pay/${id}/?back=1`);
	await expect(page.getByRole('alert')).toContainText('The payment didn’t go through, and nothing was charged.');
	await expect(page.getByRole('alert')).toBeInViewport();
	await expectAccessible(page);
	await page.getByRole('link', { name: 'pay at pickup' }).click();
	await expect(page.getByRole('status')).toContainText('Your booking is confirmed.');
	const booking = page.locator('#bookings').getByRole('listitem');
	await expect(booking).toContainText('Pay at pickup');
	await expectFitsWidth(page);

	// Paying later, from the account.
	await booking.getByRole('link', { name: `Pay online for the ${car.name} booking` }).click();
	await page.getByRole('button', { name: 'Pay with a card that works' }).click();
	await expect(page).toHaveURL(`/account/?paid=${id}#bookings`);
	await expect(page.getByRole('status')).toHaveText(`You paid for the ${car.name}. There is nothing left to pay at pickup.`);
	await expect(page.getByRole('status')).toBeInViewport();
	await expect(booking).toContainText('Paid online');

	// Nobody can pay for the same booking twice.
	await expect(booking.getByRole('link', { name: 'Pay online' })).toHaveCount(0);
	await page.goto(`/pay/${id}/`);
	await expect(page).toHaveURL(`/account/?paid=${id}#bookings`);

	await page.locator('summary').filter({ hasText: `the ${car.name} booking` }).click();
	await expect(page.getByText('Your money goes back to your card.')).toBeVisible();
	await expectAccessible(page);
	await page.getByRole('button', { name: 'Yes, cancel booking' }).click();
	await expect(page.getByRole('status')).toHaveText('The booking is cancelled. The money was sent back to the card.');
	await expect(booking).toContainText('Refunded');

	await page.goto('/account/notifications/');
	for (const title of ['Booking confirmed', 'Payment received', 'Booking cancelled', 'Money sent back']) {
		await expect(page.getByText(`${title}: ${car.name}`)).toBeVisible();
	}
	await context.close();
});

test('only the customer can open the payment, and staff see that it was paid', async ({ browser, page: visitor }, info) => {
	const customer = await newPerson(browser, 'Careful Payer', `/book/${car.slug}/`);
	const id = await bookToPayOnline(customer.page, dayOffset(info.project.name) + 5);

	await visitor.goto(`/pay/${id}/`);
	await expect(visitor).toHaveURL(`/login/?next=${encodeURIComponent(`/pay/${id}/`)}`);
	const staff = await newPerson(browser, 'Staff Member', '/account/');
	expect((await staff.page.goto(`/pay/${id}/`))?.status()).toBe(404);

	const { page } = staff;
	makeAdmin(staff.email);
	await page.goto(`/admin/?show=upcoming&q=${encodeURIComponent(customer.email)}`);
	const row = page.getByRole('main').getByRole('listitem').filter({ hasText: customer.email });
	await expect(row).toContainText('Pay at pickup');
	await customer.page.getByRole('button', { name: 'Pay with a card that works' }).click();
	await expect(customer.page).toHaveURL(`/account/?paid=${id}#bookings`);
	await page.reload();
	await expect(row).toContainText('Paid online');

	// Staff cancel for the customer: the money goes back without anyone asking for it.
	await row.locator('summary').click();
	await expect(row).toContainText('They will be notified and get their money back.');
	await row.getByRole('button', { name: 'Yes, cancel booking' }).click();
	await expect(page.getByRole('status')).toContainText('The money was sent back to the card.');
	await customer.page.goto('/account/');
	await expect(customer.page.locator('#bookings').getByRole('listitem')).toContainText('Refunded');
	await customer.page.goto('/account/notifications/');
	await expect(customer.page.getByText('GetCar had to cancel your booking')).toContainText('Your money goes back to your card.');

	await staff.context.close();
	await customer.context.close();
});
