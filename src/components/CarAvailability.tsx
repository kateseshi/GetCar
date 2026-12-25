/**
 * When a car is free: a status line and a calendar with the booked days crossed
 * out. The car page is static HTML, so this island asks /api/availability for
 * the dates; a new booking shows here without rebuilding the site.
 */
import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

import { addMonths, isBooked, monthWeeks, nextFreeDay, type BookedRange } from '@/lib/availability';
import { MAX_DAYS_AHEAD, addDays, formatDisplayDate } from '@/lib/booking';

interface Availability {
	/** Today in Almaty, which can differ from the visitor's own date. */
	today: string;
	booked: BookedRange[];
}

const WEEKDAYS = [
	['Mo', 'Monday'],
	['Tu', 'Tuesday'],
	['We', 'Wednesday'],
	['Th', 'Thursday'],
	['Fr', 'Friday'],
	['Sa', 'Saturday'],
	['Su', 'Sunday'],
] as const;

const monthName = (month: string) =>
	new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`));

function statusText({ today, booked }: Availability): string {
	const free = nextFreeDay(today, booked);
	if (free !== today) return `Booked today. Free again from ${formatDisplayDate(free)}.`;
	const next = booked.find((range) => range.start > today);
	return next ? `Free today. The next booking starts on ${formatDisplayDate(next.start)}.` : 'Free today, with no bookings ahead.';
}

export default function CarAvailability({ slug }: { slug: string }) {
	const [data, setData] = useState<Availability | null>(null);
	const [failed, setFailed] = useState(false);

	useEffect(() => {
		let active = true;
		const load = () =>
			fetch(`/api/availability/${slug}`, { headers: { Accept: 'application/json' } })
				.then((response) => {
					if (!response.ok) throw new Error(`Status ${response.status}`);
					return response.json() as Promise<Availability>;
				})
				.then((next) => active && setData(next))
				.catch(() => active && setFailed(true));
		load();
		// "Back" can bring the page out of the browser's memory with old dates: ask again.
		const onShow = (event: PageTransitionEvent) => event.persisted && load();
		window.addEventListener('pageshow', onShow);
		return () => {
			active = false;
			window.removeEventListener('pageshow', onShow);
		};
	}, [slug]);

	return (
		// Keeps the calendar's height while the dates load, so the page below doesn't jump.
		<div className={data ? 'space-y-5' : 'min-h-[25rem] text-muted-foreground'}>
			<p role="status">
				{data
					? statusText(data)
					: failed
						? 'The booked dates could not be loaded. You will also see them when you choose your dates.'
						: 'Checking the dates…'}
			</p>
			{data && <Calendar {...data} />}
		</div>
	);
}

const arrowClass =
	'inline-flex size-10 items-center justify-center rounded-full border border-white/15 text-cream transition-colors hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold disabled:cursor-not-allowed disabled:opacity-40';

/** One month on phones, two side by side on wider screens. */
function Calendar({ today, booked }: Availability) {
	const [first, setFirst] = useState(today.slice(0, 7));
	// A pickup can be at most MAX_DAYS_AHEAD days from today: later months have nothing to show.
	const last = addDays(today, MAX_DAYS_AHEAD).slice(0, 7);

	return (
		<>
			<div className="relative rounded-2xl border bg-surface p-4 sm:p-6">
				<div className="absolute inset-x-4 top-3 flex justify-between sm:inset-x-6 sm:top-4">
					<button
						type="button"
						aria-label="Previous month"
						disabled={first <= today.slice(0, 7)}
						onClick={() => setFirst(addMonths(first, -1))}
						className={arrowClass}
					>
						<ChevronLeft aria-hidden className="size-4" />
					</button>
					<button type="button" aria-label="Next month" disabled={first >= last} onClick={() => setFirst(addMonths(first, 1))} className={arrowClass}>
						<ChevronRight aria-hidden className="size-4" />
					</button>
				</div>
				<div className="grid items-start gap-8 sm:grid-cols-2">
					<Month month={first} today={today} booked={booked} />
					<div className="hidden sm:block">
						<Month month={addMonths(first, 1)} today={today} booked={booked} />
					</div>
				</div>
			</div>
			<p className="text-sm text-muted-foreground">Crossed-out days are booked. You can pick the car up on the day another booking ends.</p>
		</>
	);
}

function Month({ month, today, booked }: Availability & { month: string }) {
	return (
		<table className="w-full table-fixed text-center text-sm tabular-nums">
			<caption aria-live="polite" className="pb-3 font-medium">
				{monthName(month)}
			</caption>
			<thead>
				<tr>
					{WEEKDAYS.map(([short, full]) => (
						<th key={short} scope="col" abbr={full} className="h-8 text-xs font-normal text-muted-foreground">
							{short}
						</th>
					))}
				</tr>
			</thead>
			<tbody>
				{monthWeeks(month).map((week, row) => (
					<tr key={row}>
						{week.map((day, column) => (
							<td key={column} className="p-0.5">
								{day && <Day day={day} today={today} taken={day >= today && isBooked(day, booked)} />}
							</td>
						))}
					</tr>
				))}
			</tbody>
		</table>
	);
}

function Day({ day, today, taken }: { day: string; today: string; taken: boolean }) {
	const style = taken
		? 'bg-white/5 text-muted-foreground line-through decoration-gold'
		: day < today
			? 'text-muted-foreground/80'
			: '';
	return (
		<time
			dateTime={day}
			aria-current={day === today ? 'date' : undefined}
			className={`flex h-9 items-center justify-center rounded-lg ${style} ${day === today ? 'ring-1 ring-gold ring-inset' : ''}`}
		>
			{Number(day.slice(8))}
			{taken && <span className="sr-only"> booked</span>}
		</time>
	);
}
