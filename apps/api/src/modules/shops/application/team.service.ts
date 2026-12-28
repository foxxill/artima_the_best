import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { NotificationQueue } from '../../../shared/kernel/notifications/notification-queue.port.js';
import { AuthService, isValidEmail, normalizeEmail } from '../../identity/index.js';
import {
  assertShopAccess,
  SHOP_ROLE_LABELS,
  shopPermissions,
  type InvitableShopRole,
  type ShopAccess,
  type ShopAction,
  type ShopRole,
} from '../domain/shop-permissions.js';
import {
  assertInvitationPending,
  assertNotOwner,
  assertTeamLimit,
  invitationExpiresAt,
  isInvitationExpired,
  TEAM_MEMBER_LIMIT,
} from '../domain/shop-team.js';
import type { InvitationStatus, ShopInvitation } from '../domain/team.entity.js';
import { TeamRepository } from '../domain/team.repository.js';
import type { Shop } from '../domain/shop.entity.js';
import { ShopRepository } from '../domain/shop.repository.js';
import type { InviteMemberBody } from './dto/team.dto.js';
import { ShopAccessService } from './shop-access.service.js';

/** Код события письма-приглашения: совпадает с `code` шаблона (этап 3.4). */
export const TEAM_INVITATION_EVENT = 'team.invitation';

export interface TeamMemberView {
  readonly accountId: string;
  readonly email: string;
  readonly role: ShopRole;
  readonly roleLabel: string;
  readonly isOwner: boolean;
  readonly invitedByUserId: string | null;
  readonly joinedAt: Date;
}

export interface TeamInvitationView {
  readonly id: string;
  readonly email: string;
  readonly role: InvitableShopRole;
  readonly roleLabel: string;
  readonly status: InvitationStatus;
  readonly expiresAt: Date;
  /** Срок вышел, а приглашение всё ещё `PENDING`: в списке помечается как просроченное. */
  readonly expired: boolean;
  readonly invitedByUserId: string;
  readonly createdAt: Date;
}

/** Команда бренда (`STU-29`): владелец, участники, приглашения и лимит P0. */
export interface TeamView {
  readonly shopId: string;
  readonly myRole: ShopRole;
  readonly limit: number;
  readonly members: readonly TeamMemberView[];
  readonly invitations: readonly TeamInvitationView[];
}

/** Права текущего пользователя в бренде: по ним UI скрывает недоступные разделы. */
export interface ShopAccessView {
  readonly shopId: string;
  readonly role: ShopRole;
  readonly roleLabel: string;
  readonly permissions: Readonly<Record<ShopAction, ShopAccess>>;
}

/** Публичная карточка приглашения для страницы `/invite/{token}` (`AUTH-07`). */
export interface PublicInvitationView {
  readonly shopName: string;
  readonly shopSlug: string;
  readonly email: string;
  readonly role: InvitableShopRole;
  readonly roleLabel: string;
  readonly expiresAt: Date;
  readonly status: InvitationStatus;
  /** Аккаунт с таким email уже есть: страница предложит вход, а не регистрацию. */
  readonly accountExists: boolean;
}

export interface AcceptedInvitation {
  readonly shopId: string;
  readonly shopName: string;
  readonly role: InvitableShopRole;
}

/**
 * Команда бренда и права (этап 3.4, PRODUCT_MAP §4.10, `STU-29`, `AUTH-07`).
 * Владелец один и не удаляется; приглашение живёт 7 дней, повторное обновляет срок;
 * лимит P0 — владелец плюс два участника (ожидающие приглашения считаются).
 */
@Injectable()
export class TeamService {
  constructor(
    private readonly team: TeamRepository,
    private readonly shops: ShopRepository,
    private readonly access: ShopAccessService,
    private readonly identity: AuthService,
    private readonly notifications: NotificationQueue,
  ) {}

