import { apiRequest } from './client';
import type {
  AdminAttribute,
  AdminAttributeOption,
  CreateAttributeInput,
  CreateAttributeOptionInput,
  PublicTaxonomy,
  UpdateAttributeInput,
  UpdateAttributeOptionInput,
} from './types';

/**
 * Живой словарь характеристик (этап 1.2): видимые категории и активные определения.
 * Витрина и редактор товара читают его, чтобы новые определения работали без деплоя.
 */
export function getTaxonomy(): Promise<PublicTaxonomy> {
  return apiRequest<PublicTaxonomy>('/taxonomy');
}

/** Определения выбранной категории в админке (`ADM-29`, только `ADMIN`). */
export function listAdminAttributes(categoryId?: string): Promise<AdminAttribute[]> {
  const search = categoryId
    ? `?${new URLSearchParams({ categoryId }).toString()}`
    : '';
  return apiRequest<AdminAttribute[]>(`/admin/attributes${search}`);
}

export function createAttribute(input: CreateAttributeInput): Promise<AdminAttribute> {
  return apiRequest<AdminAttribute>('/admin/attributes', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** Правка без `code`/`type`/`categoryId`: на них ссылаются значения товаров и фильтры. */
export function updateAttribute(
  id: string,
  input: UpdateAttributeInput,
): Promise<AdminAttribute> {
  return apiRequest<AdminAttribute>(`/admin/attributes/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

/** Используемое определение удалить нельзя: `409 ATTRIBUTE_IN_USE`. */
export function deleteAttribute(id: string): Promise<void> {
  return apiRequest<void>(`/admin/attributes/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function createAttributeOption(
  definitionId: string,
  input: CreateAttributeOptionInput,
): Promise<AdminAttributeOption> {
  return apiRequest<AdminAttributeOption>(
    `/admin/attributes/${encodeURIComponent(definitionId)}/options`,
    { method: 'POST', body: JSON.stringify(input) },
  );
}

/** Правка значения справочника: `slug` не меняется. */
export function updateAttributeOption(
  definitionId: string,
  optionId: string,
  input: UpdateAttributeOptionInput,
): Promise<AdminAttributeOption> {
  return apiRequest<AdminAttributeOption>(
    `/admin/attributes/${encodeURIComponent(definitionId)}/options/${encodeURIComponent(optionId)}`,
    { method: 'PATCH', body: JSON.stringify(input) },
  );
}

/** Используемое значение удалить нельзя: `409 ATTRIBUTE_IN_USE`. */
export function deleteAttributeOption(definitionId: string, optionId: string): Promise<void> {
  return apiRequest<void>(
    `/admin/attributes/${encodeURIComponent(definitionId)}/options/${encodeURIComponent(optionId)}`,
    { method: 'DELETE' },
  );
}
