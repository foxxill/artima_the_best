import { describe, expect, it } from 'vitest';
import {
  LEAD_DAYS_BUCKETS,
  effectiveLeadDays,
  leadDaysBucket,
} from './listing-facets.js';

describe('listing facets', () => {
  it('срок отправки: leadTimeDays, затем максимум изготовления, иначе 0', () => {
    expect(effectiveLeadDays({ leadTimeDays: 5, productionDaysMax: 10 })).toBe(5);
    expect(effectiveLeadDays({ leadTimeDays: null, productionDaysMax: 10 })).toBe(10);
    expect(effectiveLeadDays({ leadTimeDays: null, productionDaysMax: null })).toBe(0);
  });

  it('корзина срока: ближайший порог, дольше последнего — null', () => {
    expect(leadDaysBucket(0)).toBe(1);
    expect(leadDaysBucket(1)).toBe(1);
    expect(leadDaysBucket(2)).toBe(3);
    expect(leadDaysBucket(7)).toBe(7);
    expect(leadDaysBucket(15)).toBe(30);
    expect(leadDaysBucket(30)).toBe(30);
    expect(leadDaysBucket(31)).toBeNull();
    expect(LEAD_DAYS_BUCKETS).toEqual([1, 3, 7, 14, 30]);
  });
});
