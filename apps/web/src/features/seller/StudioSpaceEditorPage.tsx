import { useState } from 'react';
import { Link } from 'react-router';
import { ApiError } from '../../api/client';
import type { UploadedImage } from '../../api/media';
import type { SaveSpaceInput, ShopBlockType, SpaceEditorView } from '../../api/types';
import { brandPath } from '../../app/paths';
import { Button } from '../../ui/Button';
import { ErrorBox, PageLoading, SectionTitle } from '../../ui/PageState';
import { useToast } from '../../ui/Toaster';
import { ImageField } from './ImageField';
import { SellerNav } from './SellerNav';
import { SpaceBlockEditor } from './SpaceBlockEditor';
import { SpacePreview } from './SpacePreview';
import {
  availableTypes,
  BLOCK_LABELS,
  emptyBlock,
  moveBlock,
  replaceBlock,
  toBlockInputs,
  toEditableBlocks,
  type EditableBlock,
} from './spaceEditor';
import {
  usePublishSpace,
  useSaveSpace,
  useShopAccess,
  useSpace,
  useSpacePreview,
} from './queries';

/**
 * Редактор Brand Space (`STU-04`, `STF-07`, этап 4.4): блоки, порядок, превью
 * desktop/mobile (`STU-05`). Название и лого уходят на модерацию (`STF-10`),
 * остальные блоки публикуются сразу с пост-модерацией.
 */
export function StudioSpaceEditorPage() {
  const space = useSpace();
  const access = useShopAccess();

  if (space.isPending) {
    return <PageLoading />;
  }
  if (space.error) {
    return <ErrorBox error={space.error} />;
  }
  if (!space.data) {
    return null;
  }

  const canManage =
    access.data === undefined ? true : access.data.permissions.BRAND_SPACE === 'FULL';
  // Форма держит своё состояние: ключ по бренду сбрасывает его только при смене бренда.
  return <SpaceEditorForm key={space.data.shop.id} data={space.data} canManage={canManage} />;
}

interface SpaceEditorFormProps {
  readonly data: SpaceEditorView;
  readonly canManage: boolean;
}

