import { ListingPage, type ListingPageProps } from './ListingPage';

export type CatalogPageProps = ListingPageProps;

/**
 * Листинг витрины (`PUB-04`, этап 4.2): тонкая обёртка над `ListingPage`.
 * Имя оставлено для существующих маршрутов и тестов; новая логика — в `ListingPage`.
 */
export function CatalogPage(props: CatalogPageProps) {
  return <ListingPage {...props} />;
}
