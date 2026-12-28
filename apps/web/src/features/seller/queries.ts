import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createShop,
  getMyApplication,
  getMyShop,
  saveApplicationDraft,
  sendApplicationMessage,
  submitBrandApplication,
  updateMyShop,
  withdrawBrandApplication,
} from '../../api/shops';
import {
  adjustStock,
  archiveProduct,
  bulkUpdateProducts,
  cancelProductSchedule,
  createProduct,
  deleteProduct,
  duplicateProduct,
  listSellerProducts,
  publishProduct,
  restoreProduct,
  scheduleProductPublish,
  setProductVisibility,
  submitProduct,
  unpublishProduct,
  updateProduct,
  type AdjustStockBody,
} from '../../api/seller';
import type { BulkProductsInput, SellerProduct, UpdateProductInput } from '../../api/types';
import {
  acceptAgreement,
  cancelInvitation,
  cancelVacation,
  getOnboarding,
  getShopAccess,
  getSpace,
  getSpacePreview,
  getTeam,
  inviteMember,
  publishSpace,
  refreshVerification,
  removeMember,
  requestGoLive,
  requestShopClose,
  saveSpace,
  setVacation,
  startVerification,
  updateMemberRole,
} from '../../api/studio';
import type {
  InvitableShopRole,
  OnboardingView,
  SaveSpaceInput,
  SpaceEditorView,
  TeamView,
  VacationMode,
  VacationStateView,
} from '../../api/types';

export const myShopKey = ['my-shop'] as const;
export const myApplicationKey = ['my-application'] as const;
export const sellerProductsKey = ['seller-products'] as const;
export const onboardingKey = ['studio-onboarding'] as const;
export const shopAccessKey = ['shop-access'] as const;
export const teamKey = ['studio-team'] as const;
export const spaceKey = ['studio-space'] as const;
export const spacePreviewKey = ['studio-space-preview'] as const;

export function useMyShop() {
  return useQuery({
    queryKey: myShopKey,
    queryFn: getMyShop,
    retry: false,
  });
}

/** Заявка бренда на допуск: грузится только когда бренд уже создан. */
export function useMyApplication(enabled: boolean) {
  return useQuery({
    queryKey: myApplicationKey,
    queryFn: getMyApplication,
    enabled,
    retry: false,
  });
}

/** Автосохранение черновика: кэш не сбрасываем, мастер сам держит состояние формы. */
export function useSaveApplicationDraft() {
  return useMutation({ mutationFn: saveApplicationDraft });
}

export function useSubmitBrandApplication() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: submitBrandApplication,
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: myShopKey }),
        client.invalidateQueries({ queryKey: myApplicationKey }),
      ]);
    },
  });
}

export function useWithdrawApplication() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: withdrawBrandApplication,
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: myShopKey }),
        client.invalidateQueries({ queryKey: myApplicationKey }),
      ]);
    },
  });
}

export function useSendApplicationMessage() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: sendApplicationMessage,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: myApplicationKey });
    },
  });
}

export function useSellerProducts(enabled: boolean) {
  return useQuery({
    queryKey: sellerProductsKey,
    queryFn: listSellerProducts,
    enabled,
  });
}

/** Онбординг бренда (этап 3.3): чек-лист, договор, KYC и go-live. */
export function useOnboarding(enabled = true) {
  return useQuery({
    queryKey: onboardingKey,
    queryFn: getOnboarding,
    enabled,
    retry: false,
  });
}

/**
 * Команды онбординга возвращают весь снимок `OnboardingView`: кладём его в кэш
 * сразу, без повторного запроса.
 */
function useOnboardingCommand<TArg>(command: (arg: TArg) => Promise<OnboardingView>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (arg: TArg) => command(arg),
    onSuccess: (view) => {
      client.setQueryData(onboardingKey, view);
    },
  });
}

export function useAcceptAgreement() {
  return useOnboardingCommand<string>((version) => acceptAgreement(version));
}

export function useStartVerification() {
  return useOnboardingCommand<void>(() => startVerification());
}

export function useRefreshVerification() {
  return useOnboardingCommand<'approve' | 'decline' | undefined>((action) =>
    refreshVerification(action),
  );
}

export function useRequestGoLive() {
  return useOnboardingCommand<void>(() => requestGoLive());
}

/**
 * Права участника команды (этап 3.4): по ним кабинет скрывает недоступные разделы.
 * Пока ответа нет или запрос не удался, UI показывает всё — API всё равно проверит.
 */
