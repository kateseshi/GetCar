/// <reference types="vitest/config" />
// Vitest runs through Astro's Vite config, so the @/ alias and React work as in the site.
import { getViteConfig } from 'astro/config';

export default getViteConfig({
	test: {
		environment: 'jsdom',
		setupFiles: ['./tests/setup.ts'],
		include: ['tests/**/*.test.{ts,tsx}'],
		coverage: {
			provider: 'v8',
			include: ['src/lib/**/*.ts', 'src/components/ShopBrowser.tsx', 'src/components/createVehicleCard.tsx'],
			// images.ts reads the file system at build time; utils.ts is the shadcn cn() helper.
			exclude: ['src/lib/images.ts', 'src/lib/utils.ts'],
			reporter: ['text', 'html'],
			thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
		},
	},
});
