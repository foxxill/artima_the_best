import { Link } from 'react-router';
import { categoriesPath } from '../../app/paths';
import { SystemPage } from '../../ui/SystemPage';

/** `SYS-01` (этап 4.1): потерянная страница — что случилось и куда идти дальше. */
export function NotFoundPage() {
  return (
    <SystemPage
      code="404"
      title="Страница не найдена"
      description="Возможно, ссылка устарела или товар снят с публикации. Начните с категорий, брендов или поиска."
    >
      <Link to="/">На главную →</Link>
      <Link to={categoriesPath()}>Все категории →</Link>
      <Link to="/brands">Бренды →</Link>
      <Link to="/selects">Подборки →</Link>
    </SystemPage>
  );
}
