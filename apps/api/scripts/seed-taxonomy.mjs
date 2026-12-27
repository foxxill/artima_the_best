/**
 * Идемпотентный словарь характеристик категорий (этап 1.1, ADR-0006).
 * Запуск: `npm run seed:taxonomy` (нужен DATABASE_URL и уже выполненный `seed:categories`).
 *
 * Скрипт делает две вещи:
 * 1) upsert определений и опций по slug корня — словарь можно править в админке,
 *    повторный прогон возвращает состав к коду (это dev/demo-сид, не миграция);
 * 2) бэкфилл значений существующих товаров: обязательные атрибуты категории,
 *    `material` — по совпадению `Product.materials` с опциями. Заполненные значения
 *    не перезаписываются, поэтому прогон безопасен.
 *
 * Порядок для демо: seed:categories → seed:demo → seed:taxonomy.
 */
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import pg from 'pg';

/** Определения и опции; `defaults` — чем заполнить обязательное значение при бэкфилле. */
const TAXONOMY = [
  {
    slug: 'odezhda',
    definitions: [
      {
        code: 'material',
        name: 'Материал',
        type: 'MULTISELECT',
        isRequired: true,
        isFilterable: true,
        fallbackOption: 'drugoe',
        options: [
          ['hlopok', 'Хлопок', ['хлопок', 'cotton']],
          ['len', 'Лён', ['лён', 'лен', 'linen']],
          ['sherst', 'Шерсть', ['шерсть', 'wool']],
          ['sherst-merinosa', 'Шерсть мериноса', ['шерсть мериноса', 'меринос']],
          ['poliaster', 'Полиэстер', ['полиэстер', 'polyester']],
          ['elastan', 'Эластан', ['эластан']],
          ['futer', 'Футер', ['футер']],
          ['viskoza', 'Вискоза', ['вискоза']],
          ['denim', 'Деним', ['деним', 'джинса']],
          ['drugoe', 'Другое', []],
        ],
      },
      {
        code: 'razmer',
        name: 'Размер',
        type: 'MULTISELECT',
        isRequired: true,
        isFilterable: true,
        options: [
          ['xs', 'XS', []],
          ['s', 'S', []],
          ['m', 'M', []],
          ['l', 'L', []],
          ['xl', 'XL', []],
          ['xxl', 'XXL', []],
          ['unisex', 'Универсальный', ['универсальный', 'one size']],
        ],
        defaults: { option: 'm' },
      },
      {
        code: 'posadka',
        name: 'Посадка',
        type: 'SELECT',
        isFilterable: true,
        options: [
          ['oversize', 'Oversize', ['оверсайз']],
          ['pryamaya', 'Прямая', []],
          ['pritalennaya', 'Приталенная', []],
          ['svobodnaya', 'Свободная', []],
        ],
      },
      {
        code: 'uhod',
        name: 'Уход',
        type: 'TEXT',
        help: 'Стирка, глажка, особенности ткани',
      },
    ],
  },
  {
    slug: 'aksessuary',
    definitions: [
      {
        code: 'material',
        name: 'Материал',
        type: 'MULTISELECT',
        isRequired: true,
        isFilterable: true,
        fallbackOption: 'drugoe',
        options: [
          ['serebro', 'Серебро', ['серебро', 'silver']],
          ['latun', 'Латунь', ['латунь', 'brass']],
          ['stal', 'Сталь', ['сталь', 'steel']],
          ['metall', 'Металл', ['металл', 'metal']],
          ['emal', 'Эмаль', ['эмаль']],
          ['kozha', 'Кожа', ['кожа', 'leather']],
          ['tekstil', 'Текстиль', ['текстиль', 'ткань']],
          ['polimernaya-glina', 'Полимерная глина', ['полимерная глина']],
          ['steklo', 'Стекло', ['стекло', 'glass']],
          ['akril', 'Акрил', ['акрил']],
          ['spirt', 'Спирт', ['спирт']],
          ['efirnye-masla', 'Эфирные масла', ['эфирные масла']],
          ['drugoe', 'Другое', []],
        ],
      },
      {
        code: 'metall',
        name: 'Металл',
        type: 'SELECT',
        isFilterable: true,
        options: [
          ['serebro-925', 'Серебро 925', ['серебро']],
          ['latun', 'Латунь', ['латунь']],
          ['melhior', 'Мельхиор', ['мельхиор']],
          ['stal', 'Сталь', ['сталь']],
        ],
      },
      {
        code: 'pokrytie',
        name: 'Покрытие',
        type: 'SELECT',
        isFilterable: true,
        options: [
          ['bez-pokrytiya', 'Без покрытия', []],
          ['zolochenie', 'Золочение', ['позолота']],
          ['rodirovanie', 'Родирование', []],
          ['emal', 'Эмаль', ['эмаль']],
        ],
      },
    ],
  },
  {
    slug: 'dom',
    definitions: [
      {
        code: 'material',
        name: 'Материал',
        type: 'MULTISELECT',
        isRequired: true,
        isFilterable: true,
        fallbackOption: 'drugoe',
        options: [
          ['keramika', 'Керамика', ['керамика', 'ceramics']],
          ['glazur', 'Глазурь', ['глазурь']],
          ['sherst', 'Шерсть', ['шерсть', 'wool']],
          ['len', 'Лён', ['лён', 'лен', 'linen']],
          ['hlopok', 'Хлопок', ['хлопок', 'cotton']],
          ['puh', 'Пух', ['пух']],
          ['hollofajber', 'Холлофайбер', ['холлофайбер']],
          ['derevo', 'Дерево', ['дерево']],
          ['fanera', 'Фанера', ['фанера']],
          ['probka', 'Пробка', ['пробка']],
          ['steklo', 'Стекло', ['стекло', 'glass']],
          ['vosk', 'Воск', ['воск']],
          ['soevyj-vosk', 'Соевый воск', ['соевый воск']],
          ['metall', 'Металл', ['металл', 'metal']],
          ['bumaga', 'Бумага', ['бумага']],
          ['karton', 'Картон', ['картон']],
          ['drugoe', 'Другое', []],
        ],
      },
      {
        code: 'gabarity',
        name: 'Габариты (Д × Ш × В)',
        type: 'DIMENSIONS',
        unit: 'см',
        help: 'Длина, ширина и высота в сантиметрах',
      },
      {
        code: 'ves',
        name: 'Вес',
        type: 'NUMBER',
        unit: 'кг',
      },
      {
        code: 'cvet',
        name: 'Цвет',
        type: 'MULTISELECT',
        isFilterable: true,
        options: [
          ['belyj', 'Белый', ['белый']],
          ['chernyj', 'Чёрный', ['чёрный', 'черный']],
          ['seryj', 'Серый', ['серый']],
          ['bezh', 'Бежевый', ['бежевый']],
          ['sinij', 'Синий', ['синий']],
          ['terrakota', 'Терракота', ['терракота', 'терракотовый']],
          ['zelenyj', 'Зелёный', ['зелёный', 'зеленый']],
        ],
      },
      {
        code: 'uhod',
        name: 'Уход',
        type: 'TEXT',
      },
    ],
  },
  {
    slug: 'art-print',
    definitions: [
      {
        code: 'tehnika',
        name: 'Техника',
        type: 'SELECT',
        isRequired: true,
        isFilterable: true,
        options: [
          ['cifrovaya-pechat', 'Цифровая печать', ['цифровая печать', 'печать']],
          ['shelkografiya', 'Шелкография', ['шелкография']],
          ['linogravyura', 'Линогравюра', ['линогравюра']],
          ['fotopechat', 'Фотопечать', ['фотопечать']],
          ['akvarel', 'Акварель', ['акварель']],
          ['tush', 'Тушь', ['тушь']],
        ],
        defaults: { option: 'cifrovaya-pechat' },
      },
      {
        code: 'format',
        name: 'Формат',
        type: 'SELECT',
        isRequired: true,
        isFilterable: true,
        options: [
          ['a5', 'A5', []],
          ['a4', 'A4', []],
          ['a3', 'A3', []],
          ['a2', 'A2', []],
          ['30x40', '30 × 40 см', []],
          ['40x50', '40 × 50 см', []],
          ['50x70', '50 × 70 см', []],
        ],
        defaults: { option: 'a4' },
      },
      {
        code: 'tirazh',
        name: 'Тираж',
        type: 'NUMBER',
        unit: 'шт.',
        isFilterable: true,
      },
      {
        code: 'podpis',
        name: 'Подпись автора',
        type: 'BOOL',
      },
    ],
  },
  {
    slug: 'kollektsionnoe',
    definitions: [
      {
        code: 'sostojanie',
        name: 'Состояние',
        type: 'SELECT',
        isRequired: true,
        isFilterable: true,
        options: [
          ['novoe', 'Новое', ['новое']],
          ['kak-novoe', 'Как новое', ['как новое']],
          ['s-istoriej', 'С историей', []],
        ],
        defaults: { option: 'novoe' },
      },
      {
        code: 'seriya',
        name: 'Серия',
        type: 'TEXT',
      },
      {
        code: 'komplektnost',
        name: 'Комплектность',
        type: 'TEXT',
      },
      {
        code: 'god-vypuska',
        name: 'Год выпуска',
        type: 'NUMBER',
        unit: 'год',
        isFilterable: true,
      },
    ],
  },
  {
    slug: 'personalizaciya',
    definitions: [
      {
        code: 'material',
        name: 'Материал',
        type: 'MULTISELECT',
        isFilterable: true,
        options: [
          ['keramika', 'Керамика', ['керамика']],
          ['steklo', 'Стекло', ['стекло']],
          ['plastik', 'Пластик', ['пластик', 'поликарбонат']],
          ['tekstil', 'Текстиль', ['текстиль', 'хлопок']],
          ['bumaga', 'Бумага', ['бумага', 'картон']],
          ['kozha', 'Кожа', ['кожа']],
          ['metall', 'Металл', ['металл', 'сталь']],
        ],
      },
      {
        code: 'parametry',
        name: 'Параметры персонализации',
        type: 'TEXT',
        isRequired: true,
        help: 'Что можно изменить: имя, надпись, цвет, макет',
        defaults: { text: 'Надпись или имя по согласованию с покупателем' },
      },
      {
        code: 'srok-izgotovleniya',
        name: 'Срок изготовления',
        type: 'NUMBER',
        unit: 'дн.',
        isRequired: true,
        isFilterable: true,
        defaults: { number: 7 },
      },
      {
        code: 'gravirovka',
        name: 'Гравировка',
        type: 'BOOL',
      },
    ],
  },
];

