import { describe, expect, it } from 'vitest';
import { applicationRisk } from './application-risk.js';

describe('риск заявки (этап 3.2)', () => {
  it('обычная первая заявка — LOW без флагов', () => {
    expect(
      applicationRisk({ categoryIds: ['cat-1'], riskyCategoryIds: [], previousRejected: false }),
    ).toEqual({ risk: 'LOW', flags: [] });
  });

  it('риск-категория — HIGH с флагом RISK_CATEGORY', () => {
    expect(
      applicationRisk({
        categoryIds: ['cat-1', 'cat-2'],
        riskyCategoryIds: ['cat-2'],
        previousRejected: false,
      }),
    ).toEqual({ risk: 'HIGH', flags: ['RISK_CATEGORY'] });
  });

  it('повторная подача после отказа — HIGH с флагом REAPPLY', () => {
    expect(
      applicationRisk({ categoryIds: ['cat-1'], riskyCategoryIds: [], previousRejected: true }),
    ).toEqual({ risk: 'HIGH', flags: ['REAPPLY'] });
  });

  it('оба сигнала дают оба флага', () => {
    expect(
      applicationRisk({
        categoryIds: ['cat-1'],
        riskyCategoryIds: ['cat-1'],
        previousRejected: true,
      }),
    ).toEqual({ risk: 'HIGH', flags: ['RISK_CATEGORY', 'REAPPLY'] });
  });
});
