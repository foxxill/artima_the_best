import { Link } from 'react-router';
import { useSystemStatus } from '../../app/SystemFlagsProvider';
import { Breadcrumbs } from '../../ui/Breadcrumbs';

/**
 * Статус сервиса (`HLP-11`, этап 4.1): показывает то, что уже отдаёт
 * `GET /api/system/status` — идёт ли обслуживание и его сообщение.
 * История инцидентов и подписка появятся в этапе 14.4.
 */
export function StatusPage() {
  const status = useSystemStatus();
  const maintenance = status?.maintenance ?? null;

  return (
    <div className="space-y-6">
      <Breadcrumbs items={[{ label: 'Главная', to: '/' }, { label: 'Статус сервиса' }]} />
      <article className="mx-auto max-w-xl space-y-3">
        <p className="label-micro">Статус сервиса</p>
        <h1 className="font-display text-3xl font-extrabold tracking-[-0.03em]">
          Статус сервиса
        </h1>

        {maintenance ? (
          <div
            role="status"
            className="space-y-2 border border-status-pending-border bg-status-pending-bg px-4 py-3 text-sm text-status-pending-text"
          >
            <p className="font-bold">Идут работы: {maintenance.message}</p>
            <p>Ожидаемое окончание: {new Date(maintenance.endsAt).toLocaleString('ru-RU')}</p>
          </div>
        ) : (
          <p role="status" className="text-sm text-ink">
            Сервис работает: витрина и кабинет доступны, изменяющие действия принимаются.
          </p>
        )}

        <p className="text-sm text-muted">
          История инцидентов и подписка на обновления появятся в этапе 14.4 программы.
        </p>
        <p className="text-sm">
          <Link to="/maintenance" className="text-ink underline underline-offset-4">
            Страница обслуживания →
          </Link>
        </p>
      </article>
    </div>
  );
}