import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import {
  createAddress,
  deleteAddress,
  listAddresses,
  updateAddress,
  type AddressInput,
} from '../../api/addresses';
import type { Address } from '../../api/types';
import { formatAddressLine } from '../../lib/address';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { useToast } from '../../ui/Toaster';

interface AddressValues {
  recipientName: string;
  phone: string;
  city: string;
  street: string;
  building: string;
  apartment: string;
  postalCode: string;
  comment: string;
}

type AddressField = keyof AddressValues;

/** Ограничения зеркалят `address.dto.ts` на API (этап 2 «Кабинеты v1»). */
const addressSchema = z.object({
  recipientName: z
    .string()
    .trim()
    .min(2, 'Имя получателя: от 2 символов')
    .max(100, 'Не длиннее 100 символов'),
  phone: z
    .string()
    .trim()
    .refine(
      (value) => /^\+?[0-9 ()-]{7,20}$/.test(value),
      'Телефон: цифры, пробел, скобки и дефис',
    ),
  city: z.string().trim().min(2, 'Город: от 2 символов').max(100, 'Не длиннее 100 символов'),
  street: z.string().trim().min(3, 'Улица: от 3 символов').max(200, 'Не длиннее 200 символов'),
  building: z.string().trim().max(30, 'Не длиннее 30 символов'),
  apartment: z.string().trim().max(20, 'Не длиннее 20 символов'),
  postalCode: z.string().trim().max(12, 'Не длиннее 12 символов'),
  comment: z.string().trim().max(200, 'Не длиннее 200 символов'),
});

const FIELD_ORDER: readonly AddressField[] = [
  'recipientName',
  'phone',
  'city',
  'street',
  'building',
  'apartment',
  'postalCode',
  'comment',
];

const EMPTY_VALUES: AddressValues = {
  recipientName: '',
  phone: '',
  city: '',
  street: '',
  building: '',
  apartment: '',
  postalCode: '',
  comment: '',
};

function toValues(address: Address | null): AddressValues {
  if (!address) {
    return EMPTY_VALUES;
  }
  return {
    recipientName: address.recipientName,
    phone: address.phone,
    city: address.city,
    street: address.street,
    building: address.building ?? '',
    apartment: address.apartment ?? '',
    postalCode: address.postalCode ?? '',
    comment: address.comment ?? '',
  };
}

/** Пустая строка в необязательных полях уходит на API как `null` («не заполнено»). */
function toInput(values: AddressValues): AddressInput {
  return {
    recipientName: values.recipientName,
    phone: values.phone,
    city: values.city,
    street: values.street,
    building: values.building.length > 0 ? values.building : null,
    apartment: values.apartment.length > 0 ? values.apartment : null,
    postalCode: values.postalCode.length > 0 ? values.postalCode : null,
    comment: values.comment.length > 0 ? values.comment : null,
  };
}

type FormMode = { readonly kind: 'create' } | { readonly kind: 'edit'; readonly address: Address };

/**
 * Адресная книга покупателя (этап 2 «Кабинеты v1»): список, создание, правка,
 * «Сделать основным» и удаление с подтверждением.
 */
