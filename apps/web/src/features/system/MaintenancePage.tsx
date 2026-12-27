import { Link } from 'react-router';
import { useSystemStatus } from '../../app/SystemFlagsProvider';
import { Container } from '../../ui/Container';

/**
 * Страница обслуживания (этап 0.3 программы, `SYS-06`): показывается, когда API отвечает
 * `503 MAINTENANCE_ACTIVE`. Время окончания и сообщение берутся из последнего известного
 * статуса, чтобы страница не была пустой.
 */
export function MaintenancePage() {
  const status = useSystemStatus();
  const maintenance = status?.maintenance ?? null;

  return (
    <Container className="py-16">
      <div className="mx-auto max-w-xl space-y-4 text-center">
        <h1 className="text-2xl font-bold">Идёт обслуживание</h1>
        <p className="text-muted">
          {maintenance?.message ?? 'Мы обновляем витрину и скоро вернёмся.'}
        </p>
        {maintenance ? (
          <p className="text-sm text-muted">
            Ожидаемое окончание:{' '}
            {new Date(maintenance.endsAt).toLocaleString('ru-RU')}
          </p>
        ) : null}
        <p className="text-sm text-muted">
          Чтение каталога остаётся доступным, изменяющие действия временно недоступны.
        </p>
        <Link to="/" className="inline-block text-ink underline">
          Попробовать снова
        </Link>
      </div>
    </Container>
  );
}
