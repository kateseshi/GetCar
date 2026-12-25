/**
 * Server actions behind every account form. Forms post here with plain HTML
 * (they work without JavaScript); inputs are validated with Zod, and every
 * action that touches an account checks the signed-in user from the session.
 */
import { ActionError, defineAction, type ActionAPIContext } from 'astro:actions';
import { z } from 'astro/zod';

import { DATE_PROBLEM_TEXT, PAY_CHOICES } from '@/lib/booking';
import { HANDOVER_STEPS, recordHandover } from '@/lib/server/admin';
import {
	EmailTakenError,
	PASSWORD_MIN_LENGTH,
	SESSION_COOKIE,
	authenticate,
	changePassword,
	clearLoginFailures,
	createSession,
	createUser,
	deleteSession,
	hashToken,
	isLoginBlocked,
	recordLoginFailure,
	updateProfile,
	type User,
} from '@/lib/server/auth';
import { PAY_METHODS } from '@/lib/server/banks';
import { deleteAccount } from '@/lib/server/deleteAccount';
import { markAllRead, notify } from '@/lib/server/notifications';
import { startPayment } from '@/lib/server/payments';
import { cancelReservation, createReservation } from '@/lib/server/reservations';

const email = z.email({ error: 'Enter a valid email address.' }).max(254);
const name = z.string().trim().min(2, { error: 'Enter your name (at least 2 characters).' }).max(80);
const phone = z
	.string()
	.trim()
	.max(30)
	.regex(/^[+\d\s()-]*$/, { error: 'Use digits, spaces and + ( ) - only.' });
const newPassword = z
	.string()
	.min(PASSWORD_MIN_LENGTH, { error: `Use at least ${PASSWORD_MIN_LENGTH} characters.` })
	.max(200);
const bookingId = z.object({ id: z.coerce.number().int().positive() });

function startSession(context: ActionAPIContext, userId: number) {
	const { token, expires } = createSession(userId);
	context.cookies.set(SESSION_COOKIE, token, {
		httpOnly: true,
		sameSite: 'lax',
		secure: context.url.protocol === 'https:',
		path: '/',
		expires,
	});
}

/**
 * The address the customer sees in their browser. The browser sends it with every
 * form; behind a web server, the site knows itself only as "localhost".
 */
function siteAddress(context: ActionAPIContext): string {
	const origin = context.request.headers.get('origin') ?? '';
	return URL.canParse(origin) ? origin : context.url.origin;
}

function requireUser(context: ActionAPIContext): User {
	const user = context.locals.user;
	if (!user) throw new ActionError({ code: 'UNAUTHORIZED', message: 'Please sign in first.' });
	return user;
}

function requireAdmin(context: ActionAPIContext): void {
	if (requireUser(context).role !== 'admin') throw new ActionError({ code: 'FORBIDDEN', message: 'Only admins can do this.' });
}

/** Someone else, or the same admin in another tab, was faster. */
const changedMeanwhile = () =>
	new ActionError({ code: 'CONFLICT', message: 'Nothing was saved: this booking has changed in the meantime. Check it and try again.' });

