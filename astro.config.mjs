// @ts-check
import { defineConfig } from 'astro/config';

import node from '@astrojs/node';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';

// https://astro.build/config
// Marketing pages stay static (prerendered). Account, booking and API pages
// opt out with `export const prerender = false` and run on the Node server.
export default defineConfig({
	// The site's public address, for link previews, canonical links and the sitemap.
	// Set it when building for a real server: SITE_URL=https://… npm run build
	site: process.env.SITE_URL || 'http://localhost:4321',
	adapter: node({ mode: 'standalone' }),
	integrations: [
		react(),
		// Public pages only. The pages left out here also carry a noindex tag.
		sitemap({ filter: (page) => !/\/(account|admin|book|login|logout|pay|signup)\//.test(page) }),
	],
	security: {
		// Rejects cross-site form posts (CSRF) to server-rendered pages and actions.
		checkOrigin: true,
	},
	vite: {
		plugins: [tailwindcss()],
	},
});
