import { useState } from 'react';
import { ALLOWED_IMAGE_TYPES, uploadImage } from '../../api/media';
import type {
  ApplicationPayload,
  LegalEntityType,
  PortfolioWork,
  ProductionKind,
} from '../../api/types';
import { Button } from '../../ui/Button';
import {
  isMissing,
  linesToList,
  MAX_PORTFOLIO_WORKS,
  MIN_PORTFOLIO_WORKS,
  minorToRubles,
  rublesToMinor,
} from './applicationPayload';

export interface StepProps {
  readonly payload: ApplicationPayload;
  readonly update: <K extends keyof ApplicationPayload>(
    key: K,
    value: ApplicationPayload[K],
  ) => void;
  readonly missing: readonly string[];
  readonly thumbs: Readonly<Record<string, string>>;
  readonly onThumb: (mediaId: string, url: string) => void;
}

const INPUT_CLASS = 'mt-1 w-full rounded-card border border-line px-3 py-2';

function FieldError({ id, show }: { readonly id: string; readonly show: boolean }) {
  if (!show) {
    return null;
  }
  return (
    <span id={`${id}-error`} className="mt-1 block text-xs font-medium text-signal-strong">
      Заполните поле
    </span>
  );
}

function TextField({
  id,
  label,
  value,
  onChange,
  missing,
  path,
  placeholder,
  type = 'text',
  wide = false,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly missing: readonly string[];
  readonly path: string;
  readonly placeholder?: string;
  readonly type?: 'text' | 'email' | 'url' | 'number';
  readonly wide?: boolean;
}) {
  const invalid = isMissing(missing, path);
  return (
    <div className={`text-sm ${wide ? 'sm:col-span-2' : ''}`}>
      <label className="block" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        type={type}
        value={value}
        placeholder={placeholder}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={invalid ? `${id}-error` : undefined}
        className={INPUT_CLASS}
        onChange={(event) => onChange(event.target.value)}
      />
      <FieldError id={id} show={invalid} />
    </div>
  );
}

function TextArea({
  id,
  label,
  value,
  onChange,
  missing,
  path,
  placeholder,
  rows = 3,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly missing: readonly string[];
  readonly path: string;
  readonly placeholder?: string;
  readonly rows?: number;
}) {
  const invalid = isMissing(missing, path);
  return (
    <div className="text-sm sm:col-span-2">
      <label className="block" htmlFor={id}>
        {label}
      </label>
      <textarea
        id={id}
        rows={rows}
        value={value}
        placeholder={placeholder}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={invalid ? `${id}-error` : undefined}
        className={INPUT_CLASS}
        onChange={(event) => onChange(event.target.value)}
      />
      <FieldError id={id} show={invalid} />
    </div>
  );
}

function CheckBox({
  id,
  label,
  checked,
  onChange,
  missing,
  path,
}: {
  readonly id: string;
  readonly label: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly missing: readonly string[];
  readonly path: string;
}) {
  const invalid = isMissing(missing, path);
  return (
    <div className="text-sm sm:col-span-2">
      <label className="flex items-start gap-2" htmlFor={id}>
        <input
          id={id}
          type="checkbox"
          checked={checked}
          aria-invalid={invalid ? true : undefined}
          aria-describedby={invalid ? `${id}-error` : undefined}
          className="mt-1"
          onChange={(event) => onChange(event.target.checked)}
        />
        <span>{label}</span>
      </label>
      <FieldError id={id} show={invalid} />
    </div>
  );
}

