import { Link, useSearchParams } from 'react-router';
import { buttonClass } from '../../ui/Button';

/**
 * Оплата не прошла (`COM-07`, этап 6.4): понятная причина, корзина сохранена,
 * повтор и смена способа оплаты. Заказ при этом уже отменён, резерв снят.
 */
export function PaymentFailedPage() {
  const [params] = useSearchParams();
  const orderId = params.get('order');

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <div>
        <p className="label-micro">Оплата</p>
        <h1 className="mt-1 font-display text-3xl font-extrabold tracking-[-0.03em]">
          Оплата не прошла
        </h1>
        <p className="mt-1 text-sm text-muted">
          Платёж отклонён или истекло время оплаты. Деньги не списаны, резерв товара снят, корзина
          сохранена — можно оформить заказ заново.
        </p>
      </div>

      <section className="space-y-2 rounded-card border border-line bg-paper p-5 text-sm">
        <h2 className="font-semibold">Что можно сделать</h2>
        <ul className="list-disc space-y-1 pl-5 text-muted">
          <li>Повторить оплату: корзина осталась на месте.</li>
          <li>Сменить способ оплаты при оформлении.</li>
          <li>Написать в поддержку, если деньги всё же списались.</li>
        </ul>
        <div className="flex flex-wrap gap-2 pt-2">
          <Link to="/cart" className={buttonClass('primary', 'sm')}>
            Вернуться в корзину
          </Link>
          {orderId ? (
            <Link to={`/orders/${orderId}`} className={buttonClass('outline', 'sm')}>
              Открыть заказ
            </Link>
          ) : null}
          <Link to="/track" className={buttonClass('outline', 'sm')}>
            Отследить заказ
          </Link>
          <Link to="/help" className={buttonClass('outline', 'sm')}>
            Поддержка
          </Link>
        </div>
      </section>
    </div>
  );
}
