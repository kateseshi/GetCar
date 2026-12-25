/**
 * Loads the signed-in user (if any) into Astro.locals.user for server-rendered
 * pages, API routes and actions. Static pages skip this: they have no request.
 * Also keeps everyone but admins out of every page under /admin/.
 */
import { defineMiddleware } from 'astro:middleware';

import { SESSION_COOKIE, getSessionUser } from '@/lib/server/auth';

export const onRequest = defineMiddleware(async (context, next) => {
	const user = context.isPrerendered ? null : getSessionUser(context.cookies.get(SESSION_COOKIE)?.value);
	context.locals.user = user;

	// routePattern is the page that was matched, so no spelling of the address gets around this.
	const adminOnly = context.routePattern.startsWith('/admin');
	if (adminOnly && !user) return context.redirect(`/login/?next=${encodeURIComponent(context.url.pathname + context.url.search)}`);

	// An empty 404 answer makes Astro show the "Page not found" page.
	const response = adminOnly && user?.role !== 'admin' ? new Response(null, { status: 404 }) : await next();
	if (!context.isPrerendered) {
		// Account pages are personal: never cache them in shared caches.
		response.headers.set('Cache-Control', 'private, no-store');
		response.headers.set('X-Content-Type-Options', 'nosniff');
		response.headers.set('Referrer-Policy', 'same-origin');
		response.headers.set('X-Frame-Options', 'DENY');
	}
	return response;
});
