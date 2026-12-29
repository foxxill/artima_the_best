import { useParams } from 'react-router';
import { categoriesPath } from '../../app/paths';
import { Breadcrumbs } from '../../ui/Breadcrumbs';
import { CatalogPage } from './CatalogPage';

/**
 * Листинг по тегу (`PUB-04`, этап 4.1): `/tag/{tag}`. Метка — часть адреса,
 * поэтому чипы меток скрыты: выбранная метка уже в заголовке.
 */
export function TagPage() {
  const { tag = '' } = useParams<{ tag: string }>();
  const value = tag.trim();
  if (value.length === 0) {
    return null;
  }

  return (
    <div className="space-y-6">
      <Breadcrumbs
        items={[{ label: 'Все категории', to: categoriesPath() }, { label: `#${value}` }]}
      />
      <CatalogPage
        key={value}
        tag={value}
        title={`#${value}`}
        subtitle="Товары с этой меткой."
        showTagChips={false}
        noindex
      />
    </div>
  );
}