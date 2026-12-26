/**
 * halyk — Adapter pattern: makes Halyk Bank's ePay fit the site's own `Bank`
 * interface. Only this file knows the bank's addresses, tokens and status names.
 *
 * Test mode: the bank's real payment page, with cards the bank made up for
 * testing. No real money moves. Server-only. Documentation: https://epayment.kz/docs
 *
 * The card is typed on the bank's page, so GetCar never sees it. When the
 * customer comes back, the server asks the bank what happened.
 */
import LZString from 'lz-string';

import type { Bank, BankPayment, BankState } from '@/lib/server/banks';

const TOKEN_URL = 'https://test-epay-oauth.epayment.kz/oauth2/token';
const API_URL = 'https://test-epay-api.epayment.kz';
const PAGE_URL = 'https://test-epay.epayment.kz/payform/';
export const TEST_DATA_URL = 'https://epayment.kz/docs/Test-credentials';

/** The bank's shop for testing. These are not secrets: the bank prints them for everyone at TEST_DATA_URL. */
const TEST_SHOP = {
	clientId: 'test',
	clientSecret: 'yF587AV9Ms94qN2QShFzVR3vFnWkhjbAK3sG',
	terminal: '67e34d63-102f-4bd1-898e-370781d0074d',
};
/** One of the made-up cards from the same page. */
export const TEST_CARD = { number: '4405 6397 0401 5096', expires: '01/27', code: '321' };

/** How long to wait for the bank before giving up. */
const TIMEOUT_MS = 5000;

interface Token {
	access_token: string;
}

interface StatusReply {
	resultCode: string;
	resultMessage: string;
	transaction: { id: string; invoiceID: string; orgAmount: number; currency: string; terminalID: string; statusName: string };
}

/** Sends a request and reads the JSON answer. Fails when the bank is silent, but not when it says no. */
async function ask<T>(url: string, init?: RequestInit): Promise<{ ok: boolean; body: T }> {
	const response = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
	return { ok: response.ok, body: (await response.json()) as T };
}

/** Permission for one operation. The bank wants a new one every time. */
async function getToken({ invoice, amount }: BankPayment, resultUrl = 'http://localhost/'): Promise<Token> {
	const { ok, body } = await ask<Token>(TOKEN_URL, {
		method: 'POST',
		body: new URLSearchParams({
			grant_type: 'client_credentials',
			scope: 'payment',
			client_id: TEST_SHOP.clientId,
			client_secret: TEST_SHOP.clientSecret,
			terminal: TEST_SHOP.terminal,
			invoiceID: invoice,
			amount: String(amount),
			currency: 'KZT',
			postLink: resultUrl,
			failurePostLink: resultUrl,
		}),
	});
	if (!ok || !body.access_token) throw new Error('Halyk Bank gave no access token');
	return body;
}

const signed = (token: Token) => ({ Authorization: `Bearer ${token.access_token}` });

function readState({ resultCode, resultMessage, transaction }: StatusReply): BankState {
	// 101 = refused, 102 = nobody has paid with this number yet, 107 = still working on it.
	if (resultCode === '101') return 'declined';
	if (resultCode === '102' || resultCode === '107') return 'waiting';
	if (resultCode !== '100') throw new Error(`Halyk Bank answered ${resultCode}: ${resultMessage}`);
	switch (transaction.statusName) {
		case 'AUTH':
			return 'reserved';
		case 'CHARGE':
			return 'collected';
		case 'REFUND':
		case 'CANCEL':
		case 'CANCEL_OLD':
			return 'returned';
		case 'FAILED':
		case 'REJECT':
			return 'declined';
		default:
			return 'waiting';
	}
}

/** The bank's own number for the payment, and its state. */
async function getStatus(payment: BankPayment): Promise<{ id: string; state: BankState }> {
	const { body } = await ask<StatusReply>(`${API_URL}/check-status/payment/transaction/${payment.invoice}`, {
		headers: signed(await getToken(payment)),
	});
	const state = readState(body);
	const { id, invoiceID, orgAmount, currency, terminalID } = body.transaction;
	// Everybody can use the test shop, so make sure this is our payment, for the full price.
	const isOurs = invoiceID === payment.invoice && orgAmount === payment.amount && currency === 'KZT' && terminalID === TEST_SHOP.terminal;
	if (state !== 'waiting' && state !== 'declined' && !isOurs) throw new Error('Halyk Bank reports a different payment');
	return { id, state };
}

/** Changes a payment at the bank. A refusal is fine if the payment already is in the wanted state. */
async function change(payment: BankPayment, id: string, operation: 'charge' | 'refund' | 'cancel', wanted: BankState): Promise<void> {
	const { ok } = await ask(`${API_URL}/operation/${id}/${operation}`, {
		method: 'POST',
		headers: { ...signed(await getToken(payment)), 'Content-Type': 'application/json' },
		body: operation === 'charge' ? JSON.stringify({ amount: payment.amount }) : undefined,
	});
	if (!ok && (await getStatus(payment)).state !== wanted) throw new Error(`Halyk Bank refused the ${operation}`);
}

/** Packs the order the way the bank's own script does: name=value pairs, nested ones encoded again. */
const pack = (values: object): string =>
	Object.entries(values)
		.map(([name, value]) => `${name}=${encodeURIComponent(typeof value === 'object' ? pack(value as object) : String(value))}`)
		.join('&');

export const halyk: Bank = {
	async payPage(payment, { description, returnUrl }) {
		// The bank also sends the result to this address. Nothing listens there: this server asks
		// the bank instead, which works on a PC that the bank can't reach as well.
		const resultUrl = `${new URL(returnUrl).origin}/`;
		const order = {
			invoiceId: payment.invoice,
			amount: payment.amount,
			currency: 'KZT',
			terminal: TEST_SHOP.terminal,
			description,
			language: 'eng',
			backLink: returnUrl,
			failureBackLink: returnUrl,
			postLink: resultUrl,
			failurePostLink: resultUrl,
			// The page insists on a name and an email. Made-up ones, so the customer's own never leave GetCar.
			name: 'TEST CARD',
			email: 'test@example.com',
			auth: await getToken(payment, resultUrl),
		};
		return `${PAGE_URL}?params=${LZString.compressToEncodedURIComponent(pack(order))}`;
	},

	check: async (payment) => (await getStatus(payment)).state,

	async collect(payment) {
		const { id } = await getStatus(payment);
		await change(payment, id, 'charge', 'collected');
	},

	async giveBack(payment) {
		const { id, state } = await getStatus(payment);
		if (state === 'waiting') throw new Error('Halyk Bank does not know this payment');
		if (state === 'reserved') await change(payment, id, 'cancel', 'returned');
		if (state === 'collected') await change(payment, id, 'refund', 'returned');
	},
};
