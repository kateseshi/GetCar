/**
 * "How much will you pay?" — a small calculator on top of the Strategy
 * pattern: the same rateStrategies[trip] the catalog cards use.
 * Uses local state, not the event hub, so it never changes catalog filters.
 */
import { useId, useState } from 'react';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { formatPrice } from '@/data/cars';
import { TRIP_OPTIONS, rateStrategies, type Trip } from '@/lib/rateStrategies';

export interface RateCalculatorCar {
	slug: string;
	name: string;
	price: number;
}

const TRIP_DAYS: Record<Trip, number> = { day: 1, week: 7 };
const isTrip = (value: string): value is Trip => value in rateStrategies;

export default function RateCalculator({ cars, initialSlug }: { cars: RateCalculatorCar[]; initialSlug?: string }) {
	const [slug, setSlug] = useState(initialSlug ?? cars[0]?.slug ?? '');
	const [trip, setTrip] = useState<Trip>('week');
	const ids = { car: useId(), trip: useId() };

	const car = cars.find((item) => item.slug === slug) ?? cars[0];
	if (!car) return null;

	// eslint-disable-next-line security/detect-object-injection -- trip is a typed union, not user input
	const days = TRIP_DAYS[trip];
	// eslint-disable-next-line security/detect-object-injection -- trip is a typed union, not user input
	const rate = rateStrategies[trip](car.price);
	const total = rate.daily * days;
	const saving = car.price * days - total;

	return (
		<div className="grid gap-8 rounded-2xl border bg-raised p-6 sm:p-8 md:grid-cols-2 md:gap-12">
			<div className="space-y-6">
				<div className="space-y-1.5">
					<label htmlFor={ids.car} className="text-sm font-medium">
						Car
					</label>
					<Select value={car.slug} onValueChange={setSlug}>
						<SelectTrigger id={ids.car} className="h-11 w-full">
							{/* Explicit label so the server-rendered HTML shows the car before hydration. */}
							<SelectValue>{car.name}</SelectValue>
						</SelectTrigger>
						<SelectContent>
							{cars.map((item) => (
								<SelectItem key={item.slug} value={item.slug}>
									{item.name}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
				<div className="space-y-1.5">
					<p id={ids.trip} className="text-sm font-medium">
						Rental length
					</p>
					<ToggleGroup
						type="single"
						variant="outline"
						value={trip}
						onValueChange={(value) => isTrip(value) && setTrip(value)}
						aria-labelledby={ids.trip}
					>
						{TRIP_OPTIONS.map((option) => (
							<ToggleGroupItem key={option.value} value={option.value} className="rounded-full px-4 data-[state=on]:border-gold data-[state=on]:bg-gold data-[state=on]:text-[#17130b] data-[state=on]:font-semibold px-5">
								{option.label}
							</ToggleGroupItem>
						))}
					</ToggleGroup>
				</div>
			</div>

			<div className="grid content-start gap-5 border-t pt-6 md:border-t-0 md:border-l md:pt-0 md:pl-12">
				<dl aria-live="polite" className="grid gap-5">
					<div>
						<dt className="text-sm text-muted-foreground">Price per day</dt>
						<dd className="font-display text-4xl text-gold tabular-nums">{formatPrice(rate.daily)}</dd>
					</div>
					<div>
						<dt className="text-sm text-muted-foreground">
							Total for {days} {days === 1 ? 'day' : 'days'}
						</dt>
						<dd className="text-xl font-semibold tabular-nums">{formatPrice(total)}</dd>
					</div>
					<div>
						<dt className="text-sm text-muted-foreground">Saved compared with the daily rate</dt>
						<dd className="text-xl font-semibold tabular-nums">{saving > 0 ? formatPrice(saving) : '—'}</dd>
					</div>
				</dl>
				<a
					href={`/cars/${car.slug}/`}
					className="w-fit text-sm font-medium underline underline-offset-4 hover:no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
				>
					See the {car.name}
				</a>
			</div>
		</div>
	);
}
