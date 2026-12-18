import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

import { GetCarEventHub } from '@/lib/eventHub';

const hasDom = typeof window !== 'undefined';

// Each test starts with an empty DOM and a fresh Singleton hub.
afterEach(() => {
	GetCarEventHub.resetForTests();
	if (!hasDom) return;
	cleanup();
	window.history.replaceState(null, '', '/');
});

// jsdom lacks these browser APIs; Radix Select calls them when it opens.
// Server tests run in the Node environment, which has no DOM at all.
if (hasDom) {
	Element.prototype.scrollIntoView ??= function scrollIntoView() {};
	Element.prototype.hasPointerCapture ??= () => false;
	Element.prototype.releasePointerCapture ??= function releasePointerCapture() {};
}
