import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/client';
import { uploadReferenceImage } from '../../api/media';
import { searchByImage } from '../../api/search';
import { VisualSearchPanel } from './VisualSearchPanel';

vi.mock('../../api/media', () => ({ uploadReferenceImage: vi.fn() }));
vi.mock('../../api/search', () => ({ searchByImage: vi.fn() }));

const uploadMock = vi.mocked(uploadReferenceImage);
const searchMock = vi.mocked(searchByImage);

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{`${location.pathname}${location.search}`}</div>;
}

function renderPanel() {
  return render(
    <MemoryRouter initialEntries={['/search']}>
      <VisualSearchPanel />
      <LocationProbe />
    </MemoryRouter>,
  );
}

function pickFile(name = 'vaza.png'): File {
  return new File(['image-bytes'], name, { type: 'image/png' });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('VisualSearchPanel', () => {
  it('загружает фото как приватный референс и уводит на выдачу', async () => {
    uploadMock.mockResolvedValue('media-1');
    searchMock.mockResolvedValue({
      refId: 'ref-1',
      status: 'READY',
      features: [],
      items: [],
      degraded: false,
      expiresAt: '2026-02-01T00:00:00.000Z',
    });

    renderPanel();
    const file = pickFile();
    fireEvent.change(screen.getByLabelText('Фото для поиска'), { target: { files: [file] } });

    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('/search?image=ref-1'),
    );
    expect(uploadMock).toHaveBeenCalledWith(file);
    expect(searchMock).toHaveBeenCalledWith({ mediaId: 'media-1' });
  });

  it('показывает нейтральный отказ API вместо падения', async () => {
    uploadMock.mockResolvedValue('media-1');
    searchMock.mockRejectedValue(
      new ApiError(422, 'IMAGE_REJECTED', 'Не удалось обработать изображение. Попробуйте другое фото.'),
    );

    renderPanel();
    fireEvent.change(screen.getByLabelText('Фото для поиска'), {
      target: { files: [pickFile('broken.png')] },
    });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Не удалось обработать изображение. Попробуйте другое фото.',
    );
    expect(screen.getByTestId('location')).toHaveTextContent('/search');
  });
});
