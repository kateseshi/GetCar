/**
 * /robots.txt: search engines may read the whole site; the sitemap lists its public pages.
 * Sign-in, booking and account pages are not blocked here on purpose: they carry
 * a noindex tag, and a search engine can only see it if it may open the page.
 */
import type { APIRoute } from 'astro';

export const GET: APIRoute = ({ site }) =>
	new Response(`User-agent: *\nAllow: /\n\nSitemap: ${new URL('/sitemap-index.xml', site)}\n`);
