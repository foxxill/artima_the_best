/**
 * «Недавно просмотренные» (`NAV-10`, P1, этап 4.6): история живёт только в браузере
 * (`localStorage`), на сервер не уходит и очищается одной кнопкой. Храним минимум полей
 * плитки, чтобы блок на главной рисовался без запросов.
 */
const STORAGE_KEY = 'artima.recentlyViewed';
const MAX_ITEMS = 8;

export interface RecentlyViewedItem {
  readonly id: string;
  readonly slug: string;
  readonly shopSlug: string;
  readonly shopName: string;
  readonly title: string;
  readonly priceFromMinor: number;
  readonly imageUrls: readonly string[];
}

function isItem(value: unknown): value is RecentlyViewedItem {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === 'string' &&
    typeof item.slug === 'string' &&
    typeof item.shopSlug === 'string' &&
    typeof item.shopName === 'string' &&
    typeof item.title === 'string' &&
    typeof item.priceFromMinor === 'number' &&
    Array.isArray(item.imageUrls) &&
    item.imageUrls.every((url) => typeof url === 'string')
  );
}

/** История просмотров: битые данные и недоступное хранилище дают пустой список. */
export function readRecentlyViewed(): RecentlyViewedItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter(isItem).slice(0, MAX_ITEMS);
  } catch {
    return [];
  }
}

/** Запоминает товар первым в списке; повторный просмотр поднимает его наверх. */
export function rememberViewed(item: RecentlyViewedItem): void {
  try {
    const rest = readRecentlyViewed().filter((entry) => entry.id !== item.id);
    const next = [item, ...rest].slice(0, MAX_ITEMS);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Приватный режим или переполненное хранилище: история просто не сохраняется.
  }
}

export function clearRecentlyViewed(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // см. rememberViewed
  }
}
