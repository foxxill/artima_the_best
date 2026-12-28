import type {
  CreateInvitationData,
  InvitationStatus,
  RefreshInvitationData,
  ShopInvitation,
  ShopMember,
  UpsertMemberData,
} from './team.entity.js';

/** Команда бренда: участники и приглашения (этап 3.4, `STU-29`, `AUTH-07`). */
export abstract class TeamRepository {
  abstract listMembers(shopId: string): Promise<ShopMember[]>;

  abstract findMember(shopId: string, accountId: string): Promise<ShopMember | null>;

  /** Участие аккаунта в команде: по нему `getMyShop` находит бренд не-владельца. */
  abstract findMembershipByAccount(accountId: string): Promise<ShopMember | null>;

  abstract countMembers(shopId: string): Promise<number>;

  /** Создаёт участника или меняет его роль: одна запись на пару `(shopId, accountId)`. */
  abstract upsertMember(data: UpsertMemberData): Promise<ShopMember>;

  /** `false` — участника не было. */
  abstract removeMember(shopId: string, accountId: string): Promise<boolean>;

  abstract listInvitations(shopId: string): Promise<ShopInvitation[]>;

  abstract findInvitationById(shopId: string, invitationId: string): Promise<ShopInvitation | null>;

  /** Поиск по sha256 токена из письма: сам токен в БД не хранится. */
  abstract findInvitationByTokenHash(tokenHash: string): Promise<ShopInvitation | null>;

  abstract findPendingInvitation(shopId: string, email: string): Promise<ShopInvitation | null>;

  abstract countPendingInvitations(shopId: string): Promise<number>;

  abstract createInvitation(data: CreateInvitationData): Promise<ShopInvitation>;

  /** Повторное приглашение: новый токен, роль и срок у ожидающей записи. */
  abstract refreshInvitation(data: RefreshInvitationData): Promise<ShopInvitation>;

  abstract setInvitationStatus(
    invitationId: string,
    status: InvitationStatus,
    acceptedByUserId?: string | null,
  ): Promise<ShopInvitation | null>;
}