/** Конфиг определения по корню и коду: нужен бэкфиллу для `defaults` и `fallbackOption`. */
const CONFIG_BY_KEY = new Map(
  TAXONOMY.flatMap((group) =>
    group.definitions.map((definition) => [`${group.slug}:${definition.code}`, definition]),
  ),
);

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

try {
  const categories = await loadCategories();
  const categoryIds = new Map(categories.map((category) => [category.slug, category.id]));
  let definitionsCount = 0;
  let optionsCount = 0;

  for (const group of TAXONOMY) {
    const categoryId = categoryIds.get(group.slug);
    if (!categoryId) {
      throw new Error(
        `Категория «${group.slug}» не найдена — сначала выполните npm run seed:categories`,
      );
    }

    let position = 0;
    for (const definition of group.definitions) {
      const definitionId = await upsertDefinition(categoryId, definition, position);
      position += 1;
      definitionsCount += 1;

      let optionPosition = 0;
      for (const [slug, value, synonyms] of definition.options ?? []) {
        await upsertOption(definitionId, slug, value, synonyms ?? [], optionPosition);
        optionPosition += 1;
        optionsCount += 1;
      }
    }
  }

  const backfill = await backfillProducts(categories);
  console.log(`Словарь: определений ${definitionsCount}, опций ${optionsCount}`);
  console.log(`Бэкфилл: товаров ${backfill.products}, значений ${backfill.values}`);
} finally {
  await client.end();
}

