/**
 * Gives an account the admin role, or takes it away again.
 *
 *   node scripts/make-admin.mjs you@example.com
 *   node scripts/make-admin.mjs you@example.com --remove
 *
 * This is the only way to become an admin: it needs access to the computer that
 * runs the site, so nobody can do it through the website.
 */
import { dirname } from 'node:path';

import { getDb } from '../src/lib/server/db.ts';

const args = process.argv.slice(2);
const role = args.includes('--remove') ? 'user' : 'admin';
const email = args.find((arg) => !arg.startsWith('--'))?.trim().toLowerCase();

if (!email) {
	console.error('Which account? Example: node scripts/make-admin.mjs you@example.com');
	process.exit(1);
}

// The database path is relative to the project folder, wherever this is started from.
process.chdir(dirname(import.meta.dirname));

const { changes } = getDb().prepare('UPDATE users SET role = ? WHERE email = ?').run(role, email);
if (changes === 0) {
	console.error(`No account uses ${email}. Create it on the site first, then run this again.`);
	process.exit(1);
}
console.log(role === 'admin' ? `${email} is now an admin. Reload the site and open Admin in the account menu.` : `${email} is no longer an admin.`);
