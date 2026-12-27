import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { getAdminProduct, hideProduct, restoreProduct } from '../../api/admin';
import type {
  AdminProductShop,
  ProductModerationAction,
  ProductModerationEvent,
  SellerProduct,
} from '../../api/types';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { ErrorBox } from '../../ui/PageState';
import { PRODUCT_STATUS_LABEL } from '../seller/labels';

interface ProductModerationItemProps {
  readonly product: SellerProduct;
  /** На общей странице `/admin/products` показываем бренд; в карточке бренда он уже в заголовке. */
  readonly shop?: AdminProductShop;
}

/** Товар в админке: метки, сообщение модератора, форма «Скрыть»/«Вернуть» и история. */
export function ProductModerationItem({ product, shop }: ProductModerationItemProps) {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [internalReason, setInternalReason] = useState('');
  const [publicMessage, setPublicMessage] = useState('');
  const [error, setError] = useState<unknown>(null);

  const action: ProductModerationAction = product.moderationHiddenAt ? 'RESTORE' : 'HIDE';
  const mutation = useMutation({
    mutationFn: () => {
      const reason = internalReason.trim();
      const message = publicMessage.trim();
      return action === 'HIDE'
        ? hideProduct(product.id, {
            ...(reason ? { internalReason: reason } : {}),
            ...(message ? { publicMessage: message } : {}),
          })
        : restoreProduct(product.id, { ...(reason ? { internalReason: reason } : {}) });
    },
    onSuccess: async () => {
      setInternalReason('');
      setPublicMessage('');
      setOpen(false);
      await Promise.all([
        client.invalidateQueries({ queryKey: ['admin-products'] }),
        client.invalidateQueries({ queryKey: ['admin-brand-products'] }),
        client.invalidateQueries({ queryKey: ['admin-product-review'] }),
      ]);
    },
  });

  const history = useQuery({
    queryKey: ['admin-product-review', product.id],
    queryFn: () => getAdminProduct(product.id),
    enabled: historyOpen,
  });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    try {
      await mutation.mutateAsync();
    } catch (submitError) {
      setError(submitError);
    }
  }

  return (
    <li className="rounded-card border border-line bg-paper p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-medium">{product.title}</h3>
            <Badge tone={product.status === 'PUBLISHED' ? 'ink' : 'outline'}>
              {PRODUCT_STATUS_LABEL[product.status]}
            </Badge>
            {product.isHidden ? <Badge tone="outline">скрыт брендом</Badge> : null}
            {product.moderationHiddenAt ? <Badge tone="signal">скрыт модератором</Badge> : null}
          </div>
          <p className="text-sm text-muted">
            {shop ? (
              <>
                <Link to={`/admin/brands/${shop.id}`} className="underline underline-offset-4">
                  {shop.name}
                </Link>
                {' · '}
              </>
            ) : null}
            {product.slug}
          </p>
          {product.moderationNote ? (
            <p className="text-sm">Сообщение бренду: {product.moderationNote}</p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setOpen(!open)}>
            {action === 'HIDE' ? 'Скрыть' : 'Вернуть'}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setHistoryOpen(!historyOpen)}>
            {historyOpen ? 'Скрыть историю' : 'История'}
          </Button>
        </div>
      </div>

      {open ? (
        <form
          onSubmit={submit}
          className="mt-3 space-y-3 rounded-card border border-line bg-white/60 p-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              Внутренняя причина
              <input
                value={internalReason}
                onChange={(event) => setInternalReason(event.target.value)}
                className="mt-1 w-full rounded-card border border-line px-3 py-2"
                placeholder="Видна только команде; обязательна"
              />
            </label>
            {action === 'HIDE' ? (
              <label className="block text-sm">
                Сообщение бренду
                <input
                  value={publicMessage}
                  onChange={(event) => setPublicMessage(event.target.value)}
                  className="mt-1 w-full rounded-card border border-line px-3 py-2"
                  placeholder="Обязательно при скрытии; бренд увидит его в кабинете"
                />
              </label>
            ) : null}
          </div>
          {error ? <ErrorBox error={error} /> : null}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" size="sm" disabled={mutation.isPending}>
              {mutation.isPending
                ? 'Сохраняем…'
                : action === 'HIDE'
                  ? 'Скрыть товар'
                  : 'Вернуть товар'}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setOpen(false)}>
              Отмена
            </Button>
          </div>
        </form>
      ) : null}

      {historyOpen ? (
        <div className="mt-3 space-y-2 text-sm">
          {history.isPending ? (
            <p className="text-muted">Загружаем историю…</p>
          ) : history.error ? (
            <ErrorBox error={history.error} />
          ) : history.data.events.length === 0 ? (
            <p className="text-muted">Решений модератора по товару ещё не было.</p>
          ) : (
            <ul className="space-y-2">
              {history.data.events.map((event) => (
                <EventItem key={event.id} event={event} />
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </li>
  );
}

const ACTION_LABEL: Readonly<Record<ProductModerationAction, string>> = {
  HIDE: 'Скрыт модератором',
  RESTORE: 'Возвращён на витрину',
  TAKE: 'Взят в работу',
  APPROVE: 'Одобрен',
  REQUEST_CHANGES: 'Возвращён на исправление',
  ESCALATE: 'Эскалирован в T&S',
};

function EventItem({ event }: { readonly event: ProductModerationEvent }) {
  return (
    <li className="rounded-card border border-line bg-white/60 px-4 py-2">
      <p className="font-medium">
        {ACTION_LABEL[event.action]} ·{' '}
        {new Date(event.createdAt).toLocaleString('ru-RU')}
      </p>
      {event.internalReason ? <p>Причина: {event.internalReason}</p> : null}
      {event.publicMessage ? <p>Бренду: {event.publicMessage}</p> : null}
    </li>
  );
}