async function loadCategories() {
  const { rows } = await client.query('SELECT "id", "slug", "path" FROM catalog."Category"');
  return rows;
}

async function upsertDefinition(categoryId, definition, position) {
  const { rows } = await client.query(
    `INSERT INTO catalog."AttributeDefinition"
       ("id", "categoryId", "includeDescendants", "code", "name", "help", "type", "unit",
        "isRequired", "isFilterable", "position", "isActive", "createdAt", "updatedAt")
     VALUES ($1, $2, true, $3, $4, $5, $6, $7, $8, $9, $10, true, now(), now())
     ON CONFLICT ("categoryId", "code") DO UPDATE
        SET "name" = EXCLUDED."name",
            "help" = EXCLUDED."help",
            "type" = EXCLUDED."type",
            "unit" = EXCLUDED."unit",
            "isRequired" = EXCLUDED."isRequired",
            "isFilterable" = EXCLUDED."isFilterable",
            "position" = EXCLUDED."position",
            "includeDescendants" = EXCLUDED."includeDescendants",
            "isActive" = true,
            "updatedAt" = now()
     RETURNING "id"`,
    [
      randomUUID(),
      categoryId,
      definition.code,
      definition.name,
      definition.help ?? null,
      definition.type,
      definition.unit ?? null,
      definition.isRequired ?? false,
      definition.isFilterable ?? false,
      position,
    ],
  );
  return rows[0].id;
}