export function AccountAddressesPage() {
  const client = useQueryClient();
  const toast = useToast();
  const query = useQuery({ queryKey: ['addresses'], queryFn: listAddresses });
  const [mode, setMode] = useState<FormMode | null>(null);
  const [formError, setFormError] = useState<unknown>(null);
  const [deleting, setDeleting] = useState<Address | null>(null);
  const [deleteError, setDeleteError] = useState<unknown>(null);

  const refresh = () => client.invalidateQueries({ queryKey: ['addresses'] });

  const save = useMutation({
    mutationFn: async (payload: { id: string | null; input: AddressInput }) =>
      payload.id ? updateAddress(payload.id, payload.input) : createAddress(payload.input),
    onSuccess: (_address, payload) => {
      toast.success(payload.id ? 'Адрес обновлён' : 'Адрес добавлен');
      setMode(null);
      setFormError(null);
      void refresh();
    },
  });

  const promote = useMutation({
    mutationFn: (id: string) => updateAddress(id, { isDefault: true }),
    onSuccess: () => {
      toast.success('Основной адрес изменён');
      void refresh();
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteAddress(id),
    onSuccess: () => {
      toast.success('Адрес удалён');
      setDeleting(null);
      setDeleteError(null);
      void refresh();
    },
    onError: (error) => setDeleteError(error),
  });

  if (query.isPending) {
    return <PageLoading />;
  }
  if (query.error) {
    return <ErrorBox error={query.error} />;
  }

  const addresses = query.data;
  const formTarget = mode?.kind === 'edit' ? mode.address : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="label-micro">Личный кабинет</p>
          <h1 className="mt-1 font-display text-3xl font-extrabold tracking-[-0.03em]">Адреса</h1>
          <p className="mt-1 text-sm text-muted">
            Адресная книга подставляется на checkout: получатель и адрес уходят бренду.
            Основной адрес подставляется в поле доставки автоматически.
          </p>
        </div>
        <Button
          size="sm"
          onClick={() => {
            setFormError(null);
            setMode({ kind: 'create' });
          }}
        >
          Добавить адрес
        </Button>
      </div>

      {mode ? (
        <section className="space-y-4 rounded-card border border-line bg-paper p-5">
          <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
            {mode.kind === 'create' ? 'Новый адрес' : 'Правка адреса'}
          </h2>
          <AddressForm
            key={formTarget?.id ?? 'new'}
            address={formTarget}
            pending={save.isPending}
            error={formError}
            onSubmit={(input) => {
              setFormError(null);
              save.mutate(
                { id: formTarget?.id ?? null, input },
                { onError: (error) => setFormError(error) },
              );
            }}
            onCancel={() => {
              setMode(null);
              setFormError(null);
            }}
          />
        </section>
      ) : null}

      <section className="space-y-3">
        {addresses.length === 0 ? (
          <EmptyState>
            Адресов пока нет. Добавьте первый — он станет основным и подставится на checkout.
          </EmptyState>
        ) : (
          addresses.map((address) => (
            <AddressCard
              key={address.id}
              address={address}
              promotePending={promote.isPending}
              onPromote={() => promote.mutate(address.id)}
              onEdit={() => {
                setFormError(null);
                setMode({ kind: 'edit', address });
              }}
              onDelete={() => {
                setDeleteError(null);
                setDeleting(address);
              }}
            />
          ))
        )}
      </section>

      {deleting ? (
        <ConfirmDialog
          title="Удалить адрес?"
          description={`${deleting.recipientName}, ${formatAddressLine(deleting)}. Если адрес основной, основным станет самый новый из оставшихся.`}
          confirmLabel="Удалить адрес"
          pending={remove.isPending}
          error={deleteError}
          onConfirm={() => remove.mutate(deleting.id)}
          onCancel={() => {
            setDeleting(null);
            setDeleteError(null);
          }}
        />
      ) : null}
    </div>
  );
}

interface AddressCardProps {
  readonly address: Address;
  readonly promotePending: boolean;
  readonly onPromote: () => void;
  readonly onEdit: () => void;
  readonly onDelete: () => void;
}

