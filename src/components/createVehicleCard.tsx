/**
 * createVehicleCard — Factory (spec §4.5, FR-02, FR-08, FR-09).
 *
 * A component factory: returns the VehicleCard component. It runs once at
 * module load (see the export below), so every card shares one structure.
 * Inside, the card uses the Strategy (rateStrategies) for its price and the
 * Decorator (withMileageAllowance) for the included-distance line.
 */
import { ArrowRight, Cog, Fuel, Route, Users, Zap } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { formatPrice, type Car } from '@/data/cars';
import { cn } from '@/lib/utils';
import { rateStrategies, type Trip } from '@/lib/rateStrategies';
import { withMileageAllowance } from '@/lib/withMileageAllowance';

export interface VehicleCardProps {
	car: Car;
	trip: Trip;
	className?: string;
}

/** Detail page URL for a car (FR-09). */
export const carHref = (slug: string): string => `/cars/${slug}/`;

export function createVehicleCard() {
	return function VehicleCard({ car, trip, className }: VehicleCardProps) {
		const decorated = withMileageAllowance(car);
		// eslint-disable-next-line security/detect-object-injection -- trip is a typed union, not user input
		const rate = rateStrategies[trip](car.price);
		const href = carHref(car.slug);
		const titleId = `car-${car.slug}-title`;
		const FuelIcon = car.fuel === 'Electric' ? Zap : Fuel;

		return (
			<article
				aria-labelledby={titleId}
				className={cn(
					'group flex flex-col overflow-hidden rounded-xl border bg-card text-card-foreground shadow-xs transition-shadow hover:shadow-md',
					className,
				)}
			>
				<a href={href} className="relative block aspect-[8/5] overflow-hidden bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
					<img
						src={car.exterior}
						alt={`${car.name}, ${car.subtitle}`}
						width={800}
						height={500}
						loading="lazy"
						decoding="async"
						className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
					/>
					<Badge className="absolute top-3 left-3">{car.badge}</Badge>
				</a>

				<div className="flex flex-1 flex-col gap-4 p-5">
					<div>
						<p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{car.category}</p>
						<h3 id={titleId} className="mt-1 text-lg leading-tight font-semibold">
							{car.name}
						</h3>
						<p className="mt-1 text-sm text-muted-foreground">{car.subtitle}</p>
					</div>

					<ul className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm text-muted-foreground">
						<li className="flex items-center gap-2">
							<Users aria-hidden className="size-4 shrink-0" />
							{car.seats} seats
						</li>
						<li className="flex items-center gap-2">
							<Cog aria-hidden className="size-4 shrink-0" />
							{car.transmission}
						</li>
						<li className="flex items-center gap-2">
							<FuelIcon aria-hidden className="size-4 shrink-0" />
							{car.fuel}
						</li>
						<li className="flex items-center gap-2">
							<Route aria-hidden className="size-4 shrink-0" />
							{decorated.includedDistance}
						</li>
					</ul>

					<div className="mt-auto flex items-end justify-between gap-3 border-t pt-4">
						<p>
							<span className="block text-xl font-semibold tabular-nums">{formatPrice(rate.daily)}</span>
							<span className="text-xs text-muted-foreground">{rate.label}</span>
						</p>
						<a
							href={href}
							className="inline-flex items-center gap-1 rounded-md text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
						>
							Explore this car
							<span className="sr-only">: {car.name}</span>
							<ArrowRight aria-hidden className="size-4" />
						</a>
					</div>
				</div>
			</article>
		);
	};
}

/** Created once; every catalog card is an instance of this component. */
export const VehicleCard = createVehicleCard();
