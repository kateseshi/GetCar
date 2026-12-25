/**
 * GET /api/session — who is signed in, for the header's account menu.
 * Returns only the first name, whether to show the Admin link, and the unread
 * notification count.
 */
import type { APIRoute } from 'astro';

import { unreadCount } from '@/lib/server/notifications';

export const prerender = false;

export const GET: APIRoute = ({ locals }) => {
	const user = locals.user;
	const body = user
		? { user: { name: user.name.split(' ')[0], admin: user.role === 'admin' }, unread: unreadCount(user.id) }
		: { user: null, unread: 0 };
	return Response.json(body);
};
