import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import {
  deleteAiHistory,
  deleteAiHistoryItem,
  getAiHistory,
  setAiTrainingOptIn,
  type AiHistoryItem,
} from '../../api/ai-history';
import { searchImagePath, searchPath } from '../../app/paths';
import { Button } from '../../ui/Button';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { useToast } from '../../ui/Toaster';

const KIND_LABEL: Readonly<Record<AiHistoryItem['kind'], string>> = {
  QUERY: 'Текстовый запрос',
  IMAGE: 'Поиск по фото',
};

/**
 * История ARTIMA AI (`AI-F17`, `ACC-22`, PRODUCT_MAP §6.4, этап 5.4): текстовые
 * запросы и референсы визуального поиска. Элемент можно повторить или удалить,
 * удаление уносит файл референса и производный вектор. Согласие на обучение
 * моделей (`ACC-20`) по умолчанию выключено.
 */
export function AiHistoryPage() {
  const client = useQueryClient();
  const toast = useToast();
  const history = useQuery({ queryKey: ['ai-history'], queryFn: getAiHistory });

  async function refresh(): Promise<void> {
    await client.invalidateQueries({ queryKey: ['ai-history'] });
  }

  const deleteItemMutation = useMutation({
    mutationFn: (id: string) => deleteAiHistoryItem(id),
    onSuccess: async () => {
      toast.success('Запись удалена');
      await refresh();
    },
  });

  const deleteAllMutation = useMutation({
    mutationFn: () => deleteAiHistory(),
    onSuccess: async () => {
      toast.success('История AI очищена');
      await refresh();
    },
  });

  const trainingMutation = useMutation({
    mutationFn: (optIn: boolean) => setAiTrainingOptIn(optIn),
    onSuccess: async () => {
      toast.success('Настройка сохранена');
      await refresh();
    },
  });

  if (history.isPending) {
    return <PageLoading />;
  }
  if (history.error) {
    return <ErrorBox error={history.error} />;
  }

  const { items, aiTrainingOptIn, retentionDays } = history.data;

  return (
    <section className="space-y-6">
      <header>
        <h1 className="font-display text-2xl font-extrabold uppercase tracking-[-0.03em]">
          История ARTIMA AI
        </h1>
        <p className="mt-1 text-sm text-muted">
          Ваши запросы и фото для поиска. Запросы хранятся {retentionDays.queries} дней, фото —{' '}
          {retentionDays.images} дней; удалить их можно раньше. Бренды ваши фото не видят.
        </p>
      </header>

      <label className="flex items-start gap-3 rounded-card border border-line bg-paper px-4 py-3 text-sm">
        <input
          type="checkbox"
          checked={aiTrainingOptIn}
          disabled={trainingMutation.isPending}
          onChange={(event) => trainingMutation.mutate(event.target.checked)}
          className="mt-0.5"
        />
        <span>
          Разрешить использовать мои запросы и фото для обучения моделей ARTIMA AI.
          <span className="block text-xs text-muted">
            По умолчанию выключено: без согласия данные используются только для выдачи.
          </span>
        </span>
      </label>

      {items.length === 0 ? (
        <EmptyState>
          История пуста. Запросы и фото появятся здесь после поиска —{' '}
          <Link to={searchPath('')}>перейти к поиску</Link>.
        </EmptyState>
      ) : (
        <>
          <div className="flex justify-end">
            <Button
              variant="outline"
              size="sm"
              disabled={deleteAllMutation.isPending}
              onClick={() => deleteAllMutation.mutate()}
            >
              {deleteAllMutation.isPending ? 'Удаляем…' : 'Удалить всю историю'}
            </Button>
          </div>
          <ul className="divide-y divide-line rounded-card border border-line bg-paper">
            {items.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-muted">
                    {KIND_LABEL[item.kind]} · {new Date(item.createdAt).toLocaleString('ru-RU')}
                  </p>
                  {item.kind === 'QUERY' ? (
                    <p className="mt-1 text-sm font-medium">{item.query}</p>
                  ) : (
                    <p className="mt-1 flex flex-wrap gap-1.5 text-xs text-muted">
                      {(item.features ?? []).map((feature) => (
                        <span
                          key={feature.code}
                          className="rounded-full border border-line px-2 py-0.5"
                        >
                          {feature.name}: {feature.value}
                        </span>
                      ))}
                    </p>
                  )}
                </div>
                {item.kind === 'QUERY' && item.query ? (
                  <Link
                    to={searchPath(item.query)}
                    className="text-sm font-bold text-ink underline underline-offset-4"
                  >
                    Повторить поиск
                  </Link>
                ) : null}
                {item.kind === 'IMAGE' && item.refId ? (
                  <Link
                    to={searchImagePath(item.refId)}
                    className="text-sm font-bold text-ink underline underline-offset-4"
                  >
                    Открыть выдачу
                  </Link>
                ) : null}
                <Button
                  variant="outline"
                  size="sm"
                  disabled={deleteItemMutation.isPending}
                  onClick={() => deleteItemMutation.mutate(item.id)}
                >
                  Удалить
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
