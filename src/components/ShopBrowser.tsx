/**
 * ShopBrowser — the interactive catalog (FR-03…FR-12, Use Cases 1–3).
 *
 * Flow (spec §3.4): a control publishes a FilterEvent to the shared
 * GetCarEventHub (Singleton); this component is subscribed (Observer) and
 * re-renders with the new filter. Sorting is separate local state.
 * Everything runs on the client; the cars array is never changed.
 */
import { useEffect, useId, useMemo, useState } from 'react';
import { CalendarCheck, Info, MapPin, Search, SearchX, X } from 'lucide-react';

import { VehicleCard } from '@/components/createVehicleCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import type { Car } from '@/data/cars';
import {
	CATEGORY_OPTIONS,
	SORT_OPTIONS,
	filterCars,
	isCategoryFilter,
	isSortOrder,
	sortCars,
	type SortOrder,
} from '@/lib/catalog';
import { DEFAULT_FILTER, GetCarEventHub, type FilterEvent } from '@/lib/eventHub';
import { TRIP_OPTIONS, rateStrategies, type Trip } from '@/lib/rateStrategies';

export interface ShopBrowserProps {
	cars: readonly Car[];
	/** Starting filter, e.g. a category picked from a link. Defaults to all cars, 1 day. */
	initialFilter?: Partial<FilterEvent>;
}

const isTrip = (value: string): value is Trip => value in rateStrategies;