  /** `GET /api/studio/access`: роль и карта прав текущего пользователя. */
  async getAccess(userId: string): Promise<ShopAccessView> {
    const access = await this.access.resolve(userId);
    if (!access) {
      throw DomainError.notFound('SHOP_NOT_FOUND', 'Бренд не создан');
    }
    const role = access.role as ShopRole;
    return {
      shopId: access.shopId,
      role,
      roleLabel: SHOP_ROLE_LABELS[role],
      permissions: shopPermissions(role),
    };
  }

  /** `GET /api/studio/team`: владелец, участники и приглашения. */
  async getTeam(userId: string): Promise<TeamView> {
    const { shop, role } = await this.requireTeamAccess(userId);
    return this.buildTeamView(shop, role);
  }

  /** `POST /api/studio/team`: приглашение по email; повторное обновляет срок и роль. */
  async invite(userId: string, body: InviteMemberBody): Promise<TeamView> {
    const { shop, role } = await this.requireTeamAccess(userId);
    const email = normalizeEmail(body.email);
    if (!isValidEmail(email)) {
      throw DomainError.validation('INVALID_EMAIL', 'Некорректный email');
    }
    if (await this.isAlreadyInTeam(shop, email)) {
      throw DomainError.conflict('TEAM_MEMBER_EXISTS', 'Этот участник уже в команде бренда', {
        email,
      });
    }

    const now = new Date();
    const expiresAt = invitationExpiresAt(now);
    const token = randomBytes(32).toString('base64url');
    const pending = await this.team.findPendingInvitation(shop.id, email);

    let invitation: ShopInvitation;
    if (pending) {
      // Повторное приглашение: тот же email, новый срок и, возможно, новая роль.
      invitation = await this.team.refreshInvitation({
        invitationId: pending.id,
        role: body.role,
        tokenHash: hashToken(token),
        invitedByUserId: userId,
        expiresAt,
      });
    } else {
      const [members, pendingCount] = await Promise.all([
        this.team.countMembers(shop.id),
        this.team.countPendingInvitations(shop.id),
      ]);
      assertTeamLimit(members, pendingCount);
      invitation = await this.team.createInvitation({
        shopId: shop.id,
        email,
        role: body.role,
        tokenHash: hashToken(token),
        invitedByUserId: userId,
        expiresAt,
      });
    }

    const inviter = await this.identity.getAccount(userId);
    await this.notifications.enqueue({
      eventType: TEAM_INVITATION_EVENT,
      recipientEmail: email,
      data: {
        inviterName: inviter?.email ?? 'Команда ARTIMA',
        brandName: shop.name,
        roleTitle: SHOP_ROLE_LABELS[body.role],
        link: `/invite/${token}`,
        expiresAt: formatDateRu(expiresAt),
      },
      // Ключ привязан к сроку: повторное приглашение шлёт новое письмо, дубль — нет.
      idempotencyKey: `${TEAM_INVITATION_EVENT}:${invitation.id}:${expiresAt.getTime()}`,
    });

    return this.buildTeamView(shop, role);
  }

  /** `PATCH /api/studio/team/:accountId`: смена роли участника. */
  async updateMemberRole(
    userId: string,
    accountId: string,
    role: InvitableShopRole,
  ): Promise<TeamView> {
    const { shop, role: myRole } = await this.requireTeamAccess(userId);
    if (accountId === shop.ownerUserId) {
      assertNotOwner();
    }
    const member = await this.team.findMember(shop.id, accountId);
    if (!member) {
      throw DomainError.notFound('TEAM_MEMBER_NOT_FOUND', 'Участник команды не найден');
    }
    await this.team.upsertMember({
      shopId: shop.id,
      accountId,
      role,
      invitedByUserId: member.invitedByUserId,
    });
    return this.buildTeamView(shop, myRole);
  }