export function useShopAccess(enabled = true) {
  return useQuery({
    queryKey: shopAccessKey,
    // Стрелка, а не ссылка: в тестах модуль `api/studio` подменяется целиком, и
    // отсутствующая функция должна дать ошибку запроса, а не падение рендера.
    queryFn: () => getShopAccess(),
    enabled,
    retry: false,
  });
}

/** Команда бренда (`STU-29`): владелец, участники и приглашения. */
export function useTeam(enabled = true) {
  return useQuery({
    queryKey: teamKey,
    queryFn: getTeam,
    enabled,
    retry: false,
  });
}

/** Команды команды возвращают весь снимок `TeamView`: кладём его в кэш сразу. */
function useTeamCommand<TArg>(command: (arg: TArg) => Promise<TeamView>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (arg: TArg) => command(arg),
    onSuccess: (view) => {
      client.setQueryData(teamKey, view);
    },
  });
}

export function useInviteMember() {
  return useTeamCommand<{ readonly email: string; readonly role: InvitableShopRole }>(
    (input) => inviteMember(input),
  );
}

export function useUpdateMemberRole() {
  return useTeamCommand<{ readonly accountId: string; readonly role: InvitableShopRole }>((input) =>
    updateMemberRole(input.accountId, input.role),
  );
}

export function useRemoveMember() {
  return useTeamCommand<string>((accountId) => removeMember(accountId));
}

export function useCancelInvitation() {
  return useTeamCommand<string>((invitationId) => cancelInvitation(invitationId));
}

/** Команды отпуска и закрытия (этап 3.6): обновляем бренд и публичную витрину. */
function useShopLifecycleInvalidation() {
  const client = useQueryClient();
  return async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: myShopKey }),
      client.invalidateQueries({ queryKey: ['shop'] }),
      client.invalidateQueries({ queryKey: ['product'] }),
    ]);
  };
}

function useVacationCommand<TArg>(command: (arg: TArg) => Promise<VacationStateView>) {
  const invalidate = useShopLifecycleInvalidation();
  return useMutation({
    mutationFn: (arg: TArg) => command(arg),
    onSuccess: invalidate,
  });
}

export function useSetVacation() {
  return useVacationCommand<{
    readonly from: string;
    readonly to: string;
    readonly mode: VacationMode;
    readonly message?: string | null;
  }>((input) => setVacation(input));
}

export function useCancelVacation() {
  return useVacationCommand<void>(() => cancelVacation());
}

/** Запрос закрытия бренда (`STF-66`): возвращает, сколько заказов ещё держат бренд. */
export function useRequestShopClose() {
  const invalidate = useShopLifecycleInvalidation();
  return useMutation({
    mutationFn: () => requestShopClose(),
    onSuccess: invalidate,
  });
}

/** Редактор Brand Space (`STU-04`, `STF-07`, этап 4.4): блоки, правки, предупреждения. */
export function useSpace(enabled = true) {
  return useQuery({
    queryKey: spaceKey,
    // Стрелка, а не ссылка: в тестах модуль `api/studio` подменяется целиком.
    queryFn: () => getSpace(),
    enabled,
    retry: false,
  });
}

/** Превью Brand Space (`STU-05`, `STF-08`): все блоки, включая черновики. */
export function useSpacePreview(enabled: boolean) {
  return useQuery({
    queryKey: spacePreviewKey,
    queryFn: () => getSpacePreview(),
    enabled,
    retry: false,
  });
}

/** Сохранение блоков: ответ редактора кладём в кэш сразу, витрину перечитываем. */
export function useSaveSpace() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: SaveSpaceInput) => saveSpace(input),
    onSuccess: async (view: SpaceEditorView) => {
      client.setQueryData(spaceKey, view);
      await Promise.all([
        client.invalidateQueries({ queryKey: spacePreviewKey }),
        client.invalidateQueries({ queryKey: myShopKey }),
        client.invalidateQueries({ queryKey: ['brand-space'] }),
      ]);
    },
  });
}

/** Публикация блоков: черновики становятся видны на витрине сразу. */
export function usePublishSpace() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => publishSpace(),
    onSuccess: async (view: SpaceEditorView) => {
      client.setQueryData(spaceKey, view);
      await Promise.all([
        client.invalidateQueries({ queryKey: spacePreviewKey }),
        client.invalidateQueries({ queryKey: ['brand-space'] }),
      ]);
    },
  });
}

