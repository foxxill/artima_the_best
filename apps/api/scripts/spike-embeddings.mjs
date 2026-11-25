/**
 * Спайк S1: размерность и стоимость эмбеддингов AITunnel.
 *
 * Запуск: node scripts/spike-embeddings.mjs
 * Нужны AI_BASE_URL, AI_API_KEY, EMBEDDING_MODEL в .env.
 * Скрипт без типов и сборки: Node 22.16 не умеет запускать .ts без флагов,
 * а тянуть tsx ради одного вызова модели незачем.
 */
import 'dotenv/config';

const baseUrl = process.env.AI_BASE_URL;
const apiKey = process.env.AI_API_KEY;
const model = process.env.EMBEDDING_MODEL;

if (!baseUrl || !apiKey || !model) {
  console.error('Нужны AI_BASE_URL, AI_API_KEY и EMBEDDING_MODEL в .env');
  process.exit(1);
}

const samples = [
  'Плед из шерсти мериноса, серый, 130x170 см',
  'Керамическая кружка ручной работы, глазурь «море»',
  'Серьги из серебра с лабрадоритом',
];

const startedAt = Date.now();
const response = await fetch(`${baseUrl.replace(/\/+$/, '')}/embeddings`, {
  method: 'POST',
  headers: {
    authorization: `Bearer ${apiKey}`,
    'content-type': 'application/json',
  },
  body: JSON.stringify({ model, input: samples }),
  signal: AbortSignal.timeout(60_000),
});

if (!response.ok) {
  console.error(`HTTP ${response.status}: ${await response.text()}`);
  process.exit(1);
}

const body = await response.json();
const vectors = (body.data ?? []).map((item) => item.embedding ?? []);
const dimensions = vectors[0]?.length ?? 0;
const consistent = vectors.length === samples.length && vectors.every((v) => v.length === dimensions);

console.log(`model:       ${body.model ?? model}`);
console.log(`vectors:     ${vectors.length} из ${samples.length}`);
console.log(`dimensions:  ${dimensions}`);
console.log(`consistent:  ${consistent}`);
console.log(`elapsed:     ${Date.now() - startedAt} ms`);
console.log(`usage:       ${JSON.stringify(body.usage ?? {})}`);
console.log('');
console.log(`Схема:       Unsupported("vector(${dimensions})")`);
console.log(`Конфиг:      EMBEDDING_MODEL=${body.model ?? model}, EMBEDDING_DIMENSIONS=${dimensions}`);
console.log('');
console.log('Бюджет: умножьте usage.total_tokens на цену модели и на число товаров.');
console.log('Пример: 5000 товаров × ~120 токенов документа = 600k токенов на полный backfill.');

if (!consistent) {
  console.error('ВНИМАНИЕ: векторы разной длины или пришло меньше, чем отправлено.');
  process.exit(1);
}
