import { Link } from 'react-router';
import { SystemPage } from '../../ui/SystemPage';

/**
 * `SYS-03` (этап 4.1): пользователь вошёл, но его роли не хватает для раздела.
 * Раньше `RequireRole` молча уводил на главную — теперь объясняет ситуацию.
 */
export function ForbiddenPage() {
  return (
    <SystemPage code="403">
      <Link to="/">На главную →</Link>
      <Link to="/account/profile">Мой профиль →</Link>
    </SystemPage>
  );
}