export const server = {
	signup: defineAction({
		accept: 'form',
		input: z.object({ name, email, password: newPassword, phone: phone.optional() }),
		handler: async (input, context) => {
			try {
				const user = createUser(input);
				startSession(context, user.id);
				notify(user.id, {
					title: 'Welcome to GetCar',
					body: 'Your account is ready. Pick a car and choose your dates to book it.',
					link: '/cars/',
				});
				return { name: user.name };
			} catch (error) {
				if (error instanceof EmailTakenError) {
					throw new ActionError({ code: 'CONFLICT', message: 'An account with this email already exists. Sign in instead.' });
				}
				throw error;
			}
		},
	}),

	login: defineAction({
		accept: 'form',
		input: z.object({ email, password: z.string().min(1, { error: 'Enter your password.' }).max(200) }),
		handler: async (input, context) => {
			if (isLoginBlocked(input.email, context.clientAddress)) {
				throw new ActionError({
					code: 'TOO_MANY_REQUESTS',
					message: 'Too many failed attempts. Wait 15 minutes and try again.',
				});
			}
			const user = authenticate(input.email, input.password);
			if (!user) {
				recordLoginFailure(input.email, context.clientAddress);
				throw new ActionError({ code: 'UNAUTHORIZED', message: 'The email or password is wrong.' });
			}
			clearLoginFailures(input.email);
			startSession(context, user.id);
			return { name: user.name };
		},
	}),

	logout: defineAction({
		accept: 'form',
		handler: async (_input, context) => {
			deleteSession(context.cookies.get(SESSION_COOKIE)?.value);
			context.cookies.delete(SESSION_COOKIE, { path: '/' });
			return { ok: true };
		},
	}),

	updateProfile: defineAction({
		accept: 'form',
		input: z.object({ name, phone }),
		handler: async (input, context) => {
			const user = requireUser(context);
			return { name: updateProfile(user.id, input).name };
		},
	}),

	changePassword: defineAction({
		accept: 'form',
		input: z
			.object({ current: z.string().min(1, { error: 'Enter your current password.' }).max(200), next: newPassword, confirm: z.string() })
			.refine((value) => value.next === value.confirm, { error: 'The new passwords do not match.', path: ['confirm'] }),
		handler: async (input, context) => {
			const user = requireUser(context);
			const token = context.cookies.get(SESSION_COOKIE)?.value;
			if (!changePassword(user.id, input.current, input.next, token ? hashToken(token) : undefined)) {
				throw new ActionError({ code: 'FORBIDDEN', message: 'The current password is wrong.' });
			}
			notify(user.id, {
				title: 'Password changed',
				body: 'Your password was changed and other devices were signed out. If this wasn’t you, contact hello@getcar.kz.',
			});
			return { ok: true };
		},
	}),

	deleteAccount: defineAction({
		accept: 'form',
		input: z.object({ password: z.string().min(1, { error: 'Enter your password.' }).max(200) }),
		handler: async (input, context) => {
			const user = requireUser(context);
			const result = await deleteAccount(user.id, input.password);
			if (result === 'wrong-password') {
				throw new ActionError({ code: 'FORBIDDEN', message: 'The password is wrong. Nothing was deleted.' });
			}
			if (result === 'rental-under-way') {
				throw new ActionError({ code: 'CONFLICT', message: 'You have a rental under way. Delete the account once it is over.' });
			}
			if (result === 'payment-unfinished') {
				throw new ActionError({ code: 'CONFLICT', message: 'The bank hasn’t finished one of your payments yet. Try again in half an hour.' });
			}
			clearLoginFailures(user.email);
			context.cookies.delete(SESSION_COOKIE, { path: '/' });
			return { ok: true };
		},
	}),

	book: defineAction({
		accept: 'form',
		input: z.object({
			car: z.string().max(80),
			start: z.string().max(10),
			end: z.string().max(10),
			pay: z.enum(PAY_CHOICES).default('pickup'),
		}),
		handler: async (input, context) => {
			const user = requireUser(context);
			const result = createReservation(user.id, { carSlug: input.car, startDate: input.start, endDate: input.end });
			if (result.ok) return { id: result.reservation.id, payOnline: input.pay === 'online' };
			if (result.reason === 'unknown-car') throw new ActionError({ code: 'NOT_FOUND', message: 'This car does not exist.' });
			if (result.reason === 'unavailable') {
				throw new ActionError({ code: 'CONFLICT', message: 'This car is already booked for some of those days. Pick other dates.' });
			}
			throw new ActionError({ code: 'BAD_REQUEST', message: DATE_PROBLEM_TEXT[result.reason] });
		},
	}),

	/** Starts an online payment; the page then sends the customer to the returned address. */
	pay: defineAction({
		accept: 'form',
		input: bookingId.extend({ method: z.enum(PAY_METHODS) }),
		handler: async (input, context) => {
			const user = requireUser(context);
			const returnUrl = new URL(`/pay/${input.id}/?back=1`, siteAddress(context)).href;
			const result = await startPayment(user.id, input.id, input.method, returnUrl);
			if (result.ok) return { url: result.url };
			if (result.reason === 'not-payable') {
				throw new ActionError({ code: 'CONFLICT', message: 'This booking can no longer be paid online.' });
			}
			throw new ActionError({
				code: 'SERVICE_UNAVAILABLE',
				message: 'The bank can’t be reached right now. Try again in a few minutes, or pay at pickup.',
			});
		},
	}),

	cancelBooking: defineAction({
		accept: 'form',
		input: bookingId,
		handler: async (input, context) => {
			const user = requireUser(context);
			const cancelled = await cancelReservation(input.id, { customer: user.id });
			if (!cancelled) throw new ActionError({ code: 'BAD_REQUEST', message: 'This booking can no longer be cancelled.' });
			return { payment: cancelled.payment };
		},
	}),

	markNotificationsRead: defineAction({
		accept: 'form',
		handler: async (_input, context) => {
			markAllRead(requireUser(context).id);
			return { ok: true };
		},
	}),

	/** Staff only: each of these checks the admin role before anything else. */
	admin: {
		cancelBooking: defineAction({
			accept: 'form',
			input: bookingId,
			handler: async (input, context) => {
				requireAdmin(context);
				const cancelled = await cancelReservation(input.id, 'staff');
				if (!cancelled) throw changedMeanwhile();
				return { payment: cancelled.payment };
			},
		}),

		handover: defineAction({
			accept: 'form',
			input: bookingId.extend({ step: z.enum(HANDOVER_STEPS) }),
			handler: async (input, context) => {
				requireAdmin(context);
				if (!recordHandover(input.id, input.step)) throw changedMeanwhile();
				return { step: input.step };
			},
		}),
	},
};