function numberOrUndefined(value: string): number | undefined {
  if (value.trim().length === 0) {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function ContactStep({ payload, update, missing }: StepProps) {
  const contact = payload.contact ?? {};
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <TextField
        id="application-contact-name"
        label="Имя и фамилия"
        value={contact.name ?? ''}
        missing={missing}
        path="contact.name"
        onChange={(value) => update('contact', { ...contact, name: value })}
      />
      <TextField
        id="application-contact-role"
        label="Роль в бренде"
        value={contact.role ?? ''}
        missing={missing}
        path="contact.role"
        placeholder="Основатель, дизайнер, менеджер"
        onChange={(value) => update('contact', { ...contact, role: value })}
      />
      <TextField
        id="application-contact-email"
        label="Email для связи"
        type="email"
        value={contact.email ?? ''}
        missing={missing}
        path="contact.email"
        onChange={(value) => update('contact', { ...contact, email: value })}
      />
      <TextField
        id="application-contact-phone"
        label="Телефон"
        value={contact.phone ?? ''}
        missing={missing}
        path="contact.phone"
        placeholder="+7 900 000-00-00"
        onChange={(value) => update('contact', { ...contact, phone: value })}
      />
    </div>
  );
}

export function BrandStep({ payload, update, missing }: StepProps) {
  const brand = payload.brand ?? {};
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <TextField
        id="application-brand-name"
        label="Название бренда"
        value={brand.name ?? ''}
        missing={missing}
        path="brand.name"
        onChange={(value) => update('brand', { ...brand, name: value })}
      />
      <TextField
        id="application-brand-year"
        label="Год основания"
        type="number"
        value={brand.year === undefined ? '' : String(brand.year)}
        missing={missing}
        path="brand.year"
        onChange={(value) => update('brand', { ...brand, year: numberOrUndefined(value) })}
      />
      <TextField
        id="application-brand-country"
        label="Страна"
        value={brand.country ?? ''}
        missing={missing}
        path="brand.country"
        onChange={(value) => update('brand', { ...brand, country: value })}
      />
      <TextField
        id="application-brand-website"
        label="Сайт"
        type="url"
        value={brand.websiteUrl ?? ''}
        missing={missing}
        path="brand.websiteUrl"
        placeholder="https://"
        onChange={(value) => update('brand', { ...brand, websiteUrl: value })}
      />
      <TextArea
        id="application-brand-social"
        label="Соцсети: по одной ссылке на строку"
        value={(brand.socialLinks ?? []).join('\n')}
        missing={missing}
        path="brand.socialLinks"
        onChange={(value) => update('brand', { ...brand, socialLinks: linesToList(value) })}
      />
      <TextArea
        id="application-brand-description"
        label="Описание бренда (до 1000 знаков)"
        value={brand.description ?? ''}
        missing={missing}
        path="brand.description"
        onChange={(value) => update('brand', { ...brand, description: value })}
      />
      <TextArea
        id="application-brand-aesthetics"
        label="Эстетика и позиционирование"
        value={brand.aesthetics ?? ''}
        missing={missing}
        path="brand.aesthetics"
        onChange={(value) => update('brand', { ...brand, aesthetics: value })}
      />
    </div>
  );
}

const ENTITY_TYPES: readonly { readonly value: LegalEntityType; readonly label: string }[] = [
  { value: 'SELF_EMPLOYED', label: 'Самозанятый' },
  { value: 'IP', label: 'ИП' },
  { value: 'LLC', label: 'ООО' },
  { value: 'OTHER', label: 'Другое' },
];

export function LegalStep({ payload, update, missing }: StepProps) {
  const legal = payload.legal ?? {};
  const invalid = isMissing(missing, 'legal.entityType');
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="block text-sm" htmlFor="application-legal-entity">
        Тип лица
        <select
          id="application-legal-entity"
          value={legal.entityType ?? ''}
          aria-invalid={invalid ? true : undefined}
          className={INPUT_CLASS}
          onChange={(event) =>
            update('legal', { ...legal, entityType: event.target.value as LegalEntityType })
          }
        >
          <option value="">Выберите тип</option>
          {ENTITY_TYPES.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
        <FieldError id="application-legal-entity" show={invalid} />
      </label>
      <TextField
        id="application-legal-registration"
        label="Регистрационные данные (ИНН/ОГРН)"
        value={legal.registrationData ?? ''}
        missing={missing}
        path="legal.registrationData"
        onChange={(value) => update('legal', { ...legal, registrationData: value })}
      />
      <TextField
        id="application-legal-country"
        label="Страна регистрации"
        value={legal.country ?? ''}
        missing={missing}
        path="legal.country"
        onChange={(value) => update('legal', { ...legal, country: value })}
      />
    </div>
  );
}

