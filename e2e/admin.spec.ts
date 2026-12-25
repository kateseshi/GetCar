import { expect, test } from '@playwright/test';

import { cars } from '../src/data/cars';
import { addDays, todayInAlmaty } from '../src/lib/booking';
import { expectAccessible, expectFitsWidth } from './a11y';
import { hydrated, makeAdmin, newPerson } from './people';
import { expectNotInSearch } from './preview';

/** The bookings start today, so each browser takes a car that no other test uses. */
const carFor = (project: string) => {
	const spare = cars.filter((car) => !['ferrari-roma', 'bmw-i7'].includes(car.slug));
	return spare[Math.max(0, ['chromium', 'firefox', 'webkit', 'mobile-webkit'].indexOf(project))];
};

test('an admin hands a car over, takes it back and cancels; nobody else gets in', async ({ browser }, info) => {
	const car = carFor(info.project.name);
	const today = todayInAlmaty();
	const name = `Customer ${info.project.name}`;

	// A customer books the car from today, and once more for next week.
	const customer = await newPerson(browser, name, `/book/${car.slug}/`);
	for (const [start, end] of [[today, addDays(today, 2)], [addDays(today, 7), addDays(today, 9)]]) {
		await customer.page.goto(`/book/${car.slug}/`);
		await hydrated(customer.page);
		await customer.page.getByLabel('Pickup date').fill(start);
		await customer.page.getByLabel('Return date').fill(end);
		await customer.page.getByRole('button', { name: 'Confirm booking' }).click();
		await expect(customer.page).toHaveURL(/\/account\/\?booked=/);
	}

	// The admin pages don't exist for a normal account.
	const staff = await newPerson(browser, 'Staff Member', '/admin/');
	const { page } = staff;
	for (const path of ['/admin/', '/admin/customers/']) {
		expect((await page.goto(path))?.status()).toBe(404);
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
	}
	await page.getByRole('button', { name: /Staff|Account menu/ }).click();
	await expect(page.getByRole('menuitem', { name: 'Notifications' })).toBeVisible();
	await expect(page.getByRole('menuitem', { name: 'Admin' })).toHaveCount(0);

	// The command makes the account an admin, without signing in again.
	expect(makeAdmin(staff.email)).toContain('is now an admin');
	await page.reload();
	await page.getByRole('button', { name: /Staff|Account menu/ }).click();
	await page.getByRole('menuitem', { name: 'Admin' }).click();
	await expect(page).toHaveURL(/\/admin\/$/);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bookings');
	await expectNotInSearch(page);

	// Other browsers use the same database: look only at this customer.
	await page.getByRole('searchbox', { name: 'Search bookings' }).fill(customer.email);
	await page.getByRole('button', { name: 'Search' }).click();
	const list = page.getByRole('main').getByRole('listitem').filter({ hasText: customer.email });
	const tab = (label: string) => page.getByRole('navigation', { name: 'Lists of bookings' }).getByRole('link', { name: label });
	await expect(list).toHaveCount(2);
	await expect(list.first()).toContainText('Pickup today');
	await expect(list.first()).toContainText(car.name);

	// Picked up → back → one step undone → back again.
	await page.getByRole('button', { name: `Picked up the ${car.name} for ${name}` }).click();
	await expect(page.getByRole('status')).toContainText('Marked as picked up.');
	await expect(list).toHaveCount(1);
	await tab('Out now 1').click();
	await expect(list).toHaveCount(1);
	await expectAccessible(page);
	const giveBack = page.getByRole('button', { name: `Returned the ${car.name} for ${name}` });
	await giveBack.click();
	await expect(page.getByRole('status')).toContainText('Marked as returned.');
	await tab('Finished 1').click();
	await page.getByRole('button', { name: `Undo return of the ${car.name} for ${name}` }).click();
	await tab('Out now 1').click();
	await giveBack.click();

	// Cancelling asks first, and fits on the screen.
	await tab('Upcoming 1').click();
	await page.locator('summary').filter({ hasText: `Cancel the ${car.name}` }).click();
	const confirm = page.getByRole('button', { name: 'Yes, cancel booking' });
	await expect(confirm).toBeVisible();
	await expectFitsWidth(page);
	await expectAccessible(page);
	await confirm.click();
	await expect(page.getByRole('status')).toContainText('the customer was notified');
	await tab('All 2').click();
	await expect(list).toHaveText([/Cancelled/, /Returned/]);
	await page.screenshot({ path: `reports/screenshots/${info.project.name}-admin.jpg`, quality: 80 });

	// Accounts with their contacts.
	await page.getByRole('link', { name: 'Customers' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Customers');
	await expect(page.getByRole('row').filter({ hasText: staff.email })).toContainText('Admin');
	await expect(page.getByRole('row').filter({ hasText: customer.email })).toContainText(`1 by ${name}`);
	await expectAccessible(page);

	// The customer sees both bookings as they are now, and was told about the cancellation.
	await customer.page.goto('/account/');
	const own = customer.page.locator('#bookings').getByRole('listitem');
	await expect(own).toHaveText([/Cancelled/, /Completed/]);
	await customer.page.goto('/account/notifications/');
	await expect(customer.page.getByText('GetCar had to cancel your booking')).toBeVisible();

	await staff.context.close();
	await customer.context.close();
});
