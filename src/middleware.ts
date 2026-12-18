/**
 * Loads the signed-in user (if any) into Astro.locals.user for server-rendered
 * pages, API routes and actions. Static pages skip this: they have no request.
 */
import { defineMiddleware } from 'astro:middleware';

import { SESSION_COOKIE, getSessionUser } from '@/lib/server/auth';

export const onRequest = defineMiddleware(async (context, next) => {
	context.locals.user = context.isPrerendered ? null : getSessionUser(context.cookies.get(SESSION_COOKIE)?.value);

	const response = await next();
	if (!context.isPrerendered) {
		// Account pages are personal: never cache them in shared caches.
		response.headers.set('Cache-Control', 'private, no-store');
		response.headers.set('X-Content-Type-Options', 'nosniff');
		response.headers.set('Referrer-Policy', 'same-origin');
		response.headers.set('X-Frame-Options', 'DENY');
	}
	return response;
});
