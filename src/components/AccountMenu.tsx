/**
 * Header account area: "Sign in" when signed out; a notification bell with
 * the unread count and an account menu when signed in.
 * The header is static HTML, so this island asks /api/session who is signed in.
 */
import { useEffect, useRef, useState } from 'react';
import { Bell, ChevronDown, ClipboardList, LogOut, User } from 'lucide-react';

interface Session {
	user: { name: string; admin: boolean } | null;
	unread: number;
}

/** How often to refresh the unread count while the page is open. */
const REFRESH_MS = 60_000;

export default function AccountMenu() {
	const [session, setSession] = useState<Session | null>(null);
	const [open, setOpen] = useState(false);
	const menuRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		let active = true;
		const load = () =>
			fetch('/api/session', { headers: { Accept: 'application/json' }, credentials: 'same-origin' })
				.then((response) => (response.ok ? (response.json() as Promise<Session>) : { user: null, unread: 0 }))
				.then((data) => active && setSession(data))
				.catch(() => active && setSession({ user: null, unread: 0 }));
		load();
		const timer = window.setInterval(() => document.visibilityState === 'visible' && load(), REFRESH_MS);
		return () => {
			active = false;
			window.clearInterval(timer);
		};
	}, []);

	// Close the menu on Escape or a click outside it.
	useEffect(() => {
		if (!open) return;
		const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
		const onClick = (event: MouseEvent) => !menuRef.current?.contains(event.target as Node) && setOpen(false);
		document.addEventListener('keydown', onKey);
		document.addEventListener('mousedown', onClick);
		return () => {
			document.removeEventListener('keydown', onKey);
			document.removeEventListener('mousedown', onClick);
		};
	}, [open]);

	// Reserve the space while loading so the header doesn't jump.
	if (!session) return <span aria-hidden className="inline-block h-10 w-20" />;

	if (!session.user) {
		const { pathname, search } = window.location;
		const onAuthPage = pathname.startsWith('/login') || pathname.startsWith('/signup');
		const next = encodeURIComponent(onAuthPage ? (new URLSearchParams(search).get('next') ?? '/') : pathname + search);
		return (
			<a
				href={`/login/?next=${next}`}
				className="inline-flex h-10 items-center gap-2 rounded-full border border-white/15 px-4 text-sm font-medium text-cream transition-colors hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
			>
				<User aria-hidden className="size-4" />
				Sign in
			</a>
		);
	}

	const unreadLabel = session.unread > 0 ? `Notifications, ${session.unread} unread` : 'Notifications';

	return (
		<div className="flex items-center gap-1.5">
			<a
				href="/account/notifications/"
				aria-label={unreadLabel}
				className="relative inline-flex size-10 items-center justify-center rounded-full text-cream transition-colors hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
			>
				<Bell aria-hidden className="size-5" />
				{session.unread > 0 && (
					<span
						aria-hidden
						className="absolute top-1 right-1 flex min-w-4.5 items-center justify-center rounded-full bg-gold px-1 text-[10px] leading-4.5 font-bold text-[#17130b]"
					>
						{session.unread > 9 ? '9+' : session.unread}
					</span>
				)}
			</a>

			<div ref={menuRef} className="relative">
				<button
					type="button"
					aria-haspopup="menu"
					aria-expanded={open}
					onClick={() => setOpen((value) => !value)}
					className="inline-flex h-10 items-center gap-2 rounded-full border border-white/15 pr-3 pl-1.5 text-sm font-medium text-cream transition-colors hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
				>
					<span aria-hidden className="flex size-7 items-center justify-center rounded-full bg-gold/20 font-semibold text-gold">
						{session.user.name.charAt(0).toUpperCase()}
					</span>
					<span className="hidden max-w-28 truncate sm:inline">{session.user.name}</span>
					<span className="sr-only sm:hidden">Account menu</span>
					<ChevronDown aria-hidden className="size-4" />
				</button>

				{open && (
					<div role="menu" className="absolute top-full right-0 z-40 mt-3 w-56 rounded-2xl border bg-raised p-2 shadow-2xl">
						<a role="menuitem" href="/account/" className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm hover:bg-white/5">
							<User aria-hidden className="size-4" />
							My account and bookings
						</a>
						<a role="menuitem" href="/account/notifications/" className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm hover:bg-white/5">
							<Bell aria-hidden className="size-4" />
							Notifications
							{session.unread > 0 && <span className="ml-auto text-xs text-gold">{session.unread} new</span>}
						</a>
						{session.user.admin && (
							<a role="menuitem" href="/admin/" className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm hover:bg-white/5">
								<ClipboardList aria-hidden className="size-4" />
								Admin
							</a>
						)}
						<form method="POST" action="/logout/?_action=logout" className="mt-1 border-t pt-1">
							<button role="menuitem" type="submit" className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm hover:bg-white/5">
								<LogOut aria-hidden className="size-4" />
								Sign out
							</button>
						</form>
					</div>
				)}
			</div>
		</div>
	);
}
