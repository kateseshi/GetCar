/**
 * In-app notifications (the bell in the header). Server-only.
 * Each one is a row for one user; reading the list marks them read.
 */
import { getDb } from '@/lib/server/db';

export interface Notification {
	id: number;
	title: string;
	body: string;
	link: string | null;
	read: boolean;
	createdAt: string;
}

interface NotificationRow {
	notification_id: number;
	title: string;
	body: string;
	link: string | null;
	read_at: string | null;
	created_at: string;
}

export function notify(userId: number, input: { title: string; body: string; link?: string }): void {
	getDb()
		.prepare('INSERT INTO notifications (user_id, title, body, link) VALUES (?, ?, ?, ?)')
		.run(userId, input.title, input.body, input.link ?? null);
}

export function listNotifications(userId: number, limit = 50): Notification[] {
	const rows = getDb()
		.prepare(
			'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC, notification_id DESC LIMIT ?',
		)
		.all(userId, limit) as unknown as NotificationRow[];
	return rows.map((row) => ({
		id: row.notification_id,
		title: row.title,
		body: row.body,
		link: row.link,
		read: row.read_at !== null,
		createdAt: row.created_at,
	}));
}

export function unreadCount(userId: number): number {
	const row = getDb()
		.prepare('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL')
		.get(userId) as { n: number };
	return row.n;
}

export function markAllRead(userId: number, now = new Date()): void {
	getDb()
		.prepare('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL')
		.run(now.toISOString(), userId);
}