export default function ShopBrowser({ cars, initialFilter }: ShopBrowserProps) {
	const hub = GetCarEventHub.shared();
	const [observerState, setObserverState] = useState<FilterEvent>({ ...DEFAULT_FILTER, ...initialFilter });
	const [sort, setSort] = useState<SortOrder>('featured');

	// Observer: subscribe once; the returned unsubscribe runs on unmount.
	useEffect(() => hub.subscribe(setObserverState), [hub]);

	// Links and the home search panel open the catalog pre-filtered:
	// /cars/?category=SUV&trip=week&q=cullinan
	useEffect(() => {
		const params = new URLSearchParams(window.location.search);
		const change: { -readonly [K in keyof FilterEvent]?: FilterEvent[K] } = {};
		const category = params.get('category');
		const trip = params.get('trip');
		const q = params.get('q');
		if (category && isCategoryFilter(category)) change.category = category;
		if (trip && isTrip(trip)) change.trip = trip;
		if (q) change.query = q.slice(0, 100);
		if (Object.keys(change).length > 0) {
			hub.publish({ ...DEFAULT_FILTER, ...initialFilter, ...change });
		}
		// Runs once on mount, after the subscription above.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [hub]);

	const { category, query, trip } = observerState;
	const publish = (change: Partial<FilterEvent>) => hub.publish({ ...observerState, ...change });

	const results = useMemo(
		() => sortCars(filterCars(cars, category, query), sort),
		[cars, category, query, sort],
	);

	const ids = {
		search: useId(),
		sort: useId(),
		category: useId(),
		trip: useId(),
		reserveNote: useId(),
	};

	const clearFilters = () => publish({ category: 'All', query: '' });
	const hasFilters = category !== 'All' || query.trim() !== '';

	return (
		<section aria-label="Car catalog" className="space-y-6">
			{/* Controls */}
			<div className="space-y-4 rounded-xl border bg-card p-4 sm:p-5">
				<div className="flex flex-col gap-3 sm:flex-row sm:items-end">
					<div className="flex-1 space-y-1.5">
						<label htmlFor={ids.search} className="text-sm font-medium">
							Search
						</label>
						<div className="relative">
							<Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
							<Input
								id={ids.search}
								type="search"
								value={query}
								onChange={(event) => publish({ query: event.target.value })}
								placeholder="Model, category or feature"
								autoComplete="off"
								className="pl-9"
							/>
						</div>
					</div>

					<div className="space-y-1.5 sm:w-52">
						<label htmlFor={ids.sort} className="text-sm font-medium">
							Sort by
						</label>
						<Select value={sort} onValueChange={(value) => isSortOrder(value) && setSort(value)}>
							<SelectTrigger id={ids.sort} className="w-full">
								<SelectValue>{SORT_OPTIONS.find((option) => option.value === sort)?.label}</SelectValue>
							</SelectTrigger>
							<SelectContent>
								{SORT_OPTIONS.map((option) => (
									<SelectItem key={option.value} value={option.value}>
										{option.label}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>
				</div>

				<div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
					<div className="space-y-1.5">
						<p id={ids.category} className="text-sm font-medium">
							Category
						</p>
						<ToggleGroup
							type="single"
							variant="outline"
							value={category}
							onValueChange={(value) => isCategoryFilter(value) && publish({ category: value })}
							aria-labelledby={ids.category}
							className="flex-wrap"
						>
							{CATEGORY_OPTIONS.map((option) => (
								<ToggleGroupItem key={option.value} value={option.value} className="rounded-full px-4 data-[state=on]:border-gold data-[state=on]:bg-gold data-[state=on]:text-[#17130b] data-[state=on]:font-semibold">
									{option.label}
								</ToggleGroupItem>
							))}
						</ToggleGroup>
					</div>

					<div className="space-y-1.5">
						<p id={ids.trip} className="text-sm font-medium">
							Rental length
						</p>
						<ToggleGroup
							type="single"
							variant="outline"
							value={trip}
							onValueChange={(value) => isTrip(value) && publish({ trip: value })}
							aria-labelledby={ids.trip}
						>
							{TRIP_OPTIONS.map((option) => (
								<ToggleGroupItem key={option.value} value={option.value} className="rounded-full px-4 data-[state=on]:border-gold data-[state=on]:bg-gold data-[state=on]:text-[#17130b] data-[state=on]:font-semibold">
									{option.label}
								</ToggleGroupItem>
							))}
						</ToggleGroup>
					</div>
				</div>
			</div>

			{/* Results summary (FR-10) and reservation notice (FR-12) */}
			<div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
				<div className="flex flex-wrap items-center gap-2">
					<p aria-live="polite" className="flex items-center gap-2 text-sm text-muted-foreground">
						<span className="font-medium text-foreground">
							{results.length} {results.length === 1 ? 'car' : 'cars'}
						</span>
						<span aria-hidden>·</span>
						<MapPin aria-hidden className="size-4" />
						Pickup in Almaty
					</p>
					{hasFilters && results.length > 0 && (
						<Button variant="ghost" size="sm" onClick={clearFilters}>
							<X aria-hidden />
							Clear filters
						</Button>
					)}
				</div>

				<div className="flex flex-col gap-1.5 sm:items-end">
					<Button disabled aria-describedby={ids.reserveNote}>
						<CalendarCheck aria-hidden />
						Reserve online
					</Button>
					<p id={ids.reserveNote} className="flex items-center gap-1.5 text-xs text-muted-foreground">
						<Info aria-hidden className="size-3.5 shrink-0" />
						Online booking and payment are not available yet.
					</p>
				</div>
			</div>

			{/* Results (FR-02) or empty state (FR-10, FR-11) */}
			{results.length > 0 ? (
				<ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
					{results.map((car) => (
						<li key={car.slug} className="flex">
							<VehicleCard car={car} trip={trip} className="w-full" />
						</li>
					))}
				</ul>
			) : (
				<div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-16 text-center">
					<SearchX aria-hidden className="size-10 text-muted-foreground" />
					<h2 className="text-lg font-semibold">No cars found</h2>
					<p className="max-w-sm text-sm text-muted-foreground">
						No cars match your search and category. Try another word or show all cars.
					</p>
					<Button variant="outline" onClick={clearFilters}>
						Clear filters
					</Button>
				</div>
			)}
		</section>
	);
}
