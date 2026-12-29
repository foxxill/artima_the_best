import { Link, useLocation, useParams } from 'react-router';
import type { CheckoutResponse } from '../../api/orders-types';
import { useSession } from '../../app/session';
import { formatMinor } from '../../lib/money';
import { buttonClass } from '../../ui/Button';

interface SuccessState {
  readonly response?: CheckoutResponse;
}

/**
 * Заказ оформлен (`COM-06`, `CRT-19`, `CRT-20`, этап 6.5): номер группы и номера
 * заказов брендов, суммы и следующие шаги. Гостю предлагаем создать аккаунт —
 * заказы привяжутся по ссылке из письма.
 */
export function CheckoutSuccessPage() {
  const { groupId } = useParams();
  const location = useLocation();
  const session = useSession();
  const state = (location.state ?? {}) as SuccessState;
  const response = state.response;
  const signedIn = Boolean(session.data);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <p className="label-micro">Заказ оформлен</p>
        <h1 className="mt-1 font-display text-3xl font-extrabold tracking-[-0.03em]">
          Спасибо! Заказ принят
        </h1>
        <p className="mt-1 text-sm text-muted">
          Группа заказов <span className="font-medium text-ink">{groupId}</span>. Каждый бренд
          отправляет свой заказ отдельно.
        </p>
      </div>

      {response ? (
        <section className="space-y-3 rounded-card border border-line bg-paper p-5">
          <h2 className="font-semibold">Заказы брендов</h2>
          <ul className="divide-y divide-line text-sm">
            {response.orders.map((order) => (
              <li key={order.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span>
                  <span className="font-medium tabular-nums">{order.number}</span> ·{' '}
                  {order.shopName}
                </span>
                <span className="tabular-nums">{formatMinor(order.totalMinor)}</span>
              </li>
            ))}
          </ul>
          <div className="flex justify-between border-t border-line pt-3 text-sm font-semibold">
            <span>Итого</span>
            <span className="tabular-nums">{formatMinor(response.totalMinor)}</span>
          </div>
        </section>
      ) : null}

      <section className="space-y-2 rounded-card border border-line bg-paper p-5 text-sm">
        <h2 className="font-semibold">Что дальше</h2>
        <p className="text-muted">
          Мы отправили письмо со ссылкой для отслеживания заказа. По ней видно статус, трекинг и
          доступные действия.
        </p>
        <div className="flex flex-wrap gap-2 pt-2">
          <Link to="/track" className={buttonClass('outline', 'sm')}>
            Отследить заказ
          </Link>
          {signedIn ? (
            <Link to="/account/orders" className={buttonClass('primary', 'sm')}>
              Мои заказы
            </Link>
          ) : (
            <Link to="/register" className={buttonClass('primary', 'sm')}>
              Создать аккаунт
            </Link>
          )}
          <Link to="/" className={buttonClass('outline', 'sm')}>
            Продолжить покупки
          </Link>
        </div>
        {signedIn ? null : (
          <p className="pt-2 text-xs text-muted">
            Аккаунт не обязателен: заказ можно отслеживать по ссылке из письма. Если создать
            аккаунт с тем же email, заказы перейдут в кабинет.
          </p>
        )}
      </section>
    </div>
  );
}
