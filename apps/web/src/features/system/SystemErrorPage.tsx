import { Link } from 'react-router';
import { Button } from '../../ui/Button';
import { SystemPage, systemCodeFor } from '../../ui/SystemPage';

/**
 * Экран системной ошибки страницы (этап 4.1): код выбирается по ответу API —
 * `403`, `410`, `429`, `503`, `5xx` → `500`, потеря сети → `offline`.
 * Ошибки внутри блока (форма, карточка) по-прежнему показывают `ErrorBox`.
 */
export function SystemErrorPage({
  error,
  onRetry,
}: {
  readonly error: unknown;
  readonly onRetry?: () => void;
}) {
  const code = systemCodeFor(error);
  return (
    <SystemPage code={code}>
      {onRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Повторить
        </Button>
      ) : null}
      <Link to="/">На главную →</Link>
    </SystemPage>
  );
}