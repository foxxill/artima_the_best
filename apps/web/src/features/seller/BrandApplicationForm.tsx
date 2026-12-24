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
  const { register, handleSubmit } = useForm<BrandFormValues>({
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

    const parsed = schema.safeParse(values);
    if (!parsed.success) {
      setError(new Error(parsed.error.issues[0]?.message ?? 'Проверьте поля заявки'));
      return;
    }
    if (!values.rightsConfirmed) {
      setError(new Error('Подтвердите права на работы и продукцию'));
      return;
    }

    const lines = values.portfolioUrls
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    const urls = portfolioSchema.safeParse(lines);
    if (!urls.success) {
      setError(new Error('Портфолио: до 10 ссылок вида https://…'));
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
    <form onSubmit={onSubmit} className="space-y-4 rounded-card border border-line bg-paper p-6">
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
        <label className="block text-sm">
          Юридическое название
          <input
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            placeholder="ООО «Керамика у моря» или ИП Иванова"
            {...register('legalName')}
          />
        </label>
        <label className="block text-sm">
          ИНН
          <input
            inputMode="numeric"
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            placeholder="10 или 12 цифр"
            {...register('inn')}
          />
        </label>
        <label className="block text-sm">
          Контактное лицо
          <input
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('contactPerson')}
          />
        </label>
        <label className="block text-sm">
          Email для связи
          <input
            type="email"
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('contactEmail')}
          />
        </label>
        <label className="block text-sm sm:col-span-2">
          Портфолио или соцсети
          <textarea
            rows={3}
            placeholder="По одной ссылке на строку, до 10 ссылок"
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('portfolioUrls')}
          />
        </label>
        <label className="block text-sm sm:col-span-2">
          Производство и продукция
          <textarea
            rows={4}
            placeholder="Что и как вы делаете, из каких материалов"
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('productionDescription')}
          />
        </label>
        <label className="block text-sm sm:col-span-2">
          Условия возврата
          <textarea
            rows={3}
            placeholder="Сроки и условия возврата; показываются на витрине бренда"
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('returnPolicy')}
          />
        </label>
      </div>

      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" {...register('rightsConfirmed')} />
        <span>
          Подтверждаю, что у меня есть права на работы и продукцию, которые будут размещены
          на ARTIMA.
        </span>
      </label>

      {error ? <ErrorBox error={error} /> : null}

      <Button type="submit" disabled={submit.isPending}>
        {submit.isPending ? 'Отправляем…' : 'Отправить заявку'}
      </Button>
    </form>
  );
}
