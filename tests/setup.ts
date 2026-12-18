import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

import { GetCarEventHub } from '@/lib/eventHub';

// Each test starts with an empty DOM and a fresh Singleton hub.
afterEach(() => {
	cleanup();
	GetCarEventHub.resetForTests();
	window.history.replaceState(null, '', '/');
});

// jsdom lacks these browser APIs; Radix Select calls them when it opens.
Element.prototype.scrollIntoView ??= function scrollIntoView() {};
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.releasePointerCapture ??= function releasePointerCapture() {};
