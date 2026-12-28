import type { PublicVacation } from '../../api/types';

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString('ru-RU');
}

/**
 * Статус отпуска бренда на витрине (`BRD-13`, этап 3.6): плашка на странице бренда
 * и в карточке товара. Текст зависит от режима: `HIDE_BUY` скрывает покупку,
 * `EXTEND_LEAD_TIME` предупреждает об увеличенном сроке.
 */
export function VacationNotice({
  vacation,
  acceptingOrders = true,
}: {
  readonly vacation: PublicVacation;
  readonly acceptingOrders?: boolean;
}) {
  const period = `с ${formatDate(vacation.from)} по ${formatDate(vacation.to)}`;

  if (vacation.state === 'SCHEDULED') {
    return (
      <div role="status" className="rounded-card border border-line bg-card p-4 text-sm">
        <p className="font-bold">Отпуск бренда запланирован {period}</p>
        <p className="mt-1 text-muted">
          {vacation.mode === 'HIDE_BUY'
            ? 'В эти даты оформить заказ будет нельзя.'
            : 'Заказы будут приниматься с увеличенным сроком отправки.'}
        </p>
        {vacation.message ? <p className="mt-1 text-ink">{vacation.message}</p> : null}
      </div>
    );
  }

  return (
    <div role="status" className="rounded-card border border-line bg-card p-4 text-sm">
      <p className="font-bold">Бренд в отпуске {period}</p>
      <p className="mt-1 text-muted">
        {vacation.hidesBuy || !acceptingOrders
          ? 'Оформление заказов временно недоступно.'
          : 'Заказы принимаются — сроки отправки увеличены на время отпуска.'}
      </p>
      {vacation.message ? <p className="mt-1 text-ink">{vacation.message}</p> : null}
    </div>
  );
}

/** Бренд не принимает новые заказы без отпуска: запрошено закрытие (`STF-66`). */
export function ClosingNotice() {
  return (
    <div role="status" className="rounded-card border border-line bg-card p-4 text-sm">
      <p className="font-bold">Бренд не принимает новые заказы</p>
      <p className="mt-1 text-muted">Открытые заказы исполняются в обычном порядке.</p>
    </div>
  );
}