/**
 * Общий генератор адресов (`slug`) для всех сущностей с публичной ссылкой:
 * товар, категория, бренд, подборка. Формат один — латиница, цифры и дефис;
 * лимиты и запасной адрес задаются правилами (`SlugRules`), потому что в БД
 * у бренда `^[a-z0-9-]{3,60}$`, у товара/категории/подборки — `3,120`.
 */
export interface SlugRules {
  readonly minLength: number;
  readonly maxLength: number;
  /** Адрес по умолчанию, если из названия не вышло `minLength` символов. */
  readonly fallback: string;
}

/** Транслитерация в латиницу: русский алфавит, украинские и казахские буквы. */
const TRANSLIT: Readonly<Record<string, string>> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'e',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'c',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
  і: 'i',
  ї: 'i',
  є: 'e',
  ґ: 'g',
  ә: 'a',
  қ: 'k',
  ң: 'n',
  ө: 'o',
  ұ: 'u',
  ү: 'u',
  һ: 'h',
};

export function normalizeSlug(value: string): string {
  return value.trim().toLowerCase();
}

export function isValidSlug(value: string, rules: SlugRules): boolean {
  return new RegExp(`^[a-z0-9-]{${rules.minLength},${rules.maxLength}}$`).test(value);
}

/**
 * Адрес из названия: «Плед крупной вязки» → `pled-krupnoy-vyazki`.
 * Всё, что не латиница и не цифра, становится дефисом; дефисы схлопываются,
 * по краям срезаются, длина ограничена `maxLength`.
 */
export function slugifyText(value: string, rules: SlugRules): string {
  let transliterated = '';
  for (const char of normalizeSlug(value)) {
    if ((char >= 'a' && char <= 'z') || (char >= '0' && char <= '9')) {
      transliterated += char;
    } else {
      transliterated += TRANSLIT[char] ?? '-';
    }
  }
  const cleaned = trimDashes(transliterated.replace(/-{2,}/g, '-')).slice(0, rules.maxLength);
  const trimmed = trimDashes(cleaned);
  return trimmed.length >= rules.minLength ? trimmed : rules.fallback;
}

/** Кандидат адреса: `1` → base, `2` → `base-2`, `3` → `base-3` … всегда ≤ `maxLength`. */
export function withSlugSuffix(base: string, attempt: number, rules: SlugRules): string {
  return joinSlug(base, attempt <= 1 ? '' : `-${attempt}`, rules);
}

/** Случайный хвост для последней попытки: `withSlugTail('pled', 'a1b2c3', rules)` → `pled-a1b2c3`. */
export function withSlugTail(base: string, tail: string, rules: SlugRules): string {
  const cleaned = tail.toLowerCase().replace(/[^a-z0-9]/g, '');
  return joinSlug(base, cleaned.length > 0 ? `-${cleaned}` : '', rules);
}

function joinSlug(base: string, suffix: string, rules: SlugRules): string {
  const limit = rules.maxLength - suffix.length;
  const head = trimDashes(base.slice(0, Math.max(limit, rules.minLength)));
  const safeHead = head.length >= rules.minLength ? head : rules.fallback;
  return `${safeHead}${suffix}`;
}

function trimDashes(value: string): string {
  return value.replace(/^-+|-+$/g, '');
}
