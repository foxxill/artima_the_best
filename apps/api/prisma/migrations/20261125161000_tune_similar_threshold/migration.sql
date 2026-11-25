-- Живой прогон 9 демо-товаров: пары одного типа дают 0.6–0.77, разнотипные — 0.2–0.5.
-- 0.75 отсекал всё, поэтому стартовое значение снижено до 0.55 (MVP §7.5, stage4.md).
UPDATE "platform"."PlatformSetting"
   SET "value" = '0.55'::jsonb,
       "updatedAt" = now()
 WHERE "key" = 'similar_threshold';
