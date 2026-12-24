import { useSession } from '../../app/session';
import { ProductGrid } from '../catalog/ProductGrid';
import { useRecommendations } from './queries';

/**
 * Блок на главной. Ошибка или пустая выдача не показываются: рекомендации —
 * вторичный блок и не должны мешать каталогу.
 */
export function RecommendationsBlock() {
  const session = useSession();
  const recommendations = useRecommendations(Boolean(session.data));

  if (!session.data || recommendations.isPending || recommendations.error) {
    return null;
  }
  const data = recommendations.data;
  if (!data || data.items.length === 0) {
    return null;
  }

  return (
    <section aria-labelledby="recommendations-title" className="space-y-5">
      <div className="space-y-1">
        <h2
          id="recommendations-title"
          className="font-display text-4xl font-extrabold uppercase leading-[0.9] tracking-[-0.03em]"
        >
          {data.degraded ? 'Популярное' : 'Для вас'}
        </h2>
        <p className="text-sm font-bold">
          {data.degraded
            ? 'Пока не хватает данных для персонального подбора — показываем то, что чаще покупают.'
            : 'Подобрано по товарам, которые вы смотрели, добавляли в корзину и покупали.'}
        </p>
      </div>
      <ProductGrid items={data.items} />
    </section>
  );
}