/** Форма редактора: блоки, название, логотип, сохранение, публикация и превью. */
function SpaceEditorForm({ data, canManage }: SpaceEditorFormProps) {
  const save = useSaveSpace();
  const publish = usePublishSpace();
  const toast = useToast();

  const [blocks, setBlocks] = useState<EditableBlock[]>(() => toEditableBlocks(data.blocks));
  const [name, setName] = useState(data.shop.name);
  const [logo, setLogo] = useState<UploadedImage | null>(null);
  const [newType, setNewType] = useState<ShopBlockType | ''>('');
  const [error, setError] = useState<unknown>(null);
  const [contrastWarning, setContrastWarning] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const preview = useSpacePreview(showPreview);

  const pendingRevisions = data.revisions.filter((revision) => revision.status === 'PENDING');
  const types = availableTypes(blocks);
  const busy = save.isPending || publish.isPending;

  const patchBlock = (type: ShopBlockType, patch: Partial<EditableBlock>): void => {
    setBlocks((current) => replaceBlock(current, type, patch));
  };

  const addBlock = (): void => {
    if (newType === '') {
      return;
    }
    setBlocks((current) => [...current, emptyBlock(newType)]);
    setNewType('');
  };

  const buildBody = (acceptContrastWarning: boolean): SaveSpaceInput => ({
    blocks: toBlockInputs(blocks),
    ...(name.trim().length > 0 && name.trim() !== data.shop.name ? { name: name.trim() } : {}),
    ...(logo ? { logoMediaId: logo.mediaId } : {}),
    ...(acceptContrastWarning ? { acceptContrastWarning: true } : {}),
  });

  const saveDraft = async (acceptContrastWarning = false): Promise<void> => {
    setError(null);
    setContrastWarning(null);
    try {
      await save.mutateAsync(buildBody(acceptContrastWarning));
      setLogo(null);
      toast.success('Витрина сохранена');
    } catch (saveError) {
      if (saveError instanceof ApiError && saveError.code === 'CONTRAST_TOO_LOW') {
        setContrastWarning(saveError.message);
        return;
      }
      setError(saveError);
    }
  };

  const publishBlocks = async (): Promise<void> => {
    setError(null);
    try {
      await publish.mutateAsync();
      toast.success('Блоки опубликованы');
    } catch (publishError) {
      setError(publishError);
    }
  };

  return (
    <section className="space-y-6">
      <SellerNav
        shopSlug={
          data.shop.status === 'ACTIVE' || data.shop.status === 'ON_VACATION'
            ? data.shop.slug
            : null
        }
      />

      <div>
        <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
          Витрина бренда
        </h2>
        <p className="mt-1 text-sm text-muted">
          Соберите страницу бренда из блоков: обложка, история, процесс, команда, мастерская,
          материалы, ссылки и лукбук. Название и логотип проходят модерацию, остальные блоки
          публикуются сразу.
        </p>
      </div>

      {pendingRevisions.length > 0 ? (
        <div role="status" className="rounded-card border border-line bg-card p-4 text-sm">
          <p className="font-bold">На модерации</p>
          <ul className="mt-1 list-disc pl-5">
            {pendingRevisions.map((revision) => (
              <li key={revision.id}>
                {revision.kind === 'NAME'
                  ? `Название: ${revision.payload.name ?? ''}`
                  : revision.kind === 'LOGO'
                    ? 'Новый логотип'
                    : 'Юридические данные'}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {canManage ? (
        <>
          <section className="grid gap-4 rounded-card border border-line bg-paper p-5 sm:grid-cols-2">
            <label className="block text-sm">
              Название бренда
              <input
                value={name}
                maxLength={100}
                disabled={busy}
                onChange={(event) => setName(event.target.value)}
                className="mt-1 w-full rounded-card border border-line px-3 py-2"
              />
              <span className="mt-1 block text-xs text-muted">
                Изменение названия проходит модерацию.
              </span>
            </label>
            <ImageField
              id="space-logo"
              label="Логотип (новый — на модерацию)"
              currentUrl={data.shop.logoUrl}
              value={logo}
              disabled={busy}
              onChange={setLogo}
            />
          </section>

          <section className="space-y-4">
            <SectionTitle>Блоки витрины</SectionTitle>
            {blocks.length === 0 ? (
              <p className="text-sm text-muted">Блоков пока нет — добавьте первый.</p>
            ) : null}
            {blocks.map((block, index) =>
              block.type === 'LOGO' ? (
                <section
                  key={block.type}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-paper p-5"
                >
                  <div>
                    <h3 className="text-base font-semibold">{BLOCK_LABELS.LOGO}</h3>
                    <p className="text-xs text-muted">
                      Логотип загружается в шапке выше и проходит модерацию.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      setBlocks((current) => current.filter((item) => item.type !== 'LOGO'))
                    }
                    className="rounded-card border border-line px-2 py-1 text-sm text-signal-strong disabled:opacity-40"
                  >
                    Удалить
                  </button>
                </section>
              ) : (
                <SpaceBlockEditor
                  key={block.type}
                  block={block}
                  index={index}
                  total={blocks.length}
                  disabled={busy}
                  onChange={(patch) => patchBlock(block.type, patch)}
                  onMove={(direction) =>
                    setBlocks((current) => moveBlock(current, index, direction))
                  }
                  onRemove={() =>
                    setBlocks((current) => current.filter((item) => item.type !== block.type))
                  }
                />
              ),
            )}
          </section>

          <section className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Тип нового блока"
              value={newType}
              onChange={(event) => setNewType(event.target.value as ShopBlockType | '')}
              className="rounded-card border border-line bg-white px-3 py-2 text-sm"
            >
              <option value="">Добавить блок…</option>
              {types.map((type) => (
                <option key={type} value={type}>
                  {BLOCK_LABELS[type]}
                </option>
              ))}
            </select>
            <Button variant="outline" size="sm" disabled={newType === ''} onClick={addBlock}>
              Добавить
            </Button>
          </section>

          {contrastWarning ? (
            <div
              role="alert"
              className="space-y-2 rounded-card border border-line bg-card p-4 text-sm"
            >
              <p>{contrastWarning}</p>
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => void saveDraft(true)}
              >
                Сохранить всё равно
              </Button>
            </div>
          ) : null}

          {error ? <ErrorBox error={error} /> : null}

          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => void saveDraft()}>
              {save.isPending ? 'Сохраняем…' : 'Сохранить черновик'}
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => void publishBlocks()}>
              {publish.isPending ? 'Публикуем…' : 'Опубликовать блоки'}
            </Button>
            <Button variant="outline" onClick={() => setShowPreview((value) => !value)}>
              {showPreview ? 'Скрыть превью' : 'Превью'}
            </Button>
          </div>
        </>
      ) : (
        <p className="text-sm text-muted">Роль не даёт права редактировать витрину бренда.</p>
      )}

      {showPreview ? (
        preview.isPending ? (
          <PageLoading />
        ) : preview.error ? (
          <ErrorBox error={preview.error} />
        ) : preview.data ? (
          <SpacePreview
            shop={preview.data.shop}
            blocks={preview.data.blocks}
            brand={preview.data.brand}
            warnings={preview.data.warnings}
          />
        ) : null
      ) : null}

      <p className="text-sm">
        <Link to={brandPath(data.shop.slug)} className="text-ink underline underline-offset-4">
          Открыть витрину →
        </Link>
      </p>
    </section>
  );
}
