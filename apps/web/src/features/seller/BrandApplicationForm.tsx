import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import type { BrandApplication } from '../../api/types';
import { Button } from '../../ui/Button';
import { ErrorBox } from '../../ui/PageState';
import { useSubmitBrandApplication } from './queries';

interface BrandFormValues {
  readonly legalName: string;
  readonly inn: string;
  readonly contactPerson: string;
  readonly contactEmail: string;
  readonly portfolioUrls: string;
  readonly productionDescription: string;
  readonly returnPolicy: string;
  readonly rightsConfirmed: boolean;
}

const emailSchema = z.email();

/** Ограничения зеркалят `brand-application.dto.ts` на API. */
const schema = z.object({
  legalName: z.string().trim().min(2, 'Название юрлица от 2 символов').max(200),
  inn: z.string().trim().regex(/^\d{10}$|^\d{12}$/, 'ИНН: 10 или 12 цифр'),
  contactPerson: z.string().trim().min(2, 'Контактное лицо от 2 символов').max(100),
  contactEmail: z
    .string()
    .trim()
    .toLowerCase()
    .refine((value) => emailSchema.safeParse(value).success, 'Некорректный email'),
  productionDescription: z
    .string()
    .trim()
    .min(20, 'Описание производства от 20 символов')
    .max(2000),
  returnPolicy: z.string().trim().min(20, 'Условия возврата от 20 символов').max(2000),
});

const portfolioSchema = z.array(z.httpUrl().max(500)).max(10);

type BrandField = keyof BrandFormValues;

const BRAND_FIELD_ORDER: readonly BrandField[] = [
  'legalName',
  'inn',
  'contactPerson',
  'contactEmail',
  'portfolioUrls',
  'productionDescription',
  'returnPolicy',
  'rightsConfirmed',
];

const BRAND_IDS: Record<BrandField, string> = {
  legalName: 'brand-legal-name',
  inn: 'brand-inn',
  contactPerson: 'brand-contact-person',
  contactEmail: 'brand-contact-email',
  portfolioUrls: 'brand-portfolio',
  productionDescription: 'brand-production',
  returnPolicy: 'brand-return-policy',
  rightsConfirmed: 'brand-rights',
};

/**
 * Заявка бренда на допуск: данные юрлица, портфолио, описание производства
 * и условия возврата. При повторной подаче поля заполняются прошлой заявкой.
 */