async function upsertOption(definitionId, slug, value, synonyms, position) {
  await client.query(
    `INSERT INTO catalog."AttributeOption"
       ("id", "definitionId", "value", "slug", "synonyms", "position", "isActive", "createdAt", "updatedAt")
     VALUES ($1, $2, $3, $4, $5, $6, true, now(), now())
     ON CONFLICT ("definitionId", "slug") DO UPDATE
        SET "value" = EXCLUDED."value",
            "synonyms" = EXCLUDED."synonyms",
            "position" = EXCLUDED."position",
            "isActive" = true,
            "updatedAt" = now()`,
    [randomUUID(), definitionId, value, slug, synonyms, position],
  );
}

/**
 * Заполняет обязательные характеристики существующих товаров; `material` — по совпадению
 * `Product.materials` с опциями словаря. Уже заполненные значения не перезаписываются.
 */
async function backfillProducts(categories) {
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const [{ rows: products }, { rows: definitions }, { rows: options }, { rows: existing }] =
    await Promise.all([
      client.query('SELECT "id", "categoryId", "materials" FROM catalog."Product"'),
      client.query(
        `SELECT d."id", d."categoryId", d."code", d."type", d."isRequired", d."includeDescendants",
                c."path" AS "categoryPath"
           FROM catalog."AttributeDefinition" d
           JOIN catalog."Category" c ON c."id" = d."categoryId"
          WHERE d."isActive"`,
      ),
      client.query(
        `SELECT "id", "definitionId", "slug", "value", "synonyms"
           FROM catalog."AttributeOption" WHERE "isActive"`,
      ),
      client.query('SELECT "productId", "definitionId" FROM catalog."ProductAttribute"'),
    ]);

  const filled = new Set(existing.map((row) => `${row.productId}:${row.definitionId}`));
  const optionsByDefinition = groupBy(options, (option) => option.definitionId);
  // Предок идёт раньше потомка: при совпадении кода более близкое определение перекрывает.
  const sortedDefinitions = [...definitions].sort(
    (left, right) => left.categoryPath.length - right.categoryPath.length,
  );

  let productCount = 0;
  let valueCount = 0;

  for (const product of products) {
    const category = categoryById.get(product.categoryId);
    if (!category) {
      continue;
    }

    const applicable = new Map();
    for (const definition of sortedDefinitions) {
      const own = definition.categoryId === product.categoryId;
      const inherited =
        definition.includeDescendants && category.path.startsWith(definition.categoryPath);
      if (own || inherited) {
        applicable.set(definition.code, definition);
      }
    }

    const materials = normalizeList(product.materials);
    let touched = false;

    for (const definition of applicable.values()) {
      if (filled.has(`${product.id}:${definition.id}`)) {
        continue;
      }

      const owner = categoryById.get(definition.categoryId);
      const config = CONFIG_BY_KEY.get(`${owner?.slug}:${definition.code}`);
      const values = buildValues(
        definition,
        config,
        optionsByDefinition.get(definition.id) ?? [],
        materials,
      );

      for (const value of values) {
        await insertValue(product.id, definition.id, value);
        valueCount += 1;
        touched = true;
      }
      if (values.length > 0) {
        filled.add(`${product.id}:${definition.id}`);
      }
    }

    if (touched) {
      productCount += 1;
    }
  }

  return { products: productCount, values: valueCount };
}