export function CategoriesStep({ payload, update, missing }: StepProps) {
  const categories = payload.categories ?? {};
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <TextArea
        id="application-categories-primary"
        label="Основные категории: по одному id на строку (до 3)"
        value={(categories.primary ?? []).join('\n')}
        missing={missing}
        path="categories.primary"
        onChange={(value) => update('categories', { ...categories, primary: linesToList(value) })}
      />
      <TextArea
        id="application-categories-additional"
        label="Дополнительные категории: по одному id на строку (до 6)"
        value={(categories.additional ?? []).join('\n')}
        missing={missing}
        path="categories.additional"
        onChange={(value) =>
          update('categories', { ...categories, additional: linesToList(value) })
        }
      />
      <TextField
        id="application-categories-price-from"
        label="Цена от, ₽"
        type="number"
        value={minorToRubles(categories.priceFromMinor)}
        missing={missing}
        path="categories.priceFromMinor"
        onChange={(value) =>
          update('categories', { ...categories, priceFromMinor: rublesToMinor(value) })
        }
      />
      <TextField
        id="application-categories-price-to"
        label="Цена до, ₽"
        type="number"
        value={minorToRubles(categories.priceToMinor)}
        missing={missing}
        path="categories.priceToMinor"
        onChange={(value) =>
          update('categories', { ...categories, priceToMinor: rublesToMinor(value) })
        }
      />
    </div>
  );
}

export function PortfolioStep({ payload, update, missing, thumbs, onThumb }: StepProps) {
  const works = payload.portfolio?.works ?? [];
  const [uploading, setUploading] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const invalid = isMissing(missing, 'portfolio.works');

  const setWorks = (next: readonly PortfolioWork[]) => update('portfolio', { works: next });

  const patchWork = (index: number, patch: Partial<PortfolioWork>) => {
    setWorks(works.map((work, position) => (position === index ? { ...work, ...patch } : work)));
  };

  const uploadFiles = async (index: number, files: FileList | null) => {
    if (!files || files.length === 0) {
      return;
    }
    setUploadError(null);
    setUploading(index);
    try {
      const current = works[index]?.mediaIds ?? [];
      const selected = [...files].slice(0, Math.max(0, 5 - current.length));
      const uploaded: string[] = [];
      for (const file of selected) {
        const image = await uploadImage(file);
        uploaded.push(image.mediaId);
        onThumb(image.mediaId, image.thumbUrl);
      }
      patchWork(index, { mediaIds: [...current, ...uploaded] });
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : 'Не удалось загрузить фото');
    } finally {
      setUploading(null);
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        От {MIN_PORTFOLIO_WORKS} до {MAX_PORTFOLIO_WORKS} работ. У каждой — минимум одно фото,
        материалы, техника и кто изготавливает.
      </p>
      {invalid ? (
        <p className="text-sm font-medium text-signal-strong">
          Нужно от {MIN_PORTFOLIO_WORKS} до {MAX_PORTFOLIO_WORKS} работ портфолио
        </p>
      ) : null}

      {works.map((work, index) => (
        <fieldset key={index} className="space-y-3 rounded-card border border-line p-4">
          <legend className="px-1 text-sm font-medium">Работа {index + 1}</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              id={`application-work-title-${index}`}
              label="Название"
              value={work.title ?? ''}
              missing={missing}
              path={`portfolio.works.${index}.title`}
              onChange={(value) => patchWork(index, { title: value })}
            />
            <TextField
              id={`application-work-materials-${index}`}
              label="Материалы"
              value={work.materials ?? ''}
              missing={missing}
              path={`portfolio.works.${index}.materials`}
              onChange={(value) => patchWork(index, { materials: value })}
            />
            <TextField
              id={`application-work-technique-${index}`}
              label="Техника"
              value={work.technique ?? ''}
              missing={missing}
              path={`portfolio.works.${index}.technique`}
              onChange={(value) => patchWork(index, { technique: value })}
            />
            <TextField
              id={`application-work-maker-${index}`}
              label="Кто изготавливает"
              value={work.maker ?? ''}
              missing={missing}
              path={`portfolio.works.${index}.maker`}
              onChange={(value) => patchWork(index, { maker: value })}
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm" htmlFor={`application-work-media-${index}`}>
              Фото работы (до 5)
            </label>
            <input
              id={`application-work-media-${index}`}
              type="file"
              multiple
              accept={ALLOWED_IMAGE_TYPES.join(',')}
              onChange={(event) => void uploadFiles(index, event.currentTarget.files)}
            />
            <div className="flex flex-wrap gap-2">
              {(work.mediaIds ?? []).map((mediaId) => (
                <span
                  key={mediaId}
                  className="flex items-center gap-2 rounded border border-line px-2 py-1 text-xs"
                >
                  {thumbs[mediaId] ? (
                    <img
                      src={thumbs[mediaId]}
                      alt=""
                      width={40}
                      height={40}
                      className="h-10 w-10 object-cover"
                    />
                  ) : null}
                  {mediaId.slice(0, 8)}…
                  <button
                    type="button"
                    aria-label="Убрать фото"
                    onClick={() =>
                      patchWork(index, {
                        mediaIds: (work.mediaIds ?? []).filter((id) => id !== mediaId),
                      })
                    }
                  >
                    ✕
                  </button>
                </span>
              ))}
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setWorks(works.filter((_, position) => position !== index))}
          >
            Удалить работу
          </Button>
        </fieldset>
      ))}

      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={works.length >= MAX_PORTFOLIO_WORKS}
        onClick={() =>
          setWorks([...works, { title: '', materials: '', technique: '', maker: '', mediaIds: [] }])
        }
      >
        + Добавить работу
      </Button>

      {uploading !== null ? (
        <p role="status" className="text-xs text-muted">
          Загружаем фото…
        </p>
      ) : null}
      {uploadError ? (
        <p role="alert" className="text-sm font-medium text-signal-strong">
          {uploadError}
        </p>
      ) : null}
    </div>
  );
}

