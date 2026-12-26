/**
 * bookingStates — State pattern: where a booking is now decides what can be done with it.
 *
 *   Upcoming ── picked up ──▶ Out ── returned ──▶ Returned
 *      ├─────── cancelled ──▶ Cancelled
 *      └── its days pass ───▶ Ended
 *
 * Each state is a class that answers the same questions. The parent class answers
 * "no" to all of them, and a state overrides only what it allows. The server and the
 * pages both ask the state, so every rule is written down once: here.
 */

/** What the rules need to know about a booking. */
export interface BookingFacts {
	readonly status: 'confirmed' | 'cancelled';
	readonly startDate: string;
	readonly endDate: string;
	/** When staff handed the car over and took it back, recorded on /admin/. */
	readonly pickedUpAt: string | null;
	readonly returnedAt: string | null;
}

/** What staff see next to the car. Gold means something has to happen, red that it should have happened already. */
export interface Badge {
	readonly text: string;
	readonly tone: 'plain' | 'gold' | 'red';
}

export abstract class BookingState {
	/** What customers see next to the car. */
	abstract readonly label: string;
	abstract readonly badge: Badge;
	/** The list on the staff page that the booking belongs to. */
	abstract readonly list: 'upcoming' | 'out' | 'finished' | 'cancelled';

	constructor(
		protected readonly booking: BookingFacts,
		protected readonly today: string,
	) {}

	/** The rental is still to come, or going on now. */
	get isCurrent(): boolean {
		return false;
	}

	/** From the pickup day until the car is back. The account is needed until then. */
	get isUnderWay(): boolean {
		return false;
	}

	get canPay(): boolean {
		return false;
	}

	get customerCanCancel(): boolean {
		return false;
	}

	get staffCanCancel(): boolean {
		return false;
	}

	get canPickUp(): boolean {
		return false;
	}

	get canReturn(): boolean {
		return false;
	}

	/** The step that staff can take back, if there is one. */
	get canUndo(): 'pickup' | 'return' | null {
		return null;
	}
}

/** Booked, and the car hasn't been picked up yet. */
export class Upcoming extends BookingState {
	readonly label = 'Confirmed';
	readonly list = 'upcoming';

	override get badge(): Badge {
		if (!this.hasStarted) return { text: 'Upcoming', tone: 'plain' };
		return { text: this.booking.startDate === this.today ? 'Pickup today' : 'Not picked up yet', tone: 'gold' };
	}

	override get isCurrent(): boolean {
		return true;
	}

	override get isUnderWay(): boolean {
		return this.hasStarted;
	}

	override get canPay(): boolean {
		return true;
	}

	/** Until the day before pickup. */
	override get customerCanCancel(): boolean {
		return !this.hasStarted;
	}

	override get staffCanCancel(): boolean {
		return true;
	}

	override get canPickUp(): boolean {
		return this.hasStarted;
	}

	private get hasStarted(): boolean {
		return this.booking.startDate <= this.today;
	}
}

/** The customer has the car. */
export class Out extends BookingState {
	readonly label = 'In progress';
	readonly list = 'out';

	override get badge(): Badge {
		if (this.booking.endDate < this.today) return { text: 'Late', tone: 'red' };
		return this.booking.endDate === this.today ? { text: 'Back today', tone: 'gold' } : { text: 'Out', tone: 'plain' };
	}

	override get isCurrent(): boolean {
		return true;
	}

	override get isUnderWay(): boolean {
		return true;
	}

	override get canReturn(): boolean {
		return true;
	}

	override get canUndo() {
		return 'pickup' as const;
	}
}

/** The car came back. */
export class Returned extends BookingState {
	readonly label = 'Completed';
	readonly badge: Badge = { text: 'Returned', tone: 'plain' };
	readonly list = 'finished';

	override get canUndo() {
		return 'return' as const;
	}
}

/** The booked days passed, and nobody picked the car up. */
export class Ended extends BookingState {
	readonly label = 'Completed';
	readonly badge: Badge = { text: 'Never picked up', tone: 'plain' };
	readonly list = 'finished';
}

export class Cancelled extends BookingState {
	readonly label = 'Cancelled';
	readonly badge: Badge = { text: 'Cancelled', tone: 'plain' };
	readonly list = 'cancelled';
}

/** The state of a booking on this day. The only place that compares the stored facts. */
export function stateOf(booking: BookingFacts, today: string): BookingState {
	if (booking.status === 'cancelled') return new Cancelled(booking, today);
	if (booking.returnedAt) return new Returned(booking, today);
	if (booking.pickedUpAt) return new Out(booking, today);
	return booking.endDate > today ? new Upcoming(booking, today) : new Ended(booking, today);
}
