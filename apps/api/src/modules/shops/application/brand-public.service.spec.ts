import { describe, expect, it, vi } from 'vitest';
import type { BrandApplication } from '../domain/application.entity.js';
import type { ApplicationRepository } from '../domain/application.repository.js';
import type { VerificationCase } from '../domain/verification.entity.js';
import type { VerificationCaseRepository } from '../domain/verification.repository.js';
import { BrandPublicService } from './brand-public.service.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');

function application(payload: Record<string, unknown> | null): BrandApplication {
  return {
    id: 'app-1',
    shopId: 'shop-1',
    stage: 'APPROVED',
    draftPayload: null,
    submittedPayload: payload,
    brandName: 'Мастерская Анны',
    contactEmail: 'anna@example.com',
    categoryIds: [],
    priceFromMinor: null,
    priceToMinor: null,
    publicTokenHash: null,
    submittedAt: NOW,
    decisionAt: NOW,
    reapplyAfter: null,
    waitlistReason: null,
    reviewMessage: null,
    curatorUserId: null,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function verification(status: VerificationCase['status']): VerificationCase {
  return {
    id: 'ver-1',
    shopId: 'shop-1',
    status,
    provider: 'fake',
    providerReference: null,
    documents: [],
    startedAt: NOW,
    reviewedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function build(stubs: {
  readonly application?: BrandApplication | null;
  readonly verification?: VerificationCase | null;
}) {
  const applications = {
    findApproved: vi.fn(async () => stubs.application ?? null),
  };
  const verificationRepo = {
    findByShop: vi.fn(async () => stubs.verification ?? null),
  };
  const service = new BrandPublicService(
    applications as unknown as ApplicationRepository,
    verificationRepo as unknown as VerificationCaseRepository,
  );
  return { service, applications, verificationRepo };
}

describe('BrandPublicService', () => {
  it('без заявки и проверки: не проверен, продавца и страны нет', async () => {
    const { service } = build({});

    await expect(service.getBrandPublicInfo('shop-1')).resolves.toEqual({
      verified: false,
      country: null,
      seller: null,
    });
  });

  it('одобренная заявка даёт юрлицо и страну, VERIFIED — значок проверки', async () => {
    const { service } = build({
      application: application({
        brand: { country: 'Россия' },
        legal: { entityType: 'IP', registrationData: 'ИНН 770000000000', country: 'Россия' },
      }),
      verification: verification('VERIFIED'),
    });

    await expect(service.getBrandPublicInfo('shop-1')).resolves.toEqual({
      verified: true,
      country: 'Россия',
      seller: { entityType: 'IP', registrationData: 'ИНН 770000000000', country: 'Россия' },
    });
  });

  it('неполный юридический блок не отдаётся как продавец', async () => {
    const { service } = build({
      application: application({ legal: { entityType: 'IP' } }),
      verification: verification('PENDING'),
    });

    await expect(service.getBrandPublicInfo('shop-1')).resolves.toEqual({
      verified: false,
      country: null,
      seller: null,
    });
  });

  it('чужая форма payload не ломает разбор', async () => {
    const { service } = build({
      application: application({ brand: 'строка', legal: ['массив'] }),
    });

    await expect(service.getBrandPublicInfo('shop-1')).resolves.toEqual({
      verified: false,
      country: null,
      seller: null,
    });
  });
});