export function AuthorshipStep({ payload, update, missing }: StepProps) {
  const authorship = payload.authorship ?? {};
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <TextArea
        id="application-authorship-statement"
        label="Заявление об авторстве"
        value={authorship.statement ?? ''}
        missing={missing}
        path="authorship.statement"
        placeholder="Кто придумывает и делает работы, есть ли соавторы"
        onChange={(value) => update('authorship', { ...authorship, statement: value })}
      />
      <CheckBox
        id="application-authorship-rights"
        label="Подтверждаю права на изображения работ"
        checked={authorship.imageRightsConfirmed === true}
        missing={missing}
        path="authorship.imageRightsConfirmed"
        onChange={(checked) =>
          update('authorship', { ...authorship, imageRightsConfirmed: checked })
        }
      />
      <TextField
        id="application-authorship-trademark"
        label="Торговая марка (если есть)"
        value={authorship.trademark ?? ''}
        missing={missing}
        path="authorship.trademark"
        onChange={(value) => update('authorship', { ...authorship, trademark: value })}
      />
      <TextField
        id="application-authorship-collaborations"
        label="Коллаборации (если были)"
        value={authorship.collaborations ?? ''}
        missing={missing}
        path="authorship.collaborations"
        onChange={(value) => update('authorship', { ...authorship, collaborations: value })}
      />
    </div>
  );
}

const PRODUCTION_KINDS: readonly { readonly value: ProductionKind; readonly label: string }[] = [
  { value: 'OWN', label: 'Своё производство' },
  { value: 'PARTNER', label: 'Партнёрское производство' },
  { value: 'HANDMADE', label: 'Ручная работа' },
  { value: 'SMALL_BATCH', label: 'Мелкосерийное' },
  { value: 'INDUSTRIAL_AUTHOR', label: 'Промышленное авторское' },
];

export function ProductionStep({ payload, update, missing }: StepProps) {
  const production = payload.production ?? {};
  const invalid = isMissing(missing, 'production.kind');
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <TextArea
        id="application-production-where"
        label="Где и как производится"
        value={production.where ?? ''}
        missing={missing}
        path="production.where"
        onChange={(value) => update('production', { ...production, where: value })}
      />
      <label className="block text-sm" htmlFor="application-production-kind">
        Тип производства
        <select
          id="application-production-kind"
          value={production.kind ?? ''}
          aria-invalid={invalid ? true : undefined}
          className={INPUT_CLASS}
          onChange={(event) =>
            update('production', { ...production, kind: event.target.value as ProductionKind })
          }
        >
          <option value="">Выберите тип</option>
          {PRODUCTION_KINDS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
        <FieldError id="application-production-kind" show={invalid} />
      </label>
      <TextField
        id="application-production-capacity"
        label="Ёмкость в месяц, заказов"
        type="number"
        value={
          production.capacityPerMonth === undefined ? '' : String(production.capacityPerMonth)
        }
        missing={missing}
        path="production.capacityPerMonth"
        onChange={(value) =>
          update('production', { ...production, capacityPerMonth: numberOrUndefined(value) })
        }
      />
    </div>
  );
}