  /** `DELETE /api/studio/team/:accountId`: удаление участника; владелец не удаляется. */
  async removeMember(userId: string, accountId: string): Promise<TeamView> {
    const { shop, role } = await this.requireTeamAccess(userId);
    if (accountId === shop.ownerUserId) {
      assertNotOwner();
    }
    const removed = await this.team.removeMember(shop.id, accountId);
    if (!removed) {
      throw DomainError.notFound('TEAM_MEMBER_NOT_FOUND', 'Участник команды не найден');
    }
    return this.buildTeamView(shop, role);
  }

  /** `DELETE /api/studio/team/invitations/:id`: отзыв ожидающего приглашения. */
  async cancelInvitation(userId: string, invitationId: string): Promise<TeamView> {
    const { shop, role } = await this.requireTeamAccess(userId);
    const invitation = await this.team.findInvitationById(shop.id, invitationId);
    if (!invitation) {
      throw DomainError.notFound('INVITATION_NOT_FOUND', 'Приглашение не найдено');
    }
    if (invitation.status !== 'PENDING') {
      throw DomainError.conflict('INVITATION_ALREADY_USED', 'Приглашение уже закрыто', {
        status: invitation.status,
      });
    }
    await this.team.setInvitationStatus(invitation.id, 'REVOKED');
    return this.buildTeamView(shop, role);
  }

  /** `GET /api/auth/invitations/:token`: карточка приглашения без входа (`AUTH-07`). */
  async getInvitation(token: string): Promise<PublicInvitationView> {
    const invitation = await this.requireInvitation(token);
    const shop = await this.requireInvitationShop(invitation);
    const account = await this.identity.findAccountByEmail(invitation.email);
    return {
      shopName: shop.name,
      shopSlug: shop.slug,
      email: invitation.email,
      role: invitation.role,
      roleLabel: SHOP_ROLE_LABELS[invitation.role],
      expiresAt: invitation.expiresAt,
      status: invitation.status,
      accountExists: account !== null,
    };
  }

  /**
   * `POST /api/auth/invitations/:token/accept`: участник появляется в команде, а
   * аккаунт получает роль `SELLER` — иначе кабинет бренда остался бы закрыт.
   */
  async acceptInvitation(token: string, accountId: string): Promise<AcceptedInvitation> {
    const invitation = await this.requireInvitation(token);
    const account = await this.identity.getAccount(accountId);
    if (!account) {
      throw DomainError.unauthorized('UNAUTHORIZED', 'Требуется вход');
    }
    if (account.email !== invitation.email) {
      throw DomainError.forbidden(
        'INVITATION_EMAIL_MISMATCH',
        'Приглашение выдано на другой email',
        { email: invitation.email },
      );
    }
    const shop = await this.requireInvitationShop(invitation);
    if (shop.ownerUserId === accountId) {
      throw DomainError.conflict('TEAM_MEMBER_EXISTS', 'Вы уже владелец этого бренда');
    }
    if (await this.team.findMember(shop.id, accountId)) {
      throw DomainError.conflict('TEAM_MEMBER_EXISTS', 'Вы уже в команде бренда');
    }

    const [members, pending] = await Promise.all([
      this.team.countMembers(shop.id),
      this.team.countPendingInvitations(shop.id),
    ]);
    // Приглашение, которое принимают, уже не ожидает — из лимита вычитаем его.
    assertTeamLimit(members, Math.max(pending - 1, 0));

    await this.team.upsertMember({
      shopId: shop.id,
      accountId,
      role: invitation.role,
      invitedByUserId: invitation.invitedByUserId,
    });
    await this.team.setInvitationStatus(invitation.id, 'ACCEPTED', accountId);
    await this.identity.grantRole(accountId, 'SELLER');

    return { shopId: shop.id, shopName: shop.name, role: invitation.role };
  }

  /** `POST /api/auth/invitations/:token/decline`: отказ без входа и без аккаунта. */
  async declineInvitation(token: string): Promise<void> {
    const invitation = await this.requireInvitation(token);
    await this.team.setInvitationStatus(invitation.id, 'DECLINED');
  }



