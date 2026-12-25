// @vitest-environment node
/** How we talk to Halyk Bank. A small stand-in answers here the way the bank's test server does. */
import LZString from 'lz-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { halyk } from '@/lib/server/halyk';

const TERMINAL = '67e34d63-102f-4bd1-898e-370781d0074d';
const payment = { invoice: '123456789012345', amount: 578_000 };

/** What the stand-in knows about the payment, and every request it got. */
let bank: { resultCode: string; transaction: Record<string, unknown> };
let requests: { url: string; method: string; body: string; authorization: string | null }[];
let refuses: boolean;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
	bank = {
		resultCode: '100',
		transaction: { id: 'bank-id-1', invoiceID: payment.invoice, amount: payment.amount, orgAmount: payment.amount, currency: 'KZT', terminalID: TERMINAL, statusName: 'AUTH' },
	};
	requests = [];
	refuses = false;
	vi.stubGlobal('fetch', async (input: string, init: RequestInit = {}) => {
		const request = new Request(input, init);
		requests.push({ url: input, method: request.method, body: await request.text(), authorization: request.headers.get('Authorization') });
		if (input.endsWith('/oauth2/token')) return json({ access_token: `token-${requests.length}`, expires_in: '1200', scope: 'payment', token_type: 'Bearer' });
		if (input.includes('/check-status/')) return json({ ...bank, resultMessage: 'message' });
		if (refuses) return json({ code: 1609, message: 'wrong status' }, 400);
		bank.transaction.statusName = { charge: 'CHARGE', refund: 'REFUND', cancel: 'CANCEL' }[input.split('/').at(-1) ?? ''];
		return json({});
	});
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

const operations = () => requests.filter(({ url }) => url.includes('/operation/')).map(({ url, method, body }) => [method, url.split('/').slice(-3).join('/'), body]);

describe('the way to the payment page', () => {
	it('carries the order and the permission for it, and nothing about the customer', async () => {
		const url = new URL(await halyk.payPage(payment, { description: 'GetCar: car rental', returnUrl: 'http://localhost:4321/pay/7/?back=1' }));
		expect(url.origin + url.pathname).toBe('https://test-epay.epayment.kz/payform/');
		const order = new URLSearchParams(LZString.decompressFromEncodedURIComponent(url.searchParams.get('params')?.replaceAll(' ', '+') ?? '') ?? '');
		const { auth, ...rest } = Object.fromEntries(order);
		expect(rest).toEqual({
			invoiceId: payment.invoice,
			amount: '578000',
			currency: 'KZT',
			terminal: TERMINAL,
			description: 'GetCar: car rental',
			language: 'eng',
			backLink: 'http://localhost:4321/pay/7/?back=1',
			failureBackLink: 'http://localhost:4321/pay/7/?back=1',
			postLink: 'http://localhost:4321/',
			failurePostLink: 'http://localhost:4321/',
			name: 'TEST CARD',
			email: 'test@example.com',
		});
		expect(Object.fromEntries(new URLSearchParams(auth))).toMatchObject({ access_token: 'token-1', expires_in: '1200' });
		expect(Object.fromEntries(new URLSearchParams(requests[0].body))).toMatchObject({
			grant_type: 'client_credentials',
			invoiceID: payment.invoice,
			amount: '578000',
			currency: 'KZT',
			terminal: TERMINAL,
		});
	});

	it('fails when the bank gives no permission or no answer', async () => {
		vi.stubGlobal('fetch', async () => json({ error: 'invalid_client' }, 401));
		await expect(halyk.payPage(payment, { description: '', returnUrl: 'http://localhost/' })).rejects.toThrow('no access token');
		vi.stubGlobal('fetch', async () => {
			throw new TypeError('fetch failed');
		});
		await expect(halyk.check(payment)).rejects.toThrow('fetch failed');
	});

	it('gives up on a bank that stays silent, so that the customer is not left waiting', async () => {
		const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort(new Error('took too long')));
		vi.stubGlobal('fetch', (_url: string, init?: RequestInit) => new Promise((_answer, fail) => init?.signal?.aborted && fail(init.signal.reason)));
		await expect(halyk.check(payment)).rejects.toThrow('took too long');
		expect(timeout).toHaveBeenCalledWith(5000);
	});
});

describe('asking about a payment', () => {
	it.each([
		['AUTH', 'reserved'],
		['CHARGE', 'collected'],
		['REFUND', 'returned'],
		['CANCEL', 'returned'],
		['CANCEL_OLD', 'returned'],
		['FAILED', 'declined'],
		['REJECT', 'declined'],
		['NEW', 'waiting'],
		['3D', 'waiting'],
	])('reads the status %s as "%s"', async (statusName, state) => {
		bank.transaction.statusName = statusName;
		expect(await halyk.check(payment)).toBe(state);
		expect(requests.map(({ url }) => url.split('/').at(-1))).toEqual(['token', payment.invoice]);
		expect(requests[1].authorization).toBe('Bearer token-1');
	});

	it.each([
		['101', 'declined'],
		['102', 'waiting'],
		['107', 'waiting'],
	])('reads the answer %s as "%s", whatever else it says', async (resultCode, state) => {
		bank = { resultCode, transaction: { statusName: '' } };
		expect(await halyk.check(payment)).toBe(state);
	});

	it('takes any other answer for a problem, not for a "no"', async () => {
		bank.resultCode = '106';
		await expect(halyk.check(payment)).rejects.toThrow('answered 106');
	});

	it.each([
		['a smaller amount', { orgAmount: 100 }],
		['another currency', { currency: 'USD' }],
		['another shop', { terminalID: 'someone-else' }],
		['another number', { invoiceID: '999' }],
	])('does not accept a payment with %s', async (_what, difference) => {
		Object.assign(bank.transaction, difference);
		await expect(halyk.check(payment)).rejects.toThrow('a different payment');
	});
});

describe('taking the money and sending it back', () => {
	it('takes exactly the price', async () => {
		await halyk.collect(payment);
		expect(operations()).toEqual([['POST', 'operation/bank-id-1/charge', '{"amount":578000}']]);
		// One permission for each request.
		expect(requests.filter(({ url }) => url.endsWith('/token'))).toHaveLength(2);
	});

	it('cancels reserved money and refunds taken money', async () => {
		await halyk.giveBack(payment);
		bank.transaction.statusName = 'CHARGE';
		await halyk.giveBack(payment);
		expect(operations().map(([, operation]) => operation)).toEqual(['operation/bank-id-1/cancel', 'operation/bank-id-1/refund']);
	});

	it('does nothing when the money is back already, or was never taken', async () => {
		for (const statusName of ['REFUND', 'CANCEL', 'FAILED']) {
			bank.transaction.statusName = statusName;
			await halyk.giveBack(payment);
		}
		expect(operations()).toEqual([]);
	});

	it('is not upset by a refusal if another request had already done it', async () => {
		refuses = true;
		bank.transaction.statusName = 'CHARGE';
		await expect(halyk.collect(payment)).resolves.toBeUndefined();
	});

	it('reports a refusal otherwise, and a payment the bank does not know', async () => {
		refuses = true;
		await expect(halyk.collect(payment)).rejects.toThrow('refused the charge');
		bank.transaction.statusName = 'CHARGE';
		await expect(halyk.giveBack(payment)).rejects.toThrow('refused the refund');
		bank.resultCode = '102';
		await expect(halyk.giveBack(payment)).rejects.toThrow('does not know this payment');
	});
});
