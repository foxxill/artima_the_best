import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import type {
  AcceptAgreementInput,
  AgreementDocument,
  SellerAgreement,
} from '../domain/agreement.entity.js';
import { AgreementRepository } from '../domain/agreement.repository.js';

/** Договор продавца и его принятие: `shops."AgreementDocument"` / `shops."SellerAgreement"` (этап 3.3). */
@Injectable()
export class PrismaAgreementRepository extends AgreementRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listActiveDocuments(): Promise<AgreementDocument[]> {
    const rows = await this.prisma.agreementDocument.findMany({
      where: { isActive: true },
      orderBy: [{ publishedAt: 'desc' }, { version: 'desc' }],
    });
    return rows.map(toDocument);
  }

  async findActiveByVersion(version: string): Promise<AgreementDocument | null> {
    const row = await this.prisma.agreementDocument.findFirst({
      where: { version, isActive: true },
    });
    return row ? toDocument(row) : null;
  }

  async listAccepted(shopId: string): Promise<SellerAgreement[]> {
    const rows = await this.prisma.sellerAgreement.findMany({
      where: { shopId },
      orderBy: [{ acceptedAt: 'desc' }, { id: 'desc' }],
    });
    return rows.map(toAgreement);
  }

  async accept(input: AcceptAgreementInput): Promise<SellerAgreement> {
    const existing = await this.prisma.sellerAgreement.findUnique({
      where: { shopId_documentId: { shopId: input.shopId, documentId: input.documentId } },
    });
    if (existing) {
      return toAgreement(existing);
    }
    const row = await this.prisma.sellerAgreement.create({
      data: {
        shopId: input.shopId,
        documentId: input.documentId,
        version: input.version,
        acceptedByUserId: input.acceptedByUserId,
      },
    });
    return toAgreement(row);
  }
}

function toDocument(row: {
  id: string;
  version: string;
  title: string;
  body: string;
  isDraft: boolean;
  isActive: boolean;
  publishedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}): AgreementDocument {
  return {
    id: row.id,
    version: row.version,
    title: row.title,
    body: row.body,
    isDraft: row.isDraft,
    isActive: row.isActive,
    publishedAt: row.publishedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toAgreement(row: {
  id: string;
  shopId: string;
  documentId: string;
  version: string;
  acceptedByUserId: string;
  acceptedAt: Date;
}): SellerAgreement {
  return {
    id: row.id,
    shopId: row.shopId,
    documentId: row.documentId,
    version: row.version,
    acceptedByUserId: row.acceptedByUserId,
    acceptedAt: row.acceptedAt,
  };
}