  /** Команда доступна владельцу и администратору бренда (строка `Команда` матрицы). */
  private async requireTeamAccess(userId: string): Promise<{ shop: Shop; role: ShopRole }> {
    const access = await this.access.resolve(userId);
    if (!access) {
      throw DomainError.notFound('SHOP_NOT_FOUND', 'Бренд не создан');
    }
    const role = access.role as ShopRole;
    assertShopAccess(role, 'TEAM', 'FULL');
    const [shop] = await this.shops.findByIds([access.shopId]);
    if (!shop) {
      throw DomainError.notFound('SHOP_NOT_FOUND', 'Бренд не создан');
    }
    return { shop, role };
  }

  private async requireInvitation(token: string): Promise<ShopInvitation> {
    const invitation = await this.team.findInvitationByTokenHash(hashToken(token));
    if (!invitation) {
      throw DomainError.notFound('INVITATION_INVALID', 'Приглашение недействительно');
    }
    assertInvitationPending(invitation, new Date());
    return invitation;
  }

  private async requireInvitationShop(invitation: ShopInvitation): Promise<Shop> {
    const [shop] = await this.shops.findByIds([invitation.shopId]);
    if (!shop) {
      throw DomainError.notFound('INVITATION_INVALID', 'Приглашение недействительно');
    }
    return shop;
  }

  /** Email уже в команде: владелец или участник. */
  private async isAlreadyInTeam(shop: Shop, email: string): Promise<boolean> {
    const owner = await this.identity.getAccount(shop.ownerUserId);
    if (owner?.email === email) {
      return true;
    }
    const members = await this.team.listMembers(shop.id);
    for (const member of members) {
      const account = await this.identity.getAccount(member.accountId);
      if (account?.email === email) {
        return true;
      }
    }
    return false;
  }

  private async buildTeamView(shop: Shop, myRole: ShopRole): Promise<TeamView> {
    const [members, invitations, owner] = await Promise.all([
      this.team.listMembers(shop.id),
      this.team.listInvitations(shop.id),
      this.identity.getAccount(shop.ownerUserId),
    ]);
    const now = new Date();

    const memberViews: TeamMemberView[] = [
      {
        accountId: shop.ownerUserId,
        email: owner?.email ?? '',
        role: 'SHOP_OWNER',
        roleLabel: SHOP_ROLE_LABELS.SHOP_OWNER,
        isOwner: true,
        invitedByUserId: null,
        joinedAt: shop.createdAt,
      },
    ];
    for (const member of members) {
      const account = await this.identity.getAccount(member.accountId);
      memberViews.push({
        accountId: member.accountId,
        email: account?.email ?? '',
        role: member.role,
        roleLabel: SHOP_ROLE_LABELS[member.role],
        isOwner: false,
        invitedByUserId: member.invitedByUserId,
        joinedAt: member.createdAt,
      });
    }

    return {
      shopId: shop.id,
      myRole,
      limit: TEAM_MEMBER_LIMIT,
      members: memberViews,
      invitations: invitations.map((invitation) => ({
        id: invitation.id,
        email: invitation.email,
        role: invitation.role,
        roleLabel: SHOP_ROLE_LABELS[invitation.role],
        status: invitation.status,
        expiresAt: invitation.expiresAt,
        expired: isInvitationExpired(invitation, now),
        invitedByUserId: invitation.invitedByUserId,
        createdAt: invitation.createdAt,
      })),
    };
  }
}

/** В БД хранится только sha256 токена: утечка таблицы не даёт принять приглашение. */
function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Дата в письме: `дд.мм.гггг` без зависимости от локали сервера. */
function formatDateRu(date: Date): string {
  const day = String(date.getUTCDate()).padStart(2, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${day}.${month}.${date.getUTCFullYear()}`;
}

