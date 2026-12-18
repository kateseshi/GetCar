import { formatPrice } from '@/data/cars';

/**
 * The price as Testing Library's text matcher sees it: its default normalizer
 * turns formatPrice's non-breaking spaces into ordinary spaces.
 */
export const priceText = (amount: number): string => formatPrice(amount).replace(/\u00a0/g, ' ');
