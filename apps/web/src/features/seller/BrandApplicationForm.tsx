import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/client';
import type { ApplicationPayload, BrandApplication } from '../../api/types';
import { Button } from '../../ui/Button';
import { ErrorBox } from '../../ui/PageState';
import {
  AuthorshipStep,
  BrandStep,
  CategoriesStep,
  ContactStep,
  ExtraStep,
  LegalStep,
  LogisticsStep,
  PoliciesStep,
  PortfolioStep,
  ProductionStep,
  type StepProps,
} from './ApplicationSteps';
import { APPLICATION_STEPS, initialPayload, stepForMissing } from './applicationPayload';
import { useSaveApplicationDraft, useSubmitBrandApplication } from './queries';

/** Автосохранение черновика: пауза после последней правки. */
const AUTOSAVE_DELAY_MS = 1500;

/**
 * Заявка бренда v2 (этап 3.1, STF-01): многошаговый мастер с автосохранением.
 * Черновик уходит на `PUT /shops/me/application/draft`, подача — `POST …/submit`;
 * `422 APPLICATION_INCOMPLETE` подсвечивает поля и открывает нужный шаг.
 */
export function BrandApplicationForm({
  application,
}: {
  readonly application: BrandApplication | null;
}) {
  const [payload, setPayload] = useState<ApplicationPayload>(() => initialPayload(application));
  const [step, setStep] = useState(0);
  const [error, setError] = useState<unknown>(null);
  const [missing, setMissing] = useState<readonly string[]>([]);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [thumbs, setThumbs] = useState<Readonly<Record<string, string>>>({});
  const { mutate: saveDraft, isPending: saving } = useSaveApplicationDraft();
  const submit = useSubmitBrandApplication();
  const firstRender = useRef(true);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const timer = setTimeout(() => {
      saveDraft(payload, {
        onSuccess: () => setSavedAt(new Date().toLocaleTimeString('ru-RU')),
      });
    }, AUTOSAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [payload, saveDraft]);

  const update: StepProps['update'] = (key, value) =>
    setPayload((current) => ({ ...current, [key]: value }));

  const stepProps: StepProps = {
    payload,
    update,
    missing,
    thumbs,
    onThumb: (mediaId, url) => setThumbs((current) => ({ ...current, [mediaId]: url })),
  };

  const onSubmit = async () => {
    setError(null);
    setMissing([]);
    try {
      await submit.mutateAsync(payload);
    } catch (submitError) {
      if (submitError instanceof ApiError && submitError.code === 'APPLICATION_INCOMPLETE') {
        const paths = (submitError.details as { missing?: string[] } | undefined)?.missing ?? [];
        setMissing(paths);
        const first = paths[0];
        if (first) {
          setStep(stepForMissing(first));
        }
      }
      setError(submitError);
    }
  };

  const current = APPLICATION_STEPS[step] ?? APPLICATION_STEPS[0];
  const isLast = step === APPLICATION_STEPS.length - 1;

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void onSubmit();
      }}
      className="space-y-4 rounded-card border border-line bg-paper p-6"
      noValidate
    >
      <div>
        <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
          Заявка бренда
        </h2>
        <p className="mt-1 text-sm text-muted">
          Шаг {step + 1} из {APPLICATION_STEPS.length}: {current?.title}. Черновик сохраняется
          автоматически.
        </p>
      </div>

      <ol className="flex flex-wrap gap-2 text-xs">
        {APPLICATION_STEPS.map((item, index) => (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => setStep(index)}
              aria-current={index === step ? 'step' : undefined}
              className={`rounded-full border px-2.5 py-0.5 ${
                index === step ? 'border-ink bg-ink text-paper' : 'border-line text-muted'
              }`}
            >
              {index + 1}. {item.title}
            </button>
          </li>
        ))}
      </ol>

      <div className="space-y-4">
        {step === 0 ? <ContactStep {...stepProps} /> : null}
        {step === 1 ? <BrandStep {...stepProps} /> : null}
        {step === 2 ? <LegalStep {...stepProps} /> : null}
        {step === 3 ? <CategoriesStep {...stepProps} /> : null}
        {step === 4 ? <PortfolioStep {...stepProps} /> : null}
        {step === 5 ? <AuthorshipStep {...stepProps} /> : null}
        {step === 6 ? <ProductionStep {...stepProps} /> : null}
        {step === 7 ? <LogisticsStep {...stepProps} /> : null}
        {step === 8 ? <PoliciesStep {...stepProps} /> : null}
        {step === 9 ? <ExtraStep {...stepProps} /> : null}
      </div>

      {error ? <ErrorBox error={error} /> : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          disabled={step === 0}
          onClick={() => setStep((value) => Math.max(0, value - 1))}
        >
          Назад
        </Button>
        {isLast ? (
          <Button type="submit" disabled={submit.isPending}>
            {submit.isPending ? 'Отправляем…' : 'Отправить заявку'}
          </Button>
        ) : (
          <Button
            type="button"
            onClick={() => setStep((value) => Math.min(APPLICATION_STEPS.length - 1, value + 1))}
          >
            Далее
          </Button>
        )}
        <span role="status" className="text-xs text-muted">
          {saving ? 'Сохраняем черновик…' : savedAt ? `Черновик сохранён в ${savedAt}` : ''}
        </span>
      </div>
    </form>
  );
}