export function LogisticsStep({ payload, update, missing }: StepProps) {
  const logistics = payload.logistics ?? {};
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <TextField
        id="application-logistics-city"
        label="Город отправки"
        value={logistics.shipFromCity ?? ''}
        missing={missing}
        path="logistics.shipFromCity"
        onChange={(value) => update('logistics', { ...logistics, shipFromCity: value })}
      />
      <TextField
        id="application-logistics-handling"
        label="Время обработки, дней"
        type="number"
        value={logistics.handlingDays === undefined ? '' : String(logistics.handlingDays)}
        missing={missing}
        path="logistics.handlingDays"
        onChange={(value) =>
          update('logistics', { ...logistics, handlingDays: numberOrUndefined(value) })
        }
      />
      <TextArea
        id="application-logistics-zones"
        label="Зоны доставки: по одной на строку"
        value={(logistics.deliveryZones ?? []).join('\n')}
        missing={missing}
        path="logistics.deliveryZones"
        onChange={(value) => update('logistics', { ...logistics, deliveryZones: linesToList(value) })}
      />
      <TextArea
        id="application-logistics-carriers"
        label="Перевозчики: по одному на строку"
        value={(logistics.carriers ?? []).join('\n')}
        missing={missing}
        path="logistics.carriers"
        onChange={(value) => update('logistics', { ...logistics, carriers: linesToList(value) })}
      />
    </div>
  );
}

export function PoliciesStep({ payload, update, missing }: StepProps) {
  const policies = payload.policies ?? {};
  const consents = payload.consents ?? {};
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <CheckBox
        id="application-policies-returns"
        label="Готов(а) работать по стандарту возвратов ARTIMA"
        checked={policies.returnsStandard === true}
        missing={missing}
        path="policies.returnsStandard"
        onChange={(checked) => update('policies', { ...policies, returnsStandard: checked })}
      />
      <CheckBox
        id="application-policies-sla"
        label="Готов(а) соблюдать SLA обработки и отправки заказов"
        checked={policies.sla === true}
        missing={missing}
        path="policies.sla"
        onChange={(checked) => update('policies', { ...policies, sla: checked })}
      />
      <CheckBox
        id="application-consents-rules"
        label="Принимаю правила маркетплейса ARTIMA"
        checked={consents.marketplaceRules === true}
        missing={missing}
        path="consents.marketplaceRules"
        onChange={(checked) => update('consents', { ...consents, marketplaceRules: checked })}
      />
      <CheckBox
        id="application-consents-data"
        label="Согласен(на) на обработку персональных данных"
        checked={consents.personalData === true}
        missing={missing}
        path="consents.personalData"
        onChange={(checked) => update('consents', { ...consents, personalData: checked })}
      />
    </div>
  );
}

export function ExtraStep({ payload, update }: StepProps) {
  const extra = payload.extra ?? {};
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <p className="text-sm text-muted sm:col-span-2">
        Необязательный блок: пресса, выставки и рекомендации помогают куратору быстрее принять
        решение.
      </p>
      <TextArea
        id="application-extra-press"
        label="Пресса и публикации"
        value={extra.press ?? ''}
        missing={[]}
        path="extra.press"
        onChange={(value) => update('extra', { ...extra, press: value })}
      />
      <TextArea
        id="application-extra-exhibitions"
        label="Выставки и ярмарки"
        value={extra.exhibitions ?? ''}
        missing={[]}
        path="extra.exhibitions"
        onChange={(value) => update('extra', { ...extra, exhibitions: value })}
      />
      <TextArea
        id="application-extra-recommendations"
        label="Рекомендации других брендов ARTIMA"
        value={extra.recommendations ?? ''}
        missing={[]}
        path="extra.recommendations"
        onChange={(value) => update('extra', { ...extra, recommendations: value })}
      />
    </div>
  );
}





