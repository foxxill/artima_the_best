import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/client';
import {
  getShopAccess,
  getSpace,
  getSpacePreview,
  publishSpace,
  saveSpace,
} from '../../api/studio';
import type {
  Shop,
  ShopAccessView,
  ShopBlockView,
  SpaceEditorView,
  SpacePreviewView,
} from '../../api/types';
import { StudioSpaceEditorPage } from './StudioSpaceEditorPage';

vi.mock('../../api/studio', () => ({
  getSpace: vi.fn(),
  saveSpace: vi.fn(),
  publishSpace: vi.fn(),
  getSpacePreview: vi.fn(),
  getShopAccess: vi.fn(),
}));

vi.mock('../../api/media', () => ({
  uploadImage: vi.fn(),
  ALLOWED_IMAGE_TYPES: ['image/png'],
}));

const spaceMock = vi.mocked(getSpace);
const saveMock = vi.mocked(saveSpace);
const publishMock = vi.mocked(publishSpace);
const previewMock = vi.mocked(getSpacePreview);
const accessMock = vi.mocked(getShopAccess);

function shop(overrides: Partial<Shop> = {}): Shop {
  const now = new Date().toISOString();
  return {
    id: 'shop-1',
    ownerUserId: 'owner-1',
    slug: 'anna',
    name: 'Мастерская Анны',
    description: null,
    story: null,
    specialization: null,
    productionInfo: null,
    productionTerms: null,
    websiteUrl: null,
    coverUrl: null,
    logoMediaId: null,
    coverMediaId: null,
    socialLinks: [],
    city: 'Москва',
    logoUrl: null,
    contactPhone: null,
    pickupAddress: null,
    returnPolicy: null,
    status: 'ACTIVE',
    isHidden: false,
    vacationFrom: null,
    vacationTo: null,
    vacationMode: null,
    vacationMessage: null,
    closeRequestedAt: null,
    closedAt: null,
    shippingPriceMinor: 0,
    pickupAvailable: true,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function block(overrides: Partial<ShopBlockView> = {}): ShopBlockView {
  return {
    id: 'block-1',
    type: 'STORY',
    position: 0,
    title: 'История',
    body: 'Текст истории',
    media: [],
    content: null,
    isPublished: true,
    ...overrides,
  };
}

function editorView(overrides: Partial<SpaceEditorView> = {}): SpaceEditorView {
  return {
    shop: shop(),
    blocks: [block()],
    revisions: [],
    warnings: [],
    ...overrides,
  };
}

function access(): ShopAccessView {
  return {
    shopId: 'shop-1',
    role: 'SHOP_OWNER',
    roleLabel: 'Владелец',
    permissions: {
      BRAND_SPACE: 'FULL',
      CATALOG: 'FULL',
      ORDERS: 'FULL',
      RETURNS: 'FULL',
      PAYOUTS: 'FULL',
      REQUISITES: 'FULL',
      ANALYTICS: 'FULL',
      TEAM: 'FULL',
      AGREEMENT: 'FULL',
    },
  };
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <StudioSpaceEditorPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('StudioSpaceEditorPage', () => {
  beforeEach(() => {
    spaceMock.mockReset();
    saveMock.mockReset();
    publishMock.mockReset();
    previewMock.mockReset();
    accessMock.mockReset();
    accessMock.mockResolvedValue(access());
  });

  it('сохраняет черновик с отредактированным блоком', async () => {
    spaceMock.mockResolvedValue(editorView());
    saveMock.mockResolvedValue(editorView());
    renderPage();

    const title = await screen.findByLabelText('Заголовок блока');
    fireEvent.change(title, { target: { value: 'Новая история' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить черновик' }));

    await waitFor(() =>
      expect(saveMock).toHaveBeenCalledWith({
        blocks: [
          {
            type: 'STORY',
            title: 'Новая история',
            body: 'Текст истории',
            mediaIds: [],
            content: null,
          },
        ],
      }),
    );
  });

  it('изменение названия уходит на модерацию вместе с блоками', async () => {
    spaceMock.mockResolvedValue(editorView());
    saveMock.mockResolvedValue(editorView());
    renderPage();

    fireEvent.change(await screen.findByLabelText(/Название бренда/), {
      target: { value: 'Новое имя' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить черновик' }));

    await waitFor(() =>
      expect(saveMock).toHaveBeenCalledWith(expect.objectContaining({ name: 'Новое имя' })),
    );
  });

  it('низкий контраст обложки — предупреждение с повтором «Сохранить всё равно»', async () => {
    spaceMock.mockResolvedValue(editorView());
    saveMock
      .mockRejectedValueOnce(
        new ApiError(422, 'CONTRAST_TOO_LOW', 'Контраст текста на обложке 1.6:1 — ниже 4.5:1'),
      )
      .mockResolvedValueOnce(editorView());
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Сохранить черновик' }));

    expect(await screen.findByText(/Контраст текста на обложке/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить всё равно' }));

    await waitFor(() =>
      expect(saveMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ acceptContrastWarning: true }),
      ),
    );
  });

  it('публикация блоков вызывает POST /studio/space/publish', async () => {
    spaceMock.mockResolvedValue(editorView());
    publishMock.mockResolvedValue(editorView());
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Опубликовать блоки' }));

    await waitFor(() => expect(publishMock).toHaveBeenCalledTimes(1));
  });

  it('превью показывает предупреждения доступности и переключает вид', async () => {
    spaceMock.mockResolvedValue(editorView());
    const preview: SpacePreviewView = {
      shop: shop(),
      blocks: [block()],
      brand: { verified: true, country: 'Россия', seller: null },
      warnings: [
        {
          code: 'CONTRAST_TOO_LOW',
          blockType: 'COVER',
          message: 'Контраст текста на обложке 1.60:1 — ниже 4.5:1',
        },
      ],
    };
    previewMock.mockResolvedValue(preview);
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Превью' }));

    expect(await screen.findByText(/Контраст текста на обложке 1.60:1/)).toBeInTheDocument();
    expect(screen.getByTestId('space-preview-frame')).toHaveClass('max-w-full');

    fireEvent.click(screen.getByRole('button', { name: 'Mobile' }));
    expect(screen.getByTestId('space-preview-frame')).toHaveClass('max-w-sm');
  });

  it('показывает правки, ожидающие модерации', async () => {
    spaceMock.mockResolvedValue(
      editorView({
        revisions: [
          {
            id: 'rev-1',
            shopId: 'shop-1',
            blockId: null,
            kind: 'NAME',
            payload: { name: 'Новое имя' },
            status: 'PENDING',
            reason: null,
            reviewedByUserId: null,
            reviewedAt: null,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ],
      }),
    );
    renderPage();

    expect(await screen.findByText('На модерации')).toBeInTheDocument();
    expect(screen.getByText('Название: Новое имя')).toBeInTheDocument();
  });
});