export function BrandApplicationForm({
  application,
  returnPolicy,
}: {
  readonly application: BrandApplication | null;
  readonly returnPolicy: string | null;
}) {
  const submit = useSubmitBrandApplication();
  const [error, setError] = useState<unknown>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<BrandField, string>>>({});
  const { register, handleSubmit, setFocus } = useForm<BrandFormValues>({
    defaultValues: {
      legalName: application?.legalName ?? '',
      inn: application?.inn ?? '',
      contactPerson: application?.contactPerson ?? '',
      contactEmail: application?.contactEmail ?? '',
      portfolioUrls: (application?.portfolioUrls ?? []).join('\n'),
      productionDescription: application?.productionDescription ?? '',
      returnPolicy: returnPolicy ?? '',
      rightsConfirmed: false,
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    setFieldErrors({});

    const fail = (errors: Partial<Record<BrandField, string>>) => {
      setFieldErrors(errors);
      const first = BRAND_FIELD_ORDER.find((field) => errors[field] !== undefined);
      if (first) {
        setFocus(first);
      }
    };

    const parsed = schema.safeParse(values);
    if (!parsed.success) {
      const nextErrors: Partial<Record<BrandField, string>> = {};
      for (const field of BRAND_FIELD_ORDER) {
        const issue = parsed.error.issues.find((item) => item.path[0] === field);
        if (issue) {
          nextErrors[field] = issue.message;
        }
      }
      fail(nextErrors);
      return;
    }
    if (!values.rightsConfirmed) {
      fail({ rightsConfirmed: 'Подтвердите права на работы и продукцию' });
      return;
    }

    const lines = values.portfolioUrls
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    const urls = portfolioSchema.safeParse(lines);
    if (!urls.success) {
      fail({ portfolioUrls: 'Портфолио: до 10 ссылок вида https://…' });
      return;
    }

    try {
      await submit.mutateAsync({
        legalName: parsed.data.legalName,
        inn: parsed.data.inn,
        contactPerson: parsed.data.contactPerson,
        contactEmail: parsed.data.contactEmail,
        portfolioUrls: urls.data,
        productionDescription: parsed.data.productionDescription,
        returnPolicy: parsed.data.returnPolicy,
        rightsConfirmed: true,
      });
    } catch (submitError) {
      setError(submitError);
    }
  });

  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-card border border-line bg-paper p-6" noValidate>
      <div>
        <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
          Заявка бренда
        </h2>
        <p className="mt-1 text-sm text-muted">
          Модератор проверит данные и откроет витрину. До одобрения товары можно готовить,
          но не публиковать.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm" htmlFor={BRAND_IDS.legalName}>
          Юридическое название
          <input
            id={BRAND_IDS.legalName}
            autoComplete="organization"
            aria-invalid={fieldErrors.legalName ? true : undefined}
            aria-describedby={fieldErrors.legalName ? `${BRAND_IDS.legalName}-error` : undefined}
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            placeholder="ООО «Керамика у моря» или ИП Иванова"
            {...register('legalName')}
          />
          <FieldError id={BRAND_IDS.legalName} message={fieldErrors.legalName} />
        </label>
        <label className="block text-sm" htmlFor={BRAND_IDS.inn}>
          ИНН
          <input
            id={BRAND_IDS.inn}
            inputMode="numeric"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={fieldErrors.inn ? true : undefined}
            aria-describedby={fieldErrors.inn ? `${BRAND_IDS.inn}-error` : undefined}
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            placeholder="10 или 12 цифр"
            {...register('inn')}
          />
          <FieldError id={BRAND_IDS.inn} message={fieldErrors.inn} />
        </label>
        <label className="block text-sm" htmlFor={BRAND_IDS.contactPerson}>
          Контактное лицо
          <input
            id={BRAND_IDS.contactPerson}
            autoComplete="name"
            aria-invalid={fieldErrors.contactPerson ? true : undefined}
            aria-describedby={
              fieldErrors.contactPerson ? `${BRAND_IDS.contactPerson}-error` : undefined
            }
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('contactPerson')}
          />
          <FieldError id={BRAND_IDS.contactPerson} message={fieldErrors.contactPerson} />
        </label>
        <label className="block text-sm" htmlFor={BRAND_IDS.contactEmail}>
          Email для связи
          <input
            id={BRAND_IDS.contactEmail}
            type="email"
            autoComplete="email"
            spellCheck={false}
            aria-invalid={fieldErrors.contactEmail ? true : undefined}
            aria-describedby={
              fieldErrors.contactEmail ? `${BRAND_IDS.contactEmail}-error` : undefined
            }
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('contactEmail')}
          />
          <FieldError id={BRAND_IDS.contactEmail} message={fieldErrors.contactEmail} />
        </label>
        <label className="block text-sm sm:col-span-2" htmlFor={BRAND_IDS.portfolioUrls}>
          Портфолио или соцсети
          <textarea
            id={BRAND_IDS.portfolioUrls}
            rows={3}
            autoComplete="off"
            aria-invalid={fieldErrors.portfolioUrls ? true : undefined}
            aria-describedby={
              fieldErrors.portfolioUrls ? `${BRAND_IDS.portfolioUrls}-error` : undefined
            }
            placeholder="По одной ссылке на строку, до 10 ссылок"
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('portfolioUrls')}
          />
          <FieldError id={BRAND_IDS.portfolioUrls} message={fieldErrors.portfolioUrls} />
        </label>
        <label className="block text-sm sm:col-span-2" htmlFor={BRAND_IDS.productionDescription}>
          Производство и продукция
          <textarea
            id={BRAND_IDS.productionDescription}
            rows={4}
            autoComplete="off"
            aria-invalid={fieldErrors.productionDescription ? true : undefined}
            aria-describedby={
              fieldErrors.productionDescription
                ? `${BRAND_IDS.productionDescription}-error`
                : undefined
            }
            placeholder="Что и как вы делаете, из каких материалов"
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('productionDescription')}
          />
          <FieldError
            id={BRAND_IDS.productionDescription}
            message={fieldErrors.productionDescription}
          />
        </label>
        <label className="block text-sm sm:col-span-2" htmlFor={BRAND_IDS.returnPolicy}>
          Условия возврата
          <textarea
            id={BRAND_IDS.returnPolicy}
            rows={3}
            autoComplete="off"
            aria-invalid={fieldErrors.returnPolicy ? true : undefined}
            aria-describedby={
              fieldErrors.returnPolicy ? `${BRAND_IDS.returnPolicy}-error` : undefined
            }
            placeholder="Сроки и условия возврата; показываются на витрине бренда"
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('returnPolicy')}
          />
          <FieldError id={BRAND_IDS.returnPolicy} message={fieldErrors.returnPolicy} />
        </label>
      </div>

      <label className="flex items-start gap-2 text-sm" htmlFor={BRAND_IDS.rightsConfirmed}>
        <input
          id={BRAND_IDS.rightsConfirmed}
          type="checkbox"
          aria-invalid={fieldErrors.rightsConfirmed ? true : undefined}
          aria-describedby={
            fieldErrors.rightsConfirmed ? `${BRAND_IDS.rightsConfirmed}-error` : undefined
          }
          className="mt-1"
          {...register('rightsConfirmed')}
        />
        <span>
          Подтверждаю, что у меня есть права на работы и продукцию, которые будут размещены
          на ARTIMA.
          <FieldError id={BRAND_IDS.rightsConfirmed} message={fieldErrors.rightsConfirmed} />
        </span>
      </label>

      {error ? <ErrorBox error={error} /> : null}

      <Button type="submit" disabled={submit.isPending}>
        {submit.isPending ? 'Отправляем…' : 'Отправить заявку'}
      </Button>
    </form>
  );
}

function FieldError({ id, message }: { readonly id: string; readonly message?: string }) {
  if (!message) {
    return null;
  }
  return (
    <span id={`${id}-error`} className="mt-1 block text-xs font-medium text-signal">
      {message}
    </span>
  );
}
