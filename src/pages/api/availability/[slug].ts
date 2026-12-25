/**
 * GET /api/availability/{slug} — the days a car is booked, for the calendar on
 * its page. The car pages are static, so they ask here and always show the
 * current bookings. Returns dates only, never who booked.
 */
import type { APIRoute } from 'astro';

import { getCarBySlug } from '@/data/cars';
import { todayInAlmaty } from '@/lib/booking';
import { bookedRanges } from '@/lib/server/reservations';

export const prerender = false;

export const GET: APIRoute = ({ params }) => {
	const car = getCarBySlug(params.slug ?? '');
	if (!car) return Response.json({ error: 'This car does not exist.' }, { status: 404 });
	const today = todayInAlmaty();
	return Response.json({ today, booked: bookedRanges(car.slug, today) });
};
