import { describe, expect, it } from 'vitest';
import { publicName, reviewFlags } from './reviews.service.js';

describe('reviews', () => {
  it('shortens names', () => {
    expect(publicName('Asha Kumari Verma')).toBe('Asha V.');
    expect(publicName('Asha')).toBe('Asha');
  });
  it('flags what a moderator should look at', () => {
    expect(reviewFlags('Buy at www.cheap-stuff.com now')).toContain('link');
    expect(reviewFlags('Call me on 98765 43210 for a deal')).toContain('phone number');
    expect(reviewFlags('WHATSAPP me for a promo code')).toContain('promotion');
    expect(reviewFlags('THIS IS THE WORST PRODUCT EVER MADE')).toContain('shouting');
    expect(reviewFlags('Great sound, light on the head, and the battery lasts 60 hours.')).toEqual([]);
  });
});
