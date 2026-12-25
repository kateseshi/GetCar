/**
 * Booking form: pickup and return dates with a live price.
 * It posts a plain HTML form to the `book` action, so it also works before
 * React loads; the server checks the dates and availability again and
 * recomputes the price.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { CalendarCheck, Info } from 'lucide-react';

import { formatPrice } from '@/data/cars';
import { OFFICE_ADDRESS } from '@/data/office';
import type { BookedRange } from '@/lib/availability';
import {
	DATE_PROBLEM_TEXT,
	MAX_BOOKING_DAYS,
	MAX_DAYS_AHEAD,
	addDays,
	checkDates,
	formatDisplayDate,
	quote,
	rentalDays,
	type PayChoice,
} from '@/lib/booking';

export interface BookingFormProps {
	car: { slug: string; name: string; price: number };
	/** URL of the book action, e.g. "?_action=book". */
	action: string;
	today: string;
	/** Upcoming confirmed bookings of this car. */
	booked: BookedRange[];
	initialStart: string;
	initialEnd: string;
	initialPay: PayChoice;
	/** Error from the server after a failed submit. */
	serverError?: string;
}

const payChoices: { value: PayChoice; label: string; hint: string }[] = [
	{ value: 'pickup', label: 'At pickup', hint: `At ${OFFICE_ADDRESS}, when you get the car.` },
	{ value: 'online', label: 'Online', hint: 'On the next page. Test mode, no real money.' },
];

const inputClass =
	'h-11 w-full rounded-lg border border-white/10 bg-white/[0.04] px-3 text-sm text-cream outline-none [color-scheme:dark] focus-visible:border-gold focus-visible:ring-2 focus-visible:ring-gold/40';

export default function BookingForm({ car, action, today, booked, initialStart, initialEnd, initialPay, serverError }: BookingFormProps) {
	const [start, setStart] = useState(initialStart);
	const [end, setEnd] = useState(initialEnd);
	const ids = { start: useId(), end: useId(), summary: useId() };
	const startRef = useRef<HTMLInputElement>(null);
	const endRef = useRef<HTMLInputElement>(null);

	// If dates were typed before React loaded, take them over instead of the defaults.
	useEffect(() => {
		if (startRef.current?.value) setStart(startRef.current.value);
		if (endRef.current?.value) setEnd(endRef.current.value);
	}, []);

	const problem = checkDates(start, end, today);
	const clash = !problem && booked.some((range) => range.start < end && range.end > start);
	const days = problem ? 0 : rentalDays(start, end);
	const price = days > 0 ? quote(car.price, days) : null;
	const canSubmit = !problem && !clash;

	const onStartChange = (value: string) => {
		setStart(value);
		// Keep the return date after the pickup date.
		if (value && (!end || end <= value)) setEnd(addDays(value, 1));
	};

	return (
		<form method="POST" action={action} className="space-y-6" aria-describedby={ids.summary}>
			<input type="hidden" name="car" value={car.slug} />

			{serverError && (
				<p role="alert" className="rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
					{serverError}
				</p>
			)}

			<div className="grid gap-4 sm:grid-cols-2">
				<div className="space-y-1.5">
					<label htmlFor={ids.start} className="block text-sm font-medium">
						Pickup date
					</label>
					<input
						ref={startRef}
						id={ids.start}
						name="start"
						type="date"
						required
						min={today}
						max={addDays(today, MAX_DAYS_AHEAD)}
						value={start}
						onChange={(event) => onStartChange(event.target.value)}
						className={inputClass}
					/>
				</div>
				<div className="space-y-1.5">
					<label htmlFor={ids.end} className="block text-sm font-medium">
						Return date
					</label>
					<input
						ref={endRef}
						id={ids.end}
						name="end"
						type="date"
						required
						min={start ? addDays(start, 1) : today}
						max={start ? addDays(start, MAX_BOOKING_DAYS) : undefined}
						value={end}
						onChange={(event) => setEnd(event.target.value)}
						className={inputClass}
					/>
				</div>
			</div>

			<div id={ids.summary} aria-live="polite" className="space-y-3 rounded-2xl border bg-raised p-5">
				{problem ? (
					// eslint-disable-next-line security/detect-object-injection -- problem is a typed union from checkDates
					<p className="text-sm text-red-300">{DATE_PROBLEM_TEXT[problem]}</p>
				) : clash ? (
					<p className="text-sm text-red-300">The {car.name} is already booked for some of those days. Pick other dates.</p>
				) : (
					price && (
						<dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
							<dt className="text-muted-foreground">Rental length</dt>
							<dd className="text-right font-medium">
								{price.days} {price.days === 1 ? 'day' : 'days'}
							</dd>
							<dt className="text-muted-foreground">Rate per day</dt>
							<dd className="text-right font-medium tabular-nums">
								{formatPrice(price.dailyRate)}
								{price.trip === 'week' && <span className="block text-xs text-gold">7+ days: 10% off</span>}
							</dd>
							{price.saving > 0 && (
								<>
									<dt className="text-muted-foreground">You save</dt>
									<dd className="text-right font-medium tabular-nums text-gold">{formatPrice(price.saving)}</dd>
								</>
							)}
							<dt className="border-t pt-3 font-medium">Total</dt>
							<dd className="border-t pt-3 text-right font-display text-3xl text-gold tabular-nums">{formatPrice(price.total)}</dd>
						</dl>
					)
				)}
				<p className="flex items-start gap-2 text-xs text-muted-foreground">
					<Info aria-hidden className="mt-0.5 size-3.5 shrink-0" />
					100 km a day are included. You can cancel for free until the day before pickup.
				</p>
			</div>

			{/* Not controlled by React, so a choice made before it loads is kept. */}
			<fieldset>
				<legend className="text-sm font-medium">How do you want to pay?</legend>
				<div className="mt-2 grid gap-3 sm:grid-cols-2">
					{payChoices.map(({ value, label, hint }) => (
						<label
							key={value}
							className="flex cursor-pointer items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-4 has-checked:border-gold has-focus-visible:ring-2 has-focus-visible:ring-gold/40"
						>
							<input type="radio" name="pay" value={value} defaultChecked={value === initialPay} className="mt-0.5 size-4 shrink-0 accent-gold [color-scheme:dark]" />
							<span>
								<span className="block text-sm font-medium">{label}</span>
								<span className="block text-xs text-muted-foreground">{hint}</span>
							</span>
						</label>
					))}
				</div>
			</fieldset>

			{booked.length > 0 && (
				<div className="space-y-2">
					<p className="text-sm font-medium">Already booked</p>
					<ul className="flex flex-wrap gap-2 text-xs text-muted-foreground">
						{booked.map((range) => (
							<li key={`${range.start}-${range.end}`} className="rounded-full border px-3 py-1">
								{formatDisplayDate(range.start)} – {formatDisplayDate(range.end)}
							</li>
						))}
					</ul>
				</div>
			)}

			<button
				type="submit"
				disabled={!canSubmit}
				className="bg-gold-sheen inline-flex h-12 w-full items-center justify-center gap-2 rounded-full text-sm font-semibold transition-[filter] hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold disabled:cursor-not-allowed disabled:opacity-50"
			>
				<CalendarCheck aria-hidden className="size-4" />
				Confirm booking
			</button>
		</form>
	);
}
