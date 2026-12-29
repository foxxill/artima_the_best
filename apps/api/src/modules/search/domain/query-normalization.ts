/**
 * Нормализация поискового запроса (`AI-F08`, этап 5.1): регистр, `ё` → `е`, пунктуация,
 * пробелы, транслитерация латиницы и словарь синонимов. Домен без Nest и Prisma.
 */

/** Транслитерация латиницы в кириллицу: длинные сочетания проверяются первыми. */
const TRANSLIT_PAIRS: readonly (readonly [string, string])[] = [
  ['shch', 'щ'],
  ['sch', 'щ'],
  ['yo', 'е'],
  ['yu', 'ю'],
  ['ya', 'я'],
  ['ye', 'е'],
  ['zh', 'ж'],
  ['kh', 'х'],
  ['ts', 'ц'],
  ['ch', 'ч'],
  ['sh', 'ш'],
  ['ph', 'ф'],
  ['th', 'т'],
  ['ck', 'к'],
  ['qu', 'кв'],
  ['iy', 'ий'],
  ['yy', 'ый'],
  ['a', 'а'],
  ['b', 'б'],
  ['c', 'к'],
  ['d', 'д'],
  ['e', 'е'],
  ['f', 'ф'],
  ['g', 'г'],
  ['h', 'х'],
  ['i', 'и'],
  ['j', 'дж'],
  ['k', 'к'],
  ['l', 'л'],
  ['m', 'м'],
  ['n', 'н'],
  ['o', 'о'],
  ['p', 'п'],
  ['q', 'к'],
  ['r', 'р'],
  ['s', 'с'],
  ['t', 'т'],
  ['u', 'у'],
  ['v', 'в'],
  ['w', 'в'],
  ['x', 'кс'],
  ['y', 'й'],
  ['z', 'з'],
];

/** Окончания для грубого стемминга: сравниваем основы слов, а не словоформы. */
const ENDINGS: readonly string[] = [
  'ами',
  'ями',
  'ого',
  'его',
  'ому',
  'ему',
  'ыми',
  'ими',
  'ием',
  'ия',
  'ии',
  'ию',
  'ий',
  'ой',
  'ей',
  'ую',
  'юю',
  'ая',
  'яя',
  'ое',
  'ее',
  'ые',
  'ие',
  'ов',
  'ев',
  'ам',
  'ям',
  'ах',
  'ях',
  'ом',
  'ем',
  'у',
  'ю',
  'а',
  'я',
  'ы',
  'и',
  'е',
  'о',
  'ь',
];

/** Нижний регистр, `ё` → `е`, пунктуация → пробел, одиночные пробелы. */
export function normalizeQuery(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function hasLatin(text: string): boolean {
  return /[a-z]/i.test(text);
}

/** «ceramika» → «керамика», «svecha» → «свеча»: общий словарь, без словаря синонимов. */
export function transliterateLatinToCyrillic(text: string): string {
  let result = '';
  let index = 0;
  while (index < text.length) {
    const rest = text.slice(index);
    const pair = TRANSLIT_PAIRS.find(([latin]) => rest.startsWith(latin));
    if (pair) {
      result += pair[1];
      index += pair[0].length;
      continue;
    }
    result += text[index];
    index += 1;
  }
  return result;
}

/**
 * Транслитерирует только слова с латиницей: кириллица не трогается, а слова с
 * цифрами (`E2E`, `3D`) остаются как есть — это не транслит русского слова.
 */
export function transliterateLatinWords(text: string): string {
  return text
    .split(' ')
    .map((word) => (hasLatin(word) && !/\d/.test(word) ? transliterateLatinToCyrillic(word) : word))
    .join(' ');
}

/**
 * Замена терминов словаря на канонические: целые слова и фразы, длинные термины
 * первыми, чтобы «керамическая» не перехватывалась более коротким термином.
 */
export function applySynonyms(text: string, synonyms: ReadonlyMap<string, string>): string {
  if (synonyms.size === 0 || text.length === 0) {
    return text;
  }
  const terms = [...synonyms.keys()].sort((left, right) => right.length - left.length);
  let result = text;
  for (const term of terms) {
    const canonical = synonyms.get(term);
    if (canonical === undefined || term === canonical) {
      continue;
    }
    result = replaceWholeTerm(result, term, canonical);
  }
  return result;
}

/** Грубая основа слова: «свечи» и «свеча» дают «свеч», «пледы» и «плед» — «плед». */
export function stemWord(word: string): string {
  const normalized = word.toLowerCase().replace(/ё/g, 'е');
  for (const ending of ENDINGS) {
    if (normalized.length - ending.length >= 3 && normalized.endsWith(ending)) {
      return normalized.slice(0, normalized.length - ending.length);
    }
  }
  return normalized;
}

export function tokenize(text: string): string[] {
  return text.split(/\s+/).filter((token) => token.length > 0);
}

function replaceWholeTerm(text: string, term: string, canonical: string): string {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`(^|\\s)${escaped}(?=\\s|$)`, 'g');
  return text.replace(pattern, (_match, prefix: string) => `${prefix}${canonical}`);
}
