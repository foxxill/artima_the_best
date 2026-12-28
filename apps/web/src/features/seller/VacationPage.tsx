import { useState } from 'react';
import { Link } from 'react-router';
import type { Shop, VacationMode } from '../../api/types';
import { Button } from '../../ui/Button';
import { ErrorBox, PageLoading, SectionTitle } from '../../ui/PageState';
import { SellerNav } from './SellerNav';
import {
  useCancelVacation,
  useMyShop,
  useRequestShopClose,
  useSetVacation,
  useShopAccess,
} from './queries';

/** Отпуск бренда: `null` — окна нет или оно уже закончилось. */
interface VacationState {
  readonly state: 'SCHEDULED' | 'ACTIVE';
  readonly from: string;
  readonly to: string;
  readonly mode: VacationMode;
  readonly message: string | null;
}

function describeVacation(shop: Shop, now: Date = new Date()): VacationState | null {
  const { vacationFrom, vacationTo, vacationMode, vacationMessage } = shop;
  if (!vacationFrom || !vacationTo || !vacationMode) {
    return null;
  }
  const current = now.getTime();
  const from = Date.parse(vacationFrom);
  const to = Date.parse(vacationTo);
  if (Number.isNaN(from) || Number.isNaN(to) || current >= to) {
    return null;
  }
  return {
    state: current < from ? 'SCHEDULED' : 'ACTIVE',
    from: vacationFrom,
    to: vacationTo,
    mode: vacationMode,
    message: vacationMessage,
  };
}

/** Дата из `<input type="date">`: `YYYY-MM-DD` → ISO; `end` — начало следующего дня. */
function toIsoDate(value: string, end = false): string | null {
  if (!value) {
    return null;
  }
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  if (end) {
    date.setDate(date.getDate() + 1);
  }
  return date.toISOString();
}

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString('ru-RU');
}

/** Подпись режима отпуска (`STF-59`). */
const MODE_LABEL: Readonly<Record<VacationMode, string>> = {
  HIDE_BUY: 'скрыть кнопку покупки',
  EXTEND_LEAD_TIME: 'принимать заказы с увеличенным сроком',
};

/**
 * Доступность и отпуск (этап 3.6, `STU-21`, `STF-59`): даты, режим и сообщение
 * покупателям. В отпуске `HIDE_BUY` покупка скрыта (`409 SHOP_ON_VACATION`),
 * `EXTEND_LEAD_TIME` принимает заказы с удлинённым сроком. Открытые заказы не
 * отменяются. Здесь же — запрос закрытия бренда (`STF-66`, только владелец).
 */
