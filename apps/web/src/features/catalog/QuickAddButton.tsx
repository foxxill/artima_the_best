import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { getProductCard } from '../../api/catalog';
import { ApiError } from '../../api/client';
import type { ProductCardVariant } from '../../api/types';
import { useSession } from '../../app/session';
import { Button } from '../../ui/Button';
import { useAddToCart } from '../cart/queries';

interface QuickAddButtonProps {
  readonly shopSlug: string;
  readonly productSlug: string;
}

/**
 * Быстрое «В корзину» из плитки: вариант выбирается автоматически (по умолчанию или первый
 * доступный), точный выбор — на странице товара. Гостя отправляем на вход с возвратом.
 */
export function QuickAddButton({ shopSlug, productSlug }: QuickAddButtonProps) {
  const session = useSession();
  const addToCart = useAddToCart();
  const navigate = useNavigate();
  const location = useLocation();
  const [added, setAdded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const resetTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (resetTimer.current !== null) {
        window.clearTimeout(resetTimer.current);
      }
    },
    [],
  );

  async function handleAdd() {
    if (!session.data) {
      void navigate('/login', {
        state: { from: `${location.pathname}${location.search}` },
      });
      return;
    }

    setError(null);
    try {
      const card = await getProductCard(shopSlug, productSlug);
      const variant = pickAvailableVariant(card.variants);
      if (!variant) {
        setError('Нет в наличии');
        return;
      }
      await addToCart.mutateAsync({ variantId: variant.id, qty: 1 });
      setAdded(true);
      if (resetTimer.current !== null) {
        window.clearTimeout(resetTimer.current);
      }
      resetTimer.current = window.setTimeout(() => setAdded(false), 2000);
    } catch (caught) {
      setAdded(false);
      setError(quickAddErrorMessage(caught));
    }
  }

  const busy = addToCart.isPending || session.isPending;

  return (
    <div className="space-y-1">
      <Button
        size="sm"
        className="w-full py-2.5"
        disabled={busy}
        onClick={() => void handleAdd()}
      >
        <span aria-live="polite">
          {added ? 'Добавлено ✓' : addToCart.isPending ? 'Добавляем…' : 'В корзину'}
        </span>
      </Button>
      {error ? <p className="text-[11px] font-medium text-signal-strong">{error}</p> : null}
    </div>
  );
}

/** `availableQty === null` — товар под заказ, ограничения по остатку нет (как в карточке товара). */
function pickAvailableVariant(
  variants: readonly ProductCardVariant[],
): ProductCardVariant | undefined {
  const available = variants.filter(
    (variant) => variant.availableQty === null || variant.availableQty > 0,
  );
  return available.find((variant) => variant.isDefault) ?? available[0];
}

function quickAddErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'OWN_SHOP_CHECKOUT') {
      return 'Это ваш собственный товар';
    }
    return error.message;
  }
  return error instanceof Error ? error.message : 'Не удалось добавить товар';
}