export function useCreateShop() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: createShop,
    onSuccess: async () => {
      // Cookie уже перевыпущен сервером с ролью SELLER — обновляем и сессию, и бренд.
      await Promise.all([
        client.invalidateQueries({ queryKey: myShopKey }),
        client.invalidateQueries({ queryKey: ['session'] }),
      ]);
    },
  });
}

export function useUpdateMyShop() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: updateMyShop,
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: myShopKey }),
        client.invalidateQueries({ queryKey: ['shop'] }),
      ]);
    },
  });
}

export function useCreateProduct() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: createProduct,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: sellerProductsKey });
    },
  });
}

export function usePublishProduct() {
  return useSellerProductCommand(publishProduct);
}

/** Подача карточки на проверку (этап 2.3): результат — состояние проверки и замечания. */
export function useSubmitProduct() {
  const invalidate = useSellerCatalogInvalidation();
  return useMutation({
    mutationFn: (productId: string) => submitProduct(productId),
    onSuccess: invalidate,
  });
}

/** Общая инвалидация после смены статуса или видимости товара. */
function useSellerCatalogInvalidation() {
  const client = useQueryClient();
  return async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: sellerProductsKey }),
      client.invalidateQueries({ queryKey: ['products'] }),
      client.invalidateQueries({ queryKey: ['product'] }),
      client.invalidateQueries({ queryKey: ['search'] }),
    ]);
  };
}

function useSellerProductCommand(command: (productId: string) => Promise<SellerProduct>) {
  const invalidate = useSellerCatalogInvalidation();
  return useMutation({
    mutationFn: (productId: string) => command(productId),
    onSuccess: invalidate,
  });
}

export function useUnpublishProduct() {
  return useSellerProductCommand(unpublishProduct);
}

export function useArchiveProduct() {
  return useSellerProductCommand(archiveProduct);
}

export function useRestoreProduct() {
  return useSellerProductCommand(restoreProduct);
}

/** Удаление черновика (этап 2.5): товар с заказами вернёт `409 PRODUCT_HAS_ORDERS`. */
export function useDeleteProduct() {
  const invalidate = useSellerCatalogInvalidation();
  return useMutation({
    mutationFn: (productId: string) => deleteProduct(productId),
    onSuccess: invalidate,
  });
}

export function useSetProductVisibility() {
  const invalidate = useSellerCatalogInvalidation();
  return useMutation({
    mutationFn: (input: { readonly productId: string; readonly isHidden: boolean }) =>
      setProductVisibility(input.productId, input.isHidden),
    onSuccess: invalidate,
  });
}

export function useUpdateProduct() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { readonly productId: string; readonly body: UpdateProductInput }) =>
      updateProduct(input.productId, input.body),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: sellerProductsKey }),
        client.invalidateQueries({ queryKey: ['products'] }),
        client.invalidateQueries({ queryKey: ['product'] }),
      ]);
    },
  });
}

export interface AdjustStockInput {
  readonly productId: string;
  readonly variantId: string;
  readonly body: AdjustStockBody;
}

export function useAdjustStock() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: AdjustStockInput) =>
      adjustStock(input.productId, input.variantId, input.body),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: sellerProductsKey }),
        client.invalidateQueries({ queryKey: ['products'] }),
        client.invalidateQueries({ queryKey: ['product'] }),
      ]);
    },
  });
}

/** Массовые действия (этап 6): после пачки обновляем те же ключи, что и одиночные правки. */
export function useBulkUpdateProducts() {
  const invalidate = useSellerCatalogInvalidation();
  return useMutation({
    mutationFn: (input: BulkProductsInput) => bulkUpdateProducts(input),
    onSuccess: invalidate,
  });
}

/** Копия товара (этап 6): новый черновик появляется в списке кабинета. */
export function useDuplicateProduct() {
  const invalidate = useSellerCatalogInvalidation();
  return useMutation({
    mutationFn: (productId: string) => duplicateProduct(productId),
    onSuccess: invalidate,
  });
}

/** Отложенная публикация (этап 7): дата в ISO, после успеха список перечитывается. */
export function useScheduleProduct() {
  const invalidate = useSellerCatalogInvalidation();
  return useMutation({
    mutationFn: (input: { readonly productId: string; readonly publishAt: string }) =>
      scheduleProductPublish(input.productId, input.publishAt),
    onSuccess: invalidate,
  });
}

export function useCancelProductSchedule() {
  const invalidate = useSellerCatalogInvalidation();
  return useMutation({
    mutationFn: (productId: string) => cancelProductSchedule(productId),
    onSuccess: invalidate,
  });
}