export function VacationPage() {
  const shop = useMyShop();
  const access = useShopAccess();
  const setVacation = useSetVacation();
  const cancelVacation = useCancelVacation();
  const requestClose = useRequestShopClose();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [mode, setMode] = useState<VacationMode>('HIDE_BUY');
  const [message, setMessage] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [closeError, setCloseError] = useState<unknown>(null);
  const [closeResult, setCloseResult] = useState<{ readonly status: string; readonly openOrders: number } | null>(null);

  if (shop.isPending) {
    return <PageLoading />;
  }
  if (shop.error) {
    return <ErrorBox error={shop.error} />;
  }

  const data = shop.data;
  if (!data) {
    return (
      <section className="space-y-6">
        <SellerNav showOrders={false} />
        <p className="text-sm text-muted">
          Бренд ещё не создан. <Link to="/seller">Перейти в кабинет →</Link>
        </p>
      </section>
    );
  }

  const vacation = describeVacation(data);
  const canManage = access.data === undefined
    ? true
    : access.data.permissions.BRAND_SPACE === 'FULL';
  const canClose = access.data?.permissions.AGREEMENT === 'FULL';
  const closed = data.status === 'CLOSED';
  const closePending = data.closeRequestedAt !== null && !closed;

  async function enableVacation(): Promise<void> {
    setError(null);
    const fromIso = toIsoDate(from);
    const toIso = toIsoDate(to, true);
    if (!fromIso || !toIso) {
      setError(new Error('Укажите даты начала и окончания отпуска'));
      return;
    }
    try {
      await setVacation.mutateAsync({
        from: fromIso,
        to: toIso,
        mode,
        message: message.trim().length > 0 ? message.trim() : null,
      });
    } catch (mutationError) {
      setError(mutationError);
    }
  }

  async function disableVacation(): Promise<void> {
    setError(null);
    try {
      await cancelVacation.mutateAsync();
    } catch (mutationError) {
      setError(mutationError);
    }
  }

  async function closeShop(): Promise<void> {
    setCloseError(null);
    try {
      const result = await requestClose.mutateAsync();
      setCloseResult({ status: result.status, openOrders: result.openOrders });
    } catch (mutationError) {
      setCloseError(mutationError);
    }
  }
return (
    <section className="space-y-6">
      <SellerNav shopSlug={data.status === 'ACTIVE' || data.status === 'ON_VACATION' ? data.slug : null} />

      <div>
        <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
          Доступность и отпуск
        </h2>
        <p className="mt-1 text-sm text-muted">
          Отпуск не отменяет открытые заказы. В режиме «скрыть кнопку покупки» новые заказы
          недоступны, в режиме «увеличенный срок» — принимаются с удлинённой датой отправки.
        </p>
      </div>

      {vacation ? (
        <div
          role="status"
          className="space-y-2 rounded-card border border-line bg-card p-4 text-sm"
        >
          <p className="font-bold">
            {vacation.state === 'ACTIVE' ? 'Бренд в отпуске' : 'Отпуск запланирован'}: с{' '}
            {formatDate(vacation.from)} по {formatDate(vacation.to)} ·{' '}
            {MODE_LABEL[vacation.mode]}
          </p>
          {vacation.message ? <p className="text-muted">{vacation.message}</p> : null}
          {canManage ? (
            <Button
              variant="outline"
              size="sm"
              disabled={cancelVacation.isPending}
              onClick={() => void disableVacation()}
            >
              {cancelVacation.isPending ? 'Выключаем…' : 'Выключить отпуск'}
            </Button>
          ) : null}
        </div>
      ) : null}

      {error ? <ErrorBox error={error} /> : null}

      {closed ? (
        <p role="status" className="rounded-card border border-line bg-card p-4 text-sm">
          Бренд закрыт
          {data.closedAt ? ` ${formatDate(data.closedAt)}` : ''}. Витрина недоступна покупателям.
        </p>
      ) : canManage ? (
        <div className="space-y-4 rounded-card border border-line bg-paper p-5">
          <SectionTitle>Настройки отпуска</SectionTitle>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium">Дата начала</span>
              <input
                type="date"
                value={from}
                onChange={(event) => setFrom(event.target.value)}
                className="rounded-card border border-line bg-white px-3 py-2"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium">Дата окончания</span>
              <input
                type="date"
                value={to}
                onChange={(event) => setTo(event.target.value)}
                className="rounded-card border border-line bg-white px-3 py-2"
              />
            </label>
          </div>
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">Режим отпуска</span>
            <select
              value={mode}
              onChange={(event) => setMode(event.target.value as VacationMode)}
              className="rounded-card border border-line bg-white px-3 py-2"
            >
              <option value="HIDE_BUY">Скрыть кнопку покупки</option>
              <option value="EXTEND_LEAD_TIME">Принимать заказы с увеличенным сроком</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">Сообщение покупателям</span>
            <textarea
              value={message}
              maxLength={300}
              rows={3}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="Например: мастерская уезжает в отпуск и вернётся 10 июня"
              className="rounded-card border border-line bg-white px-3 py-2"
            />
          </label>
          <Button disabled={setVacation.isPending} onClick={() => void enableVacation()}>
            {setVacation.isPending ? 'Сохраняем…' : 'Включить отпуск'}
          </Button>
        </div>
      ) : null}

      {!closed && canClose ? (
        <div className="space-y-3 rounded-card border border-line bg-paper p-5">
          <SectionTitle>Закрытие бренда</SectionTitle>
          <p className="text-sm text-muted">
            Новые заказы блокируются сразу. Бренд закрывается после исполнения всех открытых
            заказов и окончания окон возврата; витрина после этого недоступна.
          </p>
          {closeResult ? (
            <p role="status" className="rounded-card border border-line bg-card p-3 text-sm">
              {closeResult.status === 'CLOSED'
                ? 'Бренд закрыт.'
                : `Запрос принят. Открытых заказов: ${closeResult.openOrders} — закрытие произойдёт после их исполнения.`}
            </p>
          ) : null}
          {closePending ? (
            <p role="status" className="text-sm font-medium">
              Закрытие запрошено {formatDate(data.closeRequestedAt as string)}. Новые заказы не
              принимаются.
            </p>
          ) : null}
          {closeError ? <ErrorBox error={closeError} /> : null}
          <Button
            variant="outline"
            size="sm"
            disabled={requestClose.isPending}
            onClick={() => void closeShop()}
          >
            {requestClose.isPending
              ? 'Отправляем…'
              : closePending
                ? 'Проверить и завершить закрытие'
                : 'Запросить закрытие'}
          </Button>
        </div>
      ) : null}
    </section>
  );
}