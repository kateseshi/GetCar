/**
 * Helpers for server-rendered account pages. Server-only.
 */
import { isInputError, type ActionError } from 'astro:actions';

/** Text the user typed, to refill a form after an error. Never use for passwords. */
export async function submittedValues(request: Request, names: string[]): Promise<Record<string, string>> {
	if (request.method !== 'POST') return {};
	const form = await request.clone().formData().catch(() => null);
	return Object.fromEntries(names.map((name) => [name, String(form?.get(name) ?? '').slice(0, 254)]));
}

/** Only same-site paths are allowed as a "next" redirect (no open redirects). */
export function safeNext(value: string | null | undefined, fallback = '/account/'): string {
	if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return fallback;
	return value;
}

/** First message per field from a Zod input error, for <Field error=…>. */
export function fieldErrors(error: ActionError | undefined): Record<string, string | undefined> {
	if (!error || !isInputError(error)) return {};
	return Object.fromEntries(Object.entries(error.fields).map(([field, messages]) => [field, messages?.[0]]));
}

/** A form-level message for anything that isn't a per-field input error. */
export function formError(error: ActionError | undefined): string | undefined {
	if (!error) return undefined;
	if (isInputError(error)) return 'Please fix the highlighted fields.';
	return error.code === 'INTERNAL_SERVER_ERROR' ? 'Something went wrong. Please try again.' : error.message;
}