/** Карточка адреса: основной помечен и не предлагает «Сделать основным». */
function AddressCard({ address, promotePending, onPromote, onEdit, onDelete }: AddressCardProps) {
  return (
    <article className="rounded-card border border-line bg-paper p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{address.recipientName}</span>
            {address.isDefault ? (
              <span className="rounded-full border border-ink px-2.5 py-0.5 text-xs font-bold uppercase">
                Основной
              </span>
            ) : null}
          </div>
          <div className="text-muted">{address.phone}</div>
          <div>{formatAddressLine(address)}</div>
          {address.comment ? (
            <div className="text-muted">Комментарий: {address.comment}</div>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-2">
          {!address.isDefault ? (
            <Button size="sm" variant="outline" disabled={promotePending} onClick={onPromote}>
              Сделать основным
            </Button>
          ) : null}
          <Button size="sm" variant="outline" onClick={onEdit}>
            Изменить
          </Button>
          <Button size="sm" variant="outline" onClick={onDelete}>
            Удалить
          </Button>
        </div>
      </div>
    </article>
  );
}

interface AddressFormProps {
  readonly address: Address | null;
  readonly pending: boolean;
  readonly error: unknown;
  readonly onSubmit: (input: AddressInput) => void;
  readonly onCancel: () => void;
}

interface FieldDef {
  readonly name: Exclude<AddressField, 'comment'>;
  readonly label: string;
  readonly type?: 'text' | 'tel';
  readonly inputMode?: 'text' | 'tel' | 'numeric';
  readonly autoComplete?: string;
  readonly placeholder?: string;
}

const INPUT_FIELDS: readonly FieldDef[] = [
  {
    name: 'recipientName',
    label: 'Имя получателя',
    autoComplete: 'name',
    placeholder: 'Иван Петров',
  },
  {
    name: 'phone',
    label: 'Телефон',
    type: 'tel',
    inputMode: 'tel',
    autoComplete: 'tel',
    placeholder: '+7 900 000-00-00',
  },
  { name: 'city', label: 'Город', autoComplete: 'address-level2', placeholder: 'Москва' },
  { name: 'street', label: 'Улица', autoComplete: 'address-line1', placeholder: 'Тверская' },
  {
    name: 'building',
    label: 'Дом, корпус (необязательно)',
    autoComplete: 'address-line2',
    placeholder: '1, корп. 2',
  },
  { name: 'apartment', label: 'Квартира, офис (необязательно)', placeholder: '12' },
  {
    name: 'postalCode',
    label: 'Индекс (необязательно)',
    inputMode: 'numeric',
    autoComplete: 'postal-code',
    placeholder: '125009',
  },
];

/** Форма адреса: ограничения зеркалят DTO API, ошибки показываются у полей. */
function AddressForm({ address, pending, error, onSubmit, onCancel }: AddressFormProps) {
  const { register, handleSubmit, setFocus } = useForm<AddressValues>({
    defaultValues: toValues(address),
  });
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<AddressField, string>>>({});

  const submit = handleSubmit((values) => {
    const parsed = addressSchema.safeParse(values);
    if (!parsed.success) {
      const nextErrors: Partial<Record<AddressField, string>> = {};
      for (const field of FIELD_ORDER) {
        const issue = parsed.error.issues.find((item) => item.path[0] === field);
        if (issue) {
          nextErrors[field] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      const first = FIELD_ORDER.find((field) => nextErrors[field] !== undefined);
      if (first) {
        setFocus(first);
      }
      return;
    }

    setFieldErrors({});
    onSubmit(toInput(parsed.data));
  });

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="grid gap-3 sm:grid-cols-2">
        {INPUT_FIELDS.map((field) => (
          <label key={field.name} className="block text-sm" htmlFor={`address-${field.name}`}>
            {field.label}
            <input
              id={`address-${field.name}`}
              type={field.type ?? 'text'}
              inputMode={field.inputMode}
              autoComplete={field.autoComplete}
              aria-invalid={fieldErrors[field.name] ? true : undefined}
              aria-describedby={
                fieldErrors[field.name] ? `address-${field.name}-error` : undefined
              }
              className="mt-1 w-full rounded-card border border-line px-3 py-2"
              placeholder={field.placeholder}
              {...register(field.name)}
            />
            {fieldErrors[field.name] ? (
              <span
                id={`address-${field.name}-error`}
                className="mt-1 block text-xs font-medium text-signal-strong"
              >
                {fieldErrors[field.name]}
              </span>
            ) : null}
          </label>
        ))}

        <label className="block text-sm sm:col-span-2" htmlFor="address-comment">
          Комментарий курьеру (необязательно)
          <textarea
            id="address-comment"
            rows={2}
            aria-invalid={fieldErrors.comment ? true : undefined}
            aria-describedby={fieldErrors.comment ? 'address-comment-error' : undefined}
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            placeholder="Позвонить за час, код домофона"
            {...register('comment')}
          />
          {fieldErrors.comment ? (
            <span id="address-comment-error" className="mt-1 block text-xs font-medium text-signal-strong">
              {fieldErrors.comment}
            </span>
          ) : null}
        </label>
      </div>

      {error ? <ErrorBox error={error} /> : null}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? 'Сохраняем…' : address ? 'Сохранить адрес' : 'Добавить адрес'}
        </Button>
        <Button size="sm" variant="outline" disabled={pending} onClick={onCancel}>
          Отмена
        </Button>
      </div>
    </form>
  );
}


