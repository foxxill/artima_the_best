import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import type {
  AddApplicationMessageData,
  ApplicationDecisionData,
  ApplicationMessage,
  ApplicationMessageAuthor,
  ApplicationQueueFilter,
  ApplicationStage,
  AssignApplicationData,
  BrandApplication,
  CreateApplicationData,
  SubmitApplicationData,
} from '../domain/application.entity.js';
import { ApplicationRepository } from '../domain/application.repository.js';
import { ACTIVE_APPLICATION_STAGES } from '../domain/application-stage.js';

export interface ApplicationRow {
  id: string;
  shopId: string;
  stage: string;
  draftPayload: Prisma.JsonValue | null;
  submittedPayload: Prisma.JsonValue | null;
  brandName: string | null;
  contactEmail: string | null;
  categoryIds: string[];
  priceFromMinor: number | null;
  priceToMinor: number | null;
  publicTokenHash: string | null;
  submittedAt: Date | null;
  decisionAt: Date | null;
  reapplyAfter: Date | null;
  waitlistReason: string | null;
  reviewMessage: string | null;
  curatorUserId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface MessageRow {
  id: string;
  applicationId: string;
  authorRole: string;
  authorUserId: string | null;
  body: string;
  createdAt: Date;
}

@Injectable()
export class PrismaApplicationRepository extends ApplicationRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findActive(shopId: string, tx?: DbTransaction): Promise<BrandApplication | null> {
    const db = tx ? asTransaction(tx) : this.prisma;
    const row = await db.brandApplication.findFirst({
      where: { shopId, stage: { in: [...ACTIVE_APPLICATION_STAGES] } },
      orderBy: { createdAt: 'desc' },
    });
    return row ? toApplication(row) : null;
  }

  async findLatest(shopId: string): Promise<BrandApplication | null> {
    const row = await this.prisma.brandApplication.findFirst({
      where: { shopId },
      orderBy: { createdAt: 'desc' },
    });
    return row ? toApplication(row) : null;
  }

  async findApproved(shopId: string): Promise<BrandApplication | null> {
    const row = await this.prisma.brandApplication.findFirst({
      where: { shopId, stage: 'APPROVED' },
      orderBy: { createdAt: 'desc' },
    });
    return row ? toApplication(row) : null;
  }

  async findById(id: string, tx?: DbTransaction): Promise<BrandApplication | null> {
    const db = tx ? asTransaction(tx) : this.prisma;
    const row = await db.brandApplication.findUnique({ where: { id } });
    return row ? toApplication(row) : null;
  }

  async findByTokenHash(tokenHash: string): Promise<BrandApplication | null> {
    const row = await this.prisma.brandApplication.findUnique({
      where: { publicTokenHash: tokenHash },
    });
    return row ? toApplication(row) : null;
  }

  async create(data: CreateApplicationData, tx?: DbTransaction): Promise<BrandApplication> {
    const db = tx ? asTransaction(tx) : this.prisma;
    const row = await db.brandApplication.create({
      data: { shopId: data.shopId, draftPayload: toJson(data.draftPayload) },
    });
    return toApplication(row);
  }

  async saveDraft(
    applicationId: string,
    payload: Record<string, unknown>,
    tx?: DbTransaction,
  ): Promise<BrandApplication> {
    const db = tx ? asTransaction(tx) : this.prisma;
    const row = await db.brandApplication.update({
      where: { id: applicationId },
      data: { draftPayload: toJson(payload) },
    });
    return toApplication(row);
  }

  async submit(data: SubmitApplicationData, tx?: DbTransaction): Promise<BrandApplication> {
    const db = tx ? asTransaction(tx) : this.prisma;
    const row = await db.brandApplication.update({
      where: { id: data.applicationId },
      data: {
        stage: data.stage,
        submittedPayload: toJson(data.submittedPayload),
        brandName: data.brandName,
        contactEmail: data.contactEmail,
        categoryIds: [...data.categoryIds],
        priceFromMinor: data.priceFromMinor,
        priceToMinor: data.priceToMinor,
        publicTokenHash: data.publicTokenHash,
        submittedAt: data.submittedAt,
        // Новая подача снимает прошлое решение: бренд снова ждёт ответа куратора.
        decisionAt: null,
        reapplyAfter: null,
        waitlistReason: null,
        reviewMessage: null,
      },
    });
    return toApplication(row);
  }

