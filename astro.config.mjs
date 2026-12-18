// @ts-check
import { defineConfig } from 'astro/config';

import node from '@astrojs/node';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';

// https://astro.build/config
// Marketing pages stay static (prerendered). Account, booking and API pages
// opt out with `export const prerender = false` and run on the Node server.
export default defineConfig({
	adapter: node({ mode: 'standalone' }),
	integrations: [react()],
	security: {
		// Rejects cross-site form posts (CSRF) to server-rendered pages and actions.
		checkOrigin: true,
	},
	vite: {
		plugins: [tailwindcss()],
	},
});
