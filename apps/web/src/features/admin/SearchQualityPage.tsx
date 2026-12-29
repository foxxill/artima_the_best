import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import {
  createSearchQualitySnapshot,
  getSearchQuality,
  listGoldenQueries,
  listSearchSynonyms,
  putGoldenQueries,
  putSearchSynonyms,
} from '../../api/search-quality';
import type { SearchSynonym } from '../../api/search-types';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { useToast } from '../../ui/Toaster';
import { useSearchProducts } from '../search/queries';

const PERIODS = [7, 30, 90] as const;

function percent(value: number): string {
  return `${(value * 100).toFixed(1)} %`;
}

/**
 * Консоль качества поиска (`ADM-33`, `AI-A04`, PRODUCT_MAP §6.5, этап 5.3):
 * метрики периода (zero-result rate, доля «не то», распределение показов, доля новых
 * брендов, концентрация), срезы с `NDCG@10` на golden set, разметка golden set и
 * словарь синонимов (`ST-17`). Доступно `ADMIN` и `EDITOR`.
 */
export function SearchQualityPage() {
  const client = useQueryClient();
  const toast = useToast();
  const [days, setDays] = useState<number>(30);
  const quality = useQuery({
    queryKey: ['admin-search-quality', days],
    queryFn: () => getSearchQuality(days),
  });
  const golden = useQuery({ queryKey: ['admin-search-golden'], queryFn: listGoldenQueries });
  const synonyms = useQuery({ queryKey: ['admin-search-synonyms'], queryFn: listSearchSynonyms });

  const [goldenQuery, setGoldenQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [expectedIds, setExpectedIds] = useState<string[]>([]);
  const [term, setTerm] = useState('');
  const [canonical, setCanonical] = useState('');
  const [error, setError] = useState<unknown>(null);

  const search = useSearchProducts({ q: appliedQuery, inStock: false });

  async function refresh(): Promise<void> {
    await Promise.all([
      client.invalidateQueries({ queryKey: ['admin-search-quality'] }),
      client.invalidateQueries({ queryKey: ['admin-search-golden'] }),
      client.invalidateQueries({ queryKey: ['admin-search-synonyms'] }),
    ]);
  }

  const snapshotMutation = useMutation({
    mutationFn: () => createSearchQualitySnapshot(days),
    onSuccess: async () => {
      toast.success('Срез качества зафиксирован');
      await refresh();
    },
  });

  const goldenMutation = useMutation({
    mutationFn: () => putGoldenQueries([{ query: goldenQuery.trim(), expectedIds }]),
    onSuccess: async () => {
      toast.success('Запрос добавлен в golden set');
      setGoldenQuery('');
      setExpectedIds([]);
      await refresh();
    },
  });

  const synonymMutation = useMutation({
    mutationFn: () => putSearchSynonyms([{ term: term.trim(), canonical: canonical.trim() }]),
    onSuccess: async () => {
      toast.success('Синоним сохранён');
      setTerm('');
      setCanonical('');
      await refresh();
    },
  });

  function submitGolden(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setError(null);
    goldenMutation.mutateAsync().catch((failure: unknown) => setError(failure));
  }

  function submitSynonym(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setError(null);
    synonymMutation.mutateAsync().catch((failure: unknown) => setError(failure));
  }

  if (quality.isPending) {
    return <PageLoading />;
  }
  if (quality.error) {
    return <ErrorBox error={quality.error} />;
  }

  const { metrics, snapshot, goldenSet } = quality.data;

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
            Качество поиска ARTIMA AI
          </h2>
          <p className="mt-1 text-sm text-muted">
            Метрики §6.5: zero-result rate, доля «не то», распределение показов по брендам,
            доля новых брендов и концентрация. Продвижение на органику не влияет.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {PERIODS.map((value) => (
            <Button
              key={value}
              size="sm"
              variant={days === value ? 'primary' : 'outline'}
              onClick={() => setDays(value)}
            >
              {value} дней
            </Button>
          ))}
          <Button
            size="sm"
            variant="outline"
            disabled={snapshotMutation.isPending}
            onClick={() => snapshotMutation.mutate()}
          >
            {snapshotMutation.isPending ? 'Считаем…' : 'Зафиксировать срез'}
          </Button>
        </div>
      </div>

      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Metric label="Запросов" value={String(metrics.queries)} />
        <Metric
          label="Нулевая выдача"
          value={`${percent(metrics.zeroResultRate)} · ${metrics.zeroResultQueries}`}
        />
        <Metric
          label="«Не то»"
          value={`${percent(metrics.notRelevantRate)} · ${metrics.feedbackNotRelevant} из ${metrics.feedbackTotal}`}
        />
        <Metric label="Показов" value={String(metrics.impressions)} />
        <Metric label="Доля новых брендов" value={percent(metrics.newBrandShare)} />
        <Metric label="Концентрация топ-10 %" value={percent(metrics.concentration)} />
      </dl>

      <div className="grid gap-4 lg:grid-cols-2">
        <section
          aria-labelledby="quality-top-queries"
          className="rounded-card border border-line bg-paper p-4"
        >
          <h3 id="quality-top-queries" className="text-sm font-bold">
            Топ-запросы
          </h3>
          {metrics.topQueries.length === 0 ? (
            <p className="mt-2 text-sm text-muted">За период запросов не было.</p>
          ) : (
            <ul className="mt-2 divide-y divide-line text-sm">
              {metrics.topQueries.map((entry) => (
                <li key={entry.query} className="flex items-center justify-between gap-3 py-1.5">
                  <span className="min-w-0 flex-1 truncate">{entry.query}</span>
                  <span className="text-muted">
                    {entry.count}
                    {entry.zeroResult > 0 ? ` · пусто: ${entry.zeroResult}` : ''}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section
          aria-labelledby="quality-brands"
          className="rounded-card border border-line bg-paper p-4"
        >
          <h3 id="quality-brands" className="text-sm font-bold">
            Распределение показов по брендам
          </h3>
          {metrics.brands.length === 0 ? (
            <p className="mt-2 text-sm text-muted">Показов за период не было.</p>
          ) : (
            <ul className="mt-2 divide-y divide-line text-sm">
              {metrics.brands.slice(0, 10).map((brand) => (
                <li key={brand.shopId} className="flex items-center justify-between gap-3 py-1.5">
                  <span className="min-w-0 flex-1 truncate font-mono text-xs">{brand.shopId}</span>
                  {brand.isNewBrand ? <Badge tone="outline">новый</Badge> : null}
                  <span className="text-muted">
                    {brand.impressions} · {percent(brand.share)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section
        aria-labelledby="quality-reasons"
        className="rounded-card border border-line bg-paper p-4"
      >
        <h3 id="quality-reasons" className="text-sm font-bold">
          Причины «не то»
        </h3>
        {metrics.topReasons.length === 0 ? (
          <p className="mt-2 text-sm text-muted">Отрицательных оценок за период нет.</p>
        ) : (
          <ul className="mt-2 flex flex-wrap gap-2 text-sm">
            {metrics.topReasons.map((entry) => (
              <li key={entry.reason} className="rounded-full border border-line px-3 py-1">
                {entry.reason} · {entry.count}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section
        aria-labelledby="quality-golden"
        className="space-y-3 rounded-card border border-line bg-paper p-4"
      >
        <h3 id="quality-golden" className="text-sm font-bold">
          Golden set и NDCG@10
        </h3>
        <p className="text-sm text-muted">
          Запросов в разметке: {goldenSet.total} (активных {goldenSet.active}), порог NDCG —{' '}
          {goldenSet.threshold.toFixed(2)}.
          {snapshot
            ? ` Последний срез: NDCG ${snapshot.ndcg === null ? '—' : snapshot.ndcg.toFixed(3)} за ${new Date(snapshot.periodStart).toLocaleDateString('ru-RU')} — ${new Date(snapshot.periodEnd).toLocaleDateString('ru-RU')}.`
            : ' Срезов ещё не было.'}
        </p>
        <form onSubmit={submitGolden} className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <input
              value={goldenQuery}
              onChange={(event) => setGoldenQuery(event.target.value)}
              placeholder="Запрос golden set"
              aria-label="Запрос golden set"
              className="min-w-60 flex-1 rounded-card border border-line px-3 py-2"
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setAppliedQuery(goldenQuery.trim())}
            >
              Найти товары
            </Button>
          </div>
          {appliedQuery.length > 0 && search.data ? (
            <ul className="divide-y divide-line rounded-card border border-line bg-white/60">
              {search.data.items.map((item) => (
                <li key={item.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                  <span className="min-w-0 flex-1">
                    {item.title}
                    <span className="text-muted"> · {item.shopName}</span>
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant={expectedIds.includes(item.id) ? 'primary' : 'outline'}
                    onClick={() =>
                      setExpectedIds((current) =>
                        current.includes(item.id)
                          ? current.filter((id) => id !== item.id)
                          : [...current, item.id],
                      )
                    }
                  >
                    {expectedIds.includes(item.id) ? 'В разметке' : 'Добавить'}
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
          <p className="text-xs text-muted">
            Релевантные товары по порядку: {expectedIds.length > 0 ? expectedIds.join(', ') : '—'}
          </p>
          <Button
            type="submit"
            size="sm"
            disabled={goldenQuery.trim() === '' || goldenMutation.isPending}
          >
            {goldenMutation.isPending ? 'Сохраняем…' : 'Сохранить запрос'}
          </Button>
        </form>
        {golden.data && golden.data.length > 0 ? (
          <ul className="divide-y divide-line text-sm">
            {golden.data.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-center gap-2 py-1.5">
                <span className="font-medium">{entry.query}</span>
                <span className="text-muted">· товаров в разметке: {entry.expectedIds.length}</span>
                {entry.isActive ? null : <Badge tone="outline">выключен</Badge>}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState>Golden set пуст — добавьте первый запрос с разметкой.</EmptyState>
        )}
      </section>

      <section
        aria-labelledby="quality-synonyms"
        className="space-y-3 rounded-card border border-line bg-paper p-4"
      >
        <h3 id="quality-synonyms" className="text-sm font-bold">
          Словарь синонимов и транслитерации
        </h3>
        <form onSubmit={submitSynonym} className="flex flex-wrap items-end gap-2 text-sm">
          <label className="min-w-40 flex-1">
            Термин
            <input
              value={term}
              onChange={(event) => setTerm(event.target.value)}
              className="mt-1 w-full rounded-card border border-line px-3 py-2"
            />
          </label>
          <label className="min-w-40 flex-1">
            Каноническое значение
            <input
              value={canonical}
              onChange={(event) => setCanonical(event.target.value)}
              className="mt-1 w-full rounded-card border border-line px-3 py-2"
            />
          </label>
          <Button
            type="submit"
            size="sm"
            disabled={term.trim() === '' || canonical.trim() === '' || synonymMutation.isPending}
          >
            {synonymMutation.isPending ? 'Сохраняем…' : 'Сохранить синоним'}
          </Button>
        </form>
        {error ? <ErrorBox error={error} /> : null}
        {synonyms.data && synonyms.data.length > 0 ? (
          <ul className="flex flex-wrap gap-2 text-xs">
            {synonyms.data.slice(0, 60).map((entry) => (
              <li key={entry.term}>
                <SynonymPill entry={entry} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">Словарь пуст.</p>
        )}
      </section>
    </section>
  );
}

function Metric({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <div className="rounded-card border border-line bg-paper px-4 py-3">
      <dt className="label-micro">{label}</dt>
      <dd className="mt-1 font-display text-xl font-extrabold tracking-[-0.02em]">{value}</dd>
    </div>
  );
}

function SynonymPill({ entry }: { readonly entry: SearchSynonym }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 ${
        entry.isActive ? 'border-line text-ink' : 'border-line text-muted line-through'
      }`}
    >
      {entry.term} → {entry.canonical}
    </span>
  );
}
