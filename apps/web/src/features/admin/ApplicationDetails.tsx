import type { BrandApplication } from '../../api/types';
import { formatMinor } from '../../lib/money';
import { APPLICATION_STAGE_LABEL } from '../seller/labels';

/** Блоки заявки v2 (этап 3.1): снимок поданной заявки, иначе черновик. */
export function ApplicationDetails({
  application,
  returnPolicy,
}: {
  readonly application: BrandApplication;
  readonly returnPolicy: string | null;
}) {
  const payload = application.submittedPayload ?? application.draftPayload ?? {};
  const contact = payload.contact ?? {};
  const brand = payload.brand ?? {};
  const legal = payload.legal ?? {};
  const production = payload.production ?? {};
  const logistics = payload.logistics ?? {};
  const works = payload.portfolio?.works ?? [];
  const priceRange =
    application.priceFromMinor !== null && application.priceToMinor !== null
      ? `${formatMinor(application.priceFromMinor)} — ${formatMinor(application.priceToMinor)}`
      : '—';

  return (
    <dl className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
      <Row label="Стадия" value={APPLICATION_STAGE_LABEL[application.stage]} />
      <Row
        label="Контакт"
        value={
          [contact.name, contact.role, contact.email, contact.phone].filter(Boolean).join(', ') ||
          '—'
        }
      />
      <Row
        label="Бренд"
        value={[brand.name, brand.country, brand.year].filter(Boolean).join(', ') || '—'}
      />
      <Row
        label="Юрданные"
        value={
          [legal.entityType, legal.registrationData, legal.country].filter(Boolean).join(', ') ||
          '—'
        }
      />
      <Row label="Категории" value={application.categoryIds.join(', ') || '—'} />
      <Row label="Цены" value={priceRange} />
      <Row
        label="Производство"
        value={
          [
            production.where,
            production.kind,
            production.capacityPerMonth ? `${production.capacityPerMonth} в месяц` : null,
          ]
            .filter(Boolean)
            .join(' · ') || '—'
        }
        wide
      />
      <Row
        label="Логистика"
        value={
          [
            logistics.shipFromCity,
            (logistics.deliveryZones ?? []).join(', '),
            (logistics.carriers ?? []).join(', '),
          ]
            .filter(Boolean)
            .join(' · ') || '—'
        }
        wide
      />
      <Row
        label="Портфолио"
        value={
          works.length > 0
            ? works
                .map(
                  (work, index) =>
                    `${index + 1}. ${work.title ?? '—'} (${work.materials ?? '—'}, ${
                      work.technique ?? '—'
                    })`,
                )
                .join('\n')
            : '—'
        }
        wide
      />
      <Row label="Условия возврата" value={returnPolicy ?? '—'} wide />
    </dl>
  );
}

function Row({
  label,
  value,
  wide = false,
}: {
  readonly label: string;
  readonly value: string;
  readonly wide?: boolean;
}) {
  return (
    <div className={wide ? 'sm:col-span-2' : ''}>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="whitespace-pre-line">{value}</dd>
    </div>
  );
}
