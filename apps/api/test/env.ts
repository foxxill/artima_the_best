import 'dotenv/config';

/** Отдельная база: e2e не должны видеть данные из `art_shop` (dev). */
const DEFAULT_TEST_DATABASE_URL =
  'postgresql://postgres:postgres@localhost:5433/art_shop_test?schema=public';

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? DEFAULT_TEST_DATABASE_URL;
