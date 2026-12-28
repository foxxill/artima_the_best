import { apiRequest } from './client';
import type {
  AcceptInvitationResponse,
  CloseRequestView,
  InvitableShopRole,
  OnboardingView,
  PublicInvitation,
  SaveSpaceInput,
  ShopAccessView,
  SpaceEditorView,
  SpacePreviewView,
  TeamView,
  VacationMode,
  VacationStateView,
} from './types';

/** Онбординг бренда (этап 3.3): чек-лист, договор, KYC/KYB и go-live. */
export function getOnboarding(): Promise<OnboardingView> {
  return apiRequest<OnboardingView>('/studio/onboarding');
}

/** Принятие версии договора продавца (`STF-05`): повтор идемпотентен. */
export function acceptAgreement(version: string): Promise<OnboardingView> {
  return apiRequest<OnboardingView>(`/studio/documents/${encodeURIComponent(version)}/accept`, {
    method: 'POST',
  });
}

/** Старт KYC/KYB (`STF-04`): в fake-режиме `auto` проверка подтверждается сразу. */
export function startVerification(): Promise<OnboardingView> {
  return apiRequest<OnboardingView>('/studio/verification/start', { method: 'POST' });
}

/** Опрос статуса KYC/KYB: `action` — решение заглушки в режиме `manual` (`ST-03`). */
export function refreshVerification(action?: 'approve' | 'decline'): Promise<OnboardingView> {
  return apiRequest<OnboardingView>('/studio/verification/refresh', {
    method: 'POST',
    body: JSON.stringify(action ? { action } : {}),
  });
}

/** Отправка на go-live review (`STF-06`): без договора и KYC — `409 ONBOARDING_INCOMPLETE`. */
export function requestGoLive(): Promise<OnboardingView> {
  return apiRequest<OnboardingView>('/studio/go-live', { method: 'POST' });
}

/** Отпуск бренда (`STF-59`, `STU-21`): `set` — окно с режимом, `cancel` — выключить. */
export function setVacation(input: {
  readonly from: string;
  readonly to: string;
  readonly mode: VacationMode;
  readonly message?: string | null;
}): Promise<VacationStateView> {
  return apiRequest<VacationStateView>('/studio/vacation', {
    method: 'POST',
    body: JSON.stringify({ action: 'set', ...input }),
  });
}

/** Выключение отпуска: бренд снова принимает заказы по обычным правилам. */
export function cancelVacation(): Promise<VacationStateView> {
  return apiRequest<VacationStateView>('/studio/vacation', {
    method: 'POST',
    body: JSON.stringify({ action: 'cancel' }),
  });
}

/** Запрос закрытия бренда (`STF-66`): новые заказы блокируются сразу, ждём исполнения. */
export function requestShopClose(): Promise<CloseRequestView> {
  return apiRequest<CloseRequestView>('/studio/close-request', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

/** Роль и карта прав участника (этап 3.4): по ним UI скрывает недоступные разделы. */
export function getShopAccess(): Promise<ShopAccessView> {
  return apiRequest<ShopAccessView>('/studio/access');
}

/** Команда бренда (`STU-29`): владелец, участники и приглашения. */
export function getTeam(): Promise<TeamView> {
  return apiRequest<TeamView>('/studio/team');
}

/** Приглашение по email: повторное обновляет срок и роль ожидающего приглашения. */
export function inviteMember(input: {
  readonly email: string;
  readonly role: InvitableShopRole;
}): Promise<TeamView> {
  return apiRequest<TeamView>('/studio/team', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** Смена роли участника: владельца изменить нельзя (`409 CANNOT_REMOVE_OWNER`). */
export function updateMemberRole(
  accountId: string,
  role: InvitableShopRole,
): Promise<TeamView> {
  return apiRequest<TeamView>(`/studio/team/${encodeURIComponent(accountId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ role }),
  });
}

/** Удаление участника: доступ пропадает сразу, владелец не удаляется. */
export function removeMember(accountId: string): Promise<TeamView> {
  return apiRequest<TeamView>(`/studio/team/${encodeURIComponent(accountId)}`, {
    method: 'DELETE',
  });
}

/** Отзыв ожидающего приглашения: ссылка из письма перестаёт работать. */
export function cancelInvitation(invitationId: string): Promise<TeamView> {
  return apiRequest<TeamView>(`/studio/team/invitations/${encodeURIComponent(invitationId)}`, {
    method: 'DELETE',
  });
}

/** Карточка приглашения без входа (`AUTH-07`): бренд, роль, срок. */
export function getInvitation(token: string): Promise<PublicInvitation> {
  return apiRequest<PublicInvitation>(`/auth/invitations/${encodeURIComponent(token)}`);
}

/** Принятие приглашения: вошедшему пароль не нужен, новый аккаунт регистрируется им. */
export function acceptInvitation(
  token: string,
  password?: string,
): Promise<AcceptInvitationResponse> {
  return apiRequest<AcceptInvitationResponse>(
    `/auth/invitations/${encodeURIComponent(token)}/accept`,
    {
      method: 'POST',
      body: JSON.stringify(password ? { password } : {}),
    },
  );
}

/** Отказ от приглашения: работает и без входа. */
export function declineInvitation(token: string): Promise<void> {
  return apiRequest<void>(`/auth/invitations/${encodeURIComponent(token)}/decline`, {
    method: 'POST',
  });
}

/** Редактор Brand Space (`STU-04`, `STF-07`, этап 4.4): блоки, правки, предупреждения. */
export function getSpace(): Promise<SpaceEditorView> {
  return apiRequest<SpaceEditorView>('/studio/space');
}

/**
 * Сохранение блоков: порядок — порядок массива. Название и лого уходят на
 * модерацию (`STF-10`), остальное публикуется сразу с пост-модерацией.
 */
export function saveSpace(input: SaveSpaceInput): Promise<SpaceEditorView> {
  return apiRequest<SpaceEditorView>('/studio/space', {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

/** Публикация блоков: черновики становятся видны на витрине сразу. */
export function publishSpace(): Promise<SpaceEditorView> {
  return apiRequest<SpaceEditorView>('/studio/space/publish', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

/** Превью Brand Space (`STU-05`, `STF-08`): все блоки, включая черновики. */
export function getSpacePreview(): Promise<SpacePreviewView> {
  return apiRequest<SpacePreviewView>('/studio/space/preview');
}
