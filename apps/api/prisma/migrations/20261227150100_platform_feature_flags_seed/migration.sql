-- Сид флагов витрины (этап 0.3 программы): включены, чтобы поведение после миграции не менялось.
INSERT INTO "platform"."FeatureFlag" ("key", "enabled", "scope", "version", "comment", "updatedAt")
VALUES
    ('web.home.promo', true, 'web', 1, 'Блок промо-баннеров на главной', CURRENT_TIMESTAMP),
    ('web.home.recommendations', true, 'web', 1, 'Блок рекомендаций на главной', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;
