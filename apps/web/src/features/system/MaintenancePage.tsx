import { Link } from 'react-router';
import { useSystemStatus } from '../../app/SystemFlagsProvider';
import { SystemPage } from '../../ui/SystemPage';

/**
 * Страница обслуживания (`SYS-06`, этап 0.3; системный экран — этап 4.1): показывается,
 * когда API отвечает `503 MAINTENANCE_ACTIVE`. Время окончания и сообщение берутся из
 * последнего известного статуса, чтобы страница не была пустой.
 */
export function MaintenancePage() {
  const status = useSystemStatus();
  const maintenance = status?.maintenance ?? null;

  return (
    <SystemPage
      code="503"
      description={maintenance?.message ?? 'Мы обновляем витрину и скоро вернёмся.'}
    >
      {maintenance ? (
        <p className="w-full text-sm text-muted">
          Ожидаемое окончание: {new Date(maintenance.endsAt).toLocaleString('ru-RU')}
        </p>
      ) : null}
      <p className="w-full text-sm text-muted">
        Чтение каталога остаётся доступным, изменяющие действия временно недоступны.
      </p>
      <Link to="/">Попробовать снова →</Link>
      <Link to="/status">Статус сервиса →</Link>
    </SystemPage>
  );
}
