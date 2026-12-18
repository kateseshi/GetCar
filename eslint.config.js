// ESLint flat config (spec §7.4): TypeScript, Astro, React hooks and security rules.
import js from '@eslint/js';
import astro from 'eslint-plugin-astro';
import reactHooks from 'eslint-plugin-react-hooks';
import security from 'eslint-plugin-security';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
	{ ignores: ['dist/', 'coverage/', '.astro/', 'node_modules/', 'reports/'] },

	js.configs.recommended,
	...tseslint.configs.recommended,
	...astro.configs.recommended,
	security.configs.recommended,

	{
		files: ['**/*.{ts,tsx}'],
		plugins: { 'react-hooks': reactHooks },
		rules: reactHooks.configs.recommended.rules,
	},

	{
		languageOptions: { globals: { ...globals.browser, ...globals.node } },
		rules: {
			// No raw HTML injection anywhere (XSS).
			'no-restricted-syntax': [
				'error',
				{ selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: 'Do not inject raw HTML.' },
			],
			'no-eval': 'error',
			'no-implied-eval': 'error',
			'no-new-func': 'error',
		},
	},

	// shadcn/ui components are generated code; keep the security rules, relax style rules.
	{
		files: ['src/components/ui/**'],
		rules: { 'react-hooks/purity': 'off' },
	},
);
