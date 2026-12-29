import { useRef, useState } from 'react';
import { ALLOWED_IMAGE_TYPES, uploadImage, type UploadedImage } from '../../api/media';

interface ImageFieldProps {
  readonly id: string;
  readonly label: string;
  /** Текущий URL на витрине: показывается, пока не загружен новый файл. */
  readonly currentUrl: string | null;
  readonly value: UploadedImage | null;
  readonly disabled?: boolean;
  readonly onChange: (image: UploadedImage | null) => void;
}

/** Загрузка одного файла (логотип, обложка): presigned PUT в хранилище, API получает `mediaId`. */
export function ImageField({
  id,
  label,
  currentUrl,
  value,
  disabled = false,
  onChange,
}: ImageFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const preview = value?.thumbUrl ?? currentUrl;

  const handleFile = async (file: File | undefined) => {
    if (!file) {
      return;
    }
    setError(null);
    setUploading(true);
    try {
      onChange(await uploadImage(file));
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Не удалось загрузить файл');
    } finally {
      setUploading(false);
      if (inputRef.current) {
        inputRef.current.value = '';
      }
    }
  };

  return (
    <div className="space-y-2 text-sm">
      <span className="block">{label}</span>
      <div className="flex flex-wrap items-center gap-3">
        <div className="h-16 w-16 shrink-0 overflow-hidden rounded-card border border-line bg-line/30">
          {preview ? (
            <img
              src={preview}
              alt={label}
              width={64}
              height={64}
              decoding="async"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-[10px] text-muted">нет</div>
          )}
        </div>
        <input
          ref={inputRef}
          id={id}
          type="file"
          accept={ALLOWED_IMAGE_TYPES.join(',')}
          className="hidden"
          disabled={disabled || uploading}
          onChange={(event) => void handleFile(event.currentTarget.files?.[0])}
        />
        <label
          htmlFor={id}
          className={`rounded-card border border-line px-3 py-1.5 ${
            disabled || uploading
              ? 'cursor-not-allowed opacity-50'
              : 'cursor-pointer hover:bg-line/30'
          }`}
        >
          {uploading ? 'Загружаем…' : value || currentUrl ? 'Заменить файл' : 'Загрузить файл'}
        </label>
        {value ? (
          <button
            type="button"
            className="text-xs text-muted underline underline-offset-4 hover:text-ink"
            onClick={() => onChange(null)}
          >
            Отменить
          </button>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="text-sm text-signal-strong">
          {error}
        </p>
      ) : null}
    </div>
  );
}
