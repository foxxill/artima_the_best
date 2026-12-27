# Программа продуктовой карты · цикл 0 · этапы 0.1–0.2: основания и открытые решения

**Дата:** 2026-12-27.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.2.1–4.2.2.
**Статус:** оба этапа закрыты (документация, кода нет).

## 1. Что сделано

### Этап 0.1 — план программы и ADR

- составлен и принят нормативный план программы
  [`product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md) (циклы 0–15, этапы,
  открытые решения, реестр заглушек, правила «не блокируемся»);
- ADR (статус «принято, уточняется»):
  [`0006-taxonomy-and-attributes.md`](../../decisions/0006-taxonomy-and-attributes.md),
  [`0007-payments-commission-and-ledger.md`](../../decisions/0007-payments-commission-and-ledger.md),
  [`0008-brand-onboarding-team-and-kyc.md`](../../decisions/0008-brand-onboarding-team-and-kyc.md),
  [`0010-notifications-outbox-and-templates.md`](../../decisions/0010-notifications-outbox-and-templates.md),
  [`0011-trust-and-safety-cases-and-audit.md`](../../decisions/0011-trust-and-safety-cases-and-audit.md);
- обновлены индексы: [`docs/README.md`](../../README.md) (карта каталога) и
  [`docs/ROADMAP.md`](../../ROADMAP.md) (раздел программы).

### Этап 0.2 — открытые решения и карта переменных

- [`0009-marketplace-legal-and-money-model.md`](../../decisions/0009-marketplace-legal-and-money-model.md)
  — **черновик, ни один пункт не решён**: `D-01…D-05` ждут юристов, `D-06…D-20` — владельца;
  у каждой строки есть временный дефолт (гипотеза), заглушка из реестра и список этапов;
- [`docs/DEPLOYMENT.md`](../../DEPLOYMENT.md) §3.1 — карта будущих переменных
  (`PAYMENTS_*`, `MAIL_*`, `NOTIFICATION_*`, `PAYOUTS_*`, `KYC_*`, `MFA_*`, `TAX_*`,
  `LOGISTICS_*`, `TRUST_*`, `PLATFORM_*`, расширения `SEARCH_*`) с этапом появления и
  зависимым решением.

## 2. Почему так

- **Открытые вопросы не решаются исполнителем.** Зафиксированы ID, влияние и способ закрытия
  на время; код получает порт → конфиг → заглушку → тест переключения (правило 2.4 плана).
- **ADR — черновики со статусом.** ADR-0009 нельзя перевести в «принято» без юристов; остальные
  фиксируют технические решения (`T-01…T-06`) и уточняются в своих этапах.
- **Карта переменных — защита от «тихих» env.** Ни одна новая переменная не появится в коде без
  строки в §3.1 и в `apps/api/.env.example`.

## 3. Заглушки, затронутые этапом

Строки реестра плана (§3.2) остаются в силе; на этих этапах ничего не реализовано, поэтому
новых заглушек нет. `PRODUCT_PUBLISH_WORKER_ENABLED` отмечен как уже существующий (реализован в
«Кабинетах v1», этап 7).

## 4. Проверки

- документация: все относительные ссылки в новых ADR и отчётах разрешаются (проверено поиском
  файлов по путям);
- код не менялся: `npm run check -w art-shop-backend` и `npm run web:check` остаются зелёными
  (455 и 213 тестов на момент закрытия «Кабинетов v1» этапа 7).

## 5. Следующий шаг

Этап 0.3 — флаги, системный баннер, статус сервиса и maintenance: схема `platform`
(`FeatureFlag`, `SystemBanner`, `MaintenanceWindow`), `GET /api/system/status`, админские
маршруты, `SystemFlagsProvider`/`SystemBanner` на web, воркер `PLATFORM_WORKER_ENABLED` и
`503 MAINTENANCE_ACTIVE` для изменяющих запросов.
