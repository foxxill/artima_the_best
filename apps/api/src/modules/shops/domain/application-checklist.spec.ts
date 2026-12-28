import { describe, expect, it } from 'vitest';
import { isDomainError } from '../../../shared/kernel/errors/domain-error.js';
import {
  APPLICATION_CHECKLIST_CRITERIA,
  assertChecklistAllowsApprove,
  assertChecklistComplete,
  parseChecklist,
  type ApplicationChecklist,
} from './application-checklist.js';

function fullChecklist(overrides: Partial<ApplicationChecklist> = {}): ApplicationChecklist {
  return {
    identity: 'PASS',
    authorship: 'PASS',
    imageRights: 'PASS',
    quality: 'PASS',
    assortment: 'PASS',
    categories: 'PASS',
    fulfillment: 'PASS',
    visualQuality: 'PASS',
    ...overrides,
  };
}

describe('чек-лист критериев заявки (этап 3.2)', () => {
  it('восемь критериев карты §4.1, неблокирующий только визуал', () => {
    expect(APPLICATION_CHECKLIST_CRITERIA).toHaveLength(8);
    expect(APPLICATION_CHECKLIST_CRITERIA.filter((c) => !c.blocking).map((c) => c.code)).toEqual([
      'visualQuality',
    ]);
  });

  it('полный чек-лист проходит проверку', () => {
    expect(assertChecklistComplete(fullChecklist())).toEqual(fullChecklist());
  });

  it('незаполненный чек-лист — 422 CHECKLIST_INCOMPLETE со списком критериев', () => {
    try {
      assertChecklistComplete({ identity: 'PASS' });
      expect.unreachable('должна быть ошибка');
    } catch (error) {
      expect(isDomainError(error)).toBe(true);
      if (isDomainError(error)) {
        expect(error.code).toBe('CHECKLIST_INCOMPLETE');
        expect(error.httpStatus).toBe(422);
        expect(error.meta?.missing).toContain('authorship');
        expect(error.meta?.missing).not.toContain('identity');
      }
    }
  });

  it('отсутствующий чек-лист — 422 CHECKLIST_INCOMPLETE со всеми критериями', () => {
    try {
      assertChecklistComplete(undefined);
      expect.unreachable('должна быть ошибка');
    } catch (error) {
      expect(isDomainError(error) && error.code).toBe('CHECKLIST_INCOMPLETE');
      expect(isDomainError(error) && (error.meta?.missing as string[]).length).toBe(8);
    }
  });

  it('одобрение при провале блокирующего критерия — 422 CHECKLIST_BLOCKED', () => {
    try {
      assertChecklistAllowsApprove(fullChecklist({ quality: 'FAIL', authorship: 'FAIL' }));
      expect.unreachable('должна быть ошибка');
    } catch (error) {
      expect(isDomainError(error)).toBe(true);
      if (isDomainError(error)) {
        expect(error.code).toBe('CHECKLIST_BLOCKED');
        expect(error.meta?.criteria).toEqual(['authorship', 'quality']);
      }
    }
  });

  it('провал неблокирующего визуала одобрение не запрещает', () => {
    expect(() => assertChecklistAllowsApprove(fullChecklist({ visualQuality: 'FAIL' }))).not.toThrow();
  });

  it('parseChecklist отбрасывает чужую форму и неполные данные', () => {
    expect(parseChecklist(null)).toBeNull();
    expect(parseChecklist({ identity: 'PASS' })).toBeNull();
    expect(parseChecklist({ ...fullChecklist(), identity: 'MAYBE' })).toBeNull();
    expect(parseChecklist(fullChecklist())).toEqual(fullChecklist());
  });
});
