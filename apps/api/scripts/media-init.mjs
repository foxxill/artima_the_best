/**
 * Подготовка S3/MinIO для медиа: бакет, CORS для браузерной загрузки, публичное
 * чтение производных. Идемпотентно: можно запускать повторно.
 *
 * Запуск: npm run media:init (из корня или из apps/api).
 * Нужны S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY,
 * CORS_ORIGINS (для прод-домена) в .env.
 *
 * Скрипт для разработки: публичная политика на `media/public/*` — это то, что в проде
 * делает CDN. Приватные исходники (`media/source/*`) остаются закрытыми.
 */
import {
  CreateBucketCommand,
  HeadBucketCommand,
  PutBucketCorsCommand,
  PutBucketPolicyCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import 'dotenv/config';

const endpoint = process.env.S3_ENDPOINT;
const region = process.env.S3_REGION ?? 'us-east-1';
const bucket = process.env.S3_BUCKET;
const accessKeyId = process.env.S3_ACCESS_KEY_ID;
const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;

if (!bucket || !accessKeyId || !secretAccessKey) {
  console.error('Нужны S3_BUCKET, S3_ACCESS_KEY_ID и S3_SECRET_ACCESS_KEY в .env');
  process.exit(1);
}

const client = new S3Client({
  region,
  ...(endpoint ? { endpoint } : {}),
  forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== 'false',
  credentials: { accessKeyId, secretAccessKey },
});

const origins = (process.env.CORS_ORIGINS ?? 'http://localhost:5173,http://localhost:3000')
  .split(',')
  .map((origin) => origin.trim())
  .filter((origin) => origin.length > 0);

async function ensureBucket() {
  try {
    await client.send(new HeadBucketCommand({ Bucket: bucket }));
    console.log(`bucket ${bucket}: уже существует`);
  } catch {
    await client.send(new CreateBucketCommand({ Bucket: bucket }));
    console.log(`bucket ${bucket}: создан`);
  }
}

async function ensureCors() {
  await client.send(
    new PutBucketCorsCommand({
      Bucket: bucket,
      CORSConfiguration: {
        CORSRules: [
          {
            AllowedOrigins: origins,
            AllowedMethods: ['PUT', 'GET', 'HEAD'],
            AllowedHeaders: ['content-type', 'content-length'],
            ExposeHeaders: ['ETag'],
            MaxAgeSeconds: 3600,
          },
        ],
      },
    }),
  );
  console.log(`cors: разрешены PUT/GET/HEAD с ${origins.join(', ')}`);
}

async function ensurePublicRead() {
  const policy = {
    Version: '2012-10-17',
    Statement: [
      {
        Sid: 'PublicProductImages',
        Effect: 'Allow',
        Principal: '*',
        Action: ['s3:GetObject'],
        Resource: [`arn:aws:s3:::${bucket}/media/public/*`],
      },
    ],
  };

  await client.send(
    new PutBucketPolicyCommand({ Bucket: bucket, Policy: JSON.stringify(policy) }),
  );
  console.log('policy: публичное чтение media/public/* (исходники закрыты)');
}

await ensureBucket();
await ensureCors();
try {
  await ensurePublicRead();
} catch (error) {
  // s3rver и часть локальных эмуляторов не реализуют PutBucketPolicy.
  if (process.env.S3_EMULATOR === 'true') {
    console.warn('policy: S3-эмулятор не поддерживает PutBucketPolicy; публичное чтение проверяется отдельно');
  } else {
    throw error;
  }
}
console.log('Готово. Теперь можно загружать фото товара из кабинета мастера.');
