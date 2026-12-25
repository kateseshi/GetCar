/**
 * The ways to pay online. Server-only.
 *
 * Another use of the Strategy pattern: every bank offers the same four steps,
 * and payments.ts works with any of them without knowing which one it is.
 */
import { halyk } from '@/lib/server/halyk';

/** What a bank says about one payment. "Reserved" money is set aside on the card but not taken yet. */
export type BankState = 'waiting' | 'declined' | 'reserved' | 'collected' | 'returned';

export interface BankPayment {
	/** Our own number for this payment: 15 digits, never used twice. */
	invoice: string;
	/** In tenge. */
	amount: number;
}

export interface Bank {
	/** Where the customer pays. The bank sends them back to `returnUrl`. */
	payPage(payment: BankPayment, order: { description: string; returnUrl: string }): Promise<string>;
	/** Asks the bank what happened to the payment. */
	check(payment: BankPayment): Promise<BankState>;
	/** Takes the reserved money. */
	collect(payment: BankPayment): Promise<void>;
	/** Sends the money back. Asking twice is harmless. */
	giveBack(payment: BankPayment): Promise<void>;
}

/**
 * A made-up card that always ends the same way. It needs no internet, so the
 * site can be shown and tested anywhere. Remove it before taking real money.
 */
const practiceCard = (outcome: 'collected' | 'declined'): Bank => ({
	payPage: async (_payment, { returnUrl }) => returnUrl,
	check: async () => outcome,
	collect: async () => {},
	giveBack: async () => {},
});

const works = practiceCard('collected');
const declines = practiceCard('declined');

export const PAY_METHODS = ['halyk', 'practice', 'practice-declined'] as const;
export type PayMethod = (typeof PAY_METHODS)[number];

export function bankFor(method: PayMethod): Bank {
	switch (method) {
		case 'halyk':
			return halyk;
		case 'practice':
			return works;
		case 'practice-declined':
			return declines;
	}
}
