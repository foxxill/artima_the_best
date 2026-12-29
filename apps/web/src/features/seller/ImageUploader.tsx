import { useRef, useState } from 'react';
import { ApiError } from '../../api/client';
import {
  ALLOWED_IMAGE_TYPES,
  MAX_PRODUCT_IMAGES,
  deleteMedia,
  uploadImage,
  type UploadedImage,
} from '../../api/media';

interface ImageUploaderProps {
  readonly images: readonly UploadedImage[];
  readonly disabled?: boolean;
  readonly onChange: (images: UploadedImage[]) => void;
  /**
   * Файл уже привязан к сохранённому товару (`409 MEDIA_IN_USE`): из формы фото
   * убирается, а удалить файл можно только после сохранения — родитель повторяет
   * `DELETE` после успешного PATCH.
   */
  readonly onDeferredDelete?: (image: UploadedImage) => void;
}

/**
 * Загрузка фото товара: файл уходит напрямую в S3/MinIO по presigned URL,
 * API получает только `mediaId`. Порядок задаёт галерею, первый файл — обложка.
 * При удалении фото файл удаляется через `DELETE /media/:id`.
 */
export function ImageUploader({
  images,
  disabled = false,
  onChange,
  onDeferredDelete,
}: ImageUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const remove = async (image: UploadedImage) => {
    setError(null);
    setNotice(null);
    setRemovingId(image.mediaId);
    try {
      await deleteMedia(image.mediaId);
    } catch (removeError) {
      if (removeError instanceof ApiError && removeError.code === 'MEDIA_IN_USE') {
        onDeferredDelete?.(image);
        setNotice('Фото убрано из галереи — файл удалится после сохранения товара');
      } else {
        // Файл не удалился сразу — его добьёт фоновая очистка осиротевших медиа.
        setNotice('Не удалось удалить файл — его удалит фоновая очистка');
      }
    } finally {
      setRemovingId(null);
    }
    onChange(images.filter((item) => item.mediaId !== image.mediaId));
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) {
      return;
    }

    const selected = [...files];
    const room = MAX_PRODUCT_IMAGES - images.length;
    if (selected.length > room) {
      setError(`Фотографий не больше ${MAX_PRODUCT_IMAGES}`);
      return;
    }

    setError(null);
    setUploading(selected.length);

    let next = [...images];
    try {
      for (const file of selected) {
        const uploaded = await uploadImage(file);
        next = [...next, uploaded];
        onChange(next);
        setUploading((count) => count - 1);
      }
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Не удалось загрузить фото');
    } finally {
      setUploading(0);
      if (inputRef.current) {
        inputRef.current.value = '';
      }
    }
  };

  const move = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= images.length) {
      return;
    }
    const next = [...images];
    const [item] = next.splice(index, 1);
    if (!item) {
      return;
    }
    next.splice(target, 0, item);
    onChange(next);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={inputRef}
          id="product-images"
          type="file"
          multiple
          accept={ALLOWED_IMAGE_TYPES.join(',')}
          className="hidden"
          disabled={disabled || uploading > 0}
          onChange={(event) => {
            void handleFiles(event.currentTarget.files);
          }}
        />
        <label
          htmlFor="product-images"
          className={`rounded-card border border-line px-3 py-2 text-sm ${
            disabled || uploading > 0
              ? 'cursor-not-allowed opacity-50'
              : 'cursor-pointer hover:bg-line/30'
          }`}
        >
          + Загрузить фото
        </label>
        <span className="text-xs text-muted">
          {images.length}/{MAX_PRODUCT_IMAGES}
          {uploading > 0 ? ` · загружаем ${uploading}…` : ''}
        </span>
      </div>

      {error ? (
        <p role="alert" className="text-sm font-medium text-signal-strong">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="text-sm text-muted">
          {notice}
        </p>
      ) : null}

      {images.length > 0 ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {images.map((image, index) => (
            <li
              key={image.mediaId}
              className="relative overflow-hidden rounded-card border border-line bg-paper"
            >
              <img
                src={image.thumbUrl}
                alt={`Фото ${index + 1}`}
                width={320}
                height={320}
                decoding="async"
                className="aspect-square w-full object-cover"
                loading="lazy"
              />
              {index === 0 ? (
                <span className="absolute left-1 top-1 rounded bg-ink/80 px-1.5 py-0.5 text-[10px] text-paper">
                  обложка
                </span>
              ) : null}
              <div className="absolute right-1 top-1 flex gap-1">
                <button
                  type="button"
                  aria-label="Левее"
                  disabled={index === 0 || disabled}
                  onClick={() => move(index, -1)}
                  className="rounded bg-paper/90 px-1.5 text-xs disabled:opacity-40"
                >
                  ←
                </button>
                <button
                  type="button"
                  aria-label="Правее"
                  disabled={index === images.length - 1 || disabled}
                  onClick={() => move(index, 1)}
                  className="rounded bg-paper/90 px-1.5 text-xs disabled:opacity-40"
                >
                  →
                </button>
              </div>
              <button
                type="button"
                aria-label="Удалить фото"
                disabled={disabled || removingId === image.mediaId}
                onClick={() => void remove(image)}
                className="absolute bottom-1 right-1 rounded bg-paper/90 px-1.5 text-xs text-signal-strong disabled:opacity-40"
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
