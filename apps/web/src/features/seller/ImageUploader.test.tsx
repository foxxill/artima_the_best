import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/client';
import { deleteMedia, type UploadedImage } from '../../api/media';
import { ImageUploader } from './ImageUploader';

vi.mock('../../api/media', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/media')>();
  return {
    ...actual,
    deleteMedia: vi.fn(),
    uploadImage: vi.fn(),
  };
});

const deleteMediaMock = vi.mocked(deleteMedia);

const image: UploadedImage = {
  mediaId: 'm1',
  url: 'https://media.test/m1.webp',
  thumbUrl: 'https://media.test/m1-thumb.webp',
  width: 640,
  height: 480,
};

describe('ImageUploader', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('удаляет файл через API и убирает фото из галереи', async () => {
    deleteMediaMock.mockResolvedValue(undefined);
    const onChange = vi.fn();
    render(<ImageUploader images={[image]} onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Удалить фото' }));

    await waitFor(() => expect(deleteMediaMock).toHaveBeenCalledWith('m1'));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith([]));
  });

  it('при 409 MEDIA_IN_USE убирает фото из формы и откладывает удаление файла', async () => {
    deleteMediaMock.mockRejectedValue(new ApiError(409, 'MEDIA_IN_USE', 'Файл используется'));
    const onChange = vi.fn();
    const onDeferredDelete = vi.fn();
    render(
      <ImageUploader images={[image]} onChange={onChange} onDeferredDelete={onDeferredDelete} />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Удалить фото' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'удалится после сохранения товара',
    );
    await waitFor(() => expect(onChange).toHaveBeenCalledWith([]));
    expect(onDeferredDelete).toHaveBeenCalledWith(image);
  });

  it('при сетевой ошибке убирает фото и сообщает о фоновой очистке', async () => {
    deleteMediaMock.mockRejectedValue(new ApiError(0, 'NETWORK_ERROR', 'Сервер недоступен'));
    const onChange = vi.fn();
    render(<ImageUploader images={[image]} onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Удалить фото' }));

    expect(await screen.findByRole('status')).toHaveTextContent('фоновая очистка');
    await waitFor(() => expect(onChange).toHaveBeenCalledWith([]));
  });
});