  async applyDecision(
    data: ApplicationDecisionData,
    tx?: DbTransaction,
  ): Promise<BrandApplication> {
    const db = tx ? asTransaction(tx) : this.prisma;
    const row = await db.brandApplication.update({
      where: { id: data.applicationId },
      data: {
        stage: data.stage,
        decisionAt: data.decisionAt,
        reapplyAfter: data.reapplyAfter,
        waitlistReason: data.waitlistReason,
        reviewMessage: data.reviewMessage,
      },
    });
    return toApplication(row);
  }

  async withdraw(applicationId: string, tx?: DbTransaction): Promise<BrandApplication> {
    const db = tx ? asTransaction(tx) : this.prisma;
    const row = await db.brandApplication.update({
      where: { id: applicationId },
      data: { stage: 'WITHDRAWN' },
    });
    return toApplication(row);
  }

  async listQueue(filter: ApplicationQueueFilter): Promise<BrandApplication[]> {
    const rows = await this.prisma.brandApplication.findMany({
      where: {
        stage: { in: [...filter.stages] },
        ...(filter.curatorUserId === undefined
          ? {}
          : { curatorUserId: filter.curatorUserId }),
      },
      // Давно ожидающие — первыми; черновики без `submittedAt` уходят в конец.
      orderBy: [{ submittedAt: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map(toApplication);
  }

  async assign(data: AssignApplicationData, tx?: DbTransaction): Promise<BrandApplication> {
    const db = tx ? asTransaction(tx) : this.prisma;
    const row = await db.brandApplication.update({
      where: { id: data.applicationId },
      data: {
        curatorUserId: data.curatorUserId,
        ...(data.stage ? { stage: data.stage } : {}),
      },
    });
    return toApplication(row);
  }

  async hasRejected(shopId: string): Promise<boolean> {
    const row = await this.prisma.brandApplication.findFirst({
      where: { shopId, stage: 'REJECTED' },
      select: { id: true },
    });
    return row !== null;
  }

  async listMessages(applicationId: string, tx?: DbTransaction): Promise<ApplicationMessage[]> {
    const db = tx ? asTransaction(tx) : this.prisma;
    const rows = await db.applicationMessage.findMany({
      where: { applicationId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toMessage);
  }

  async addMessage(
    data: AddApplicationMessageData,
    tx?: DbTransaction,
  ): Promise<ApplicationMessage> {
    const db = tx ? asTransaction(tx) : this.prisma;
    const row = await db.applicationMessage.create({
      data: {
        applicationId: data.applicationId,
        authorRole: data.authorRole,
        authorUserId: data.authorUserId,
        body: data.body,
      },
    });
    return toMessage(row);
  }
}

function asTransaction(tx: DbTransaction): Prisma.TransactionClient {
  return tx as unknown as Prisma.TransactionClient;
}

function toJson(value: Record<string, unknown> | null): Prisma.InputJsonValue | undefined {
  return value === null ? undefined : (value as Prisma.InputJsonValue);
}

function asPayload(value: Prisma.JsonValue | null): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function toApplication(row: ApplicationRow): BrandApplication {
  return {
    id: row.id,
    shopId: row.shopId,
    stage: row.stage as ApplicationStage,
    draftPayload: asPayload(row.draftPayload),
    submittedPayload: asPayload(row.submittedPayload),
    brandName: row.brandName,
    contactEmail: row.contactEmail,
    categoryIds: row.categoryIds ?? [],
    priceFromMinor: row.priceFromMinor,
    priceToMinor: row.priceToMinor,
    publicTokenHash: row.publicTokenHash,
    submittedAt: row.submittedAt,
    decisionAt: row.decisionAt,
    reapplyAfter: row.reapplyAfter,
    waitlistReason: row.waitlistReason,
    reviewMessage: row.reviewMessage,
    curatorUserId: row.curatorUserId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toMessage(row: MessageRow): ApplicationMessage {
  return {
    id: row.id,
    applicationId: row.applicationId,
    authorRole: row.authorRole as ApplicationMessageAuthor,
    authorUserId: row.authorUserId,
    body: row.body,
    createdAt: row.createdAt,
  };
}