/** Значения для товара: `material` — из его материалов, остальное — по `defaults` конфига. */
function buildValues(definition, config, options, materials) {
  if (definition.code === 'material' && options.length > 0) {
    const matched = options.filter((option) => matchesMaterial(option, materials));
    if (matched.length > 0) {
      const selected = definition.type === 'SELECT' ? matched.slice(0, 1) : matched;
      return selected.map((option) => ({ optionId: option.id }));
    }
  }

  if (!definition.isRequired) {
    return [];
  }

  const fallback = pickFallbackOption(options, config);
  switch (definition.type) {
    case 'SELECT':
    case 'MULTISELECT':
      return fallback ? [{ optionId: fallback.id }] : [];
    case 'TEXT':
      return [{ valueText: config?.defaults?.text ?? 'Уточняется' }];
    case 'NUMBER':
      return [{ valueNumber: config?.defaults?.number ?? 1 }];
    case 'BOOL':
      return [{ valueBool: config?.defaults?.bool ?? true }];
    case 'DIMENSIONS': {
      const dimensions = config?.defaults?.dimensions ?? [];
      const [length, width, height] = dimensions;
      return length && width && height
        ? [{ valueLength: length, valueWidth: width, valueHeight: height }]
        : [];
    }
    default:
      return [];
  }
}

function pickFallbackOption(options, config) {
  if (config?.defaults?.option) {
    const preferred = options.find((option) => option.slug === config.defaults.option);
    if (preferred) {
      return preferred;
    }
  }
  if (config?.fallbackOption) {
    return options.find((option) => option.slug === config.fallbackOption) ?? null;
  }
  return null;
}

function matchesMaterial(option, materials) {
  if (materials.size === 0) {
    return false;
  }
  const candidates = [option.value, option.slug, ...(option.synonyms ?? [])].map(normalize);
  return candidates.some((candidate) => materials.has(candidate));
}

function normalize(value) {
  return String(value).trim().toLowerCase();
}

function normalizeList(values) {
  return new Set((values ?? []).map(normalize));
}

function groupBy(rows, keyOf) {
  const map = new Map();
  for (const row of rows) {
    const key = keyOf(row);
    const list = map.get(key);
    if (list) {
      list.push(row);
    } else {
      map.set(key, [row]);
    }
  }
  return map;
}

async function insertValue(productId, definitionId, value) {
  await client.query(
    `INSERT INTO catalog."ProductAttribute"
       ("id", "productId", "definitionId", "optionId", "valueText", "valueNumber", "valueBool",
        "valueLength", "valueWidth", "valueHeight", "createdAt", "updatedAt")
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, now(), now())
     ON CONFLICT DO NOTHING`,
    [
      randomUUID(),
      productId,
      definitionId,
      value.optionId ?? null,
      value.valueText ?? null,
      value.valueNumber ?? null,
      value.valueBool ?? null,
      value.valueLength ?? null,
      value.valueWidth ?? null,
      value.valueHeight ?? null,
    ],
  );
}

