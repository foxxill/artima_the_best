import type {
  ApplicationChecklistCriterion,
  ApplicationDecisionAction,
  ApplicationRiskFlag,
} from '../../api/types';

/** Критерии чек-листа заявки (PRODUCT_MAP §4.1): подписи и признак блокирующего. */
export const CHECKLIST_CRITERIA: readonly {
  readonly code: ApplicationChecklistCriterion;
  readonly label: string;
  readonly blocking: boolean;
}[] = [
  { code: 'identity', label: 'Идентичность и контакты', blocking: true },
  { code: 'authorship', label: 'Авторство и происхождение', blocking: true },
  { code: 'imageRights', label: 'Права на изображения', blocking: true },
  { code: 'quality', label: 'Качество исполнения по фото', blocking: true },
  { code: 'assortment', label: 'Целостность ассортимента', blocking: true },
  { code: 'categories', label: 'Соответствие категориям', blocking: true },
  { code: 'fulfillment', label: 'Способность исполнять заказы', blocking: true },
  { code: 'visualQuality', label: 'Качество визуального материала (не блокирует)', blocking: false },
];

/** Риск-флаги заявки: подписи для очереди и карточки. */
export const RISK_FLAG_LABEL: Readonly<Record<ApplicationRiskFlag, string>> = {
  RISK_CATEGORY: 'риск-категория',
  REAPPLY: 'повторная подача',
};

export interface DecisionTemplate {
  readonly code: string;
  readonly title: string;
  readonly text: string;
}

/**
 * Шаблоны публичного сообщения по действиям (ADF-02): куратор выбирает шаблон,
 * текст подставляется в поле и остаётся редактируемым.
 */
export const DECISION_TEMPLATES: Readonly<
  Record<ApplicationDecisionAction, readonly DecisionTemplate[]>
> = {
  APPROVE: [
    {
      code: 'approve-standard',
      title: 'Стандартное одобрение',
      text: 'Заявка одобрена. Добро пожаловать в ARTIMA! Следующий шаг — онбординг в кабинете бренда.',
    },
  ],
  REQUEST_CHANGES: [
    {
      code: 'changes-production',
      title: 'Уточнить производство',
      text: 'Опишите, пожалуйста, подробнее, где и как производится ассортимент, и приложите фото мастерской.',
    },
    {
      code: 'changes-portfolio',
      title: 'Дополнить портфолио',
      text: 'Добавьте, пожалуйста, больше работ в портфолио: нам важно увидеть разнообразие ассортимента и техник.',
    },
    {
      code: 'changes-rights',
      title: 'Подтвердить права на фото',
      text: 'Подтвердите, пожалуйста, права на изображения работ: кто автор фотографий и есть ли разрешение на публикацию.',
    },
  ],
  REJECT: [
    {
      code: 'reject-assortment',
      title: 'Ассортимент не подходит',
      text: 'К сожалению, ассортимент не подходит площадке сейчас. Что можно улучшить: добавить авторские работы и сузить фокус на одной категории.',
    },
    {
      code: 'reject-quality',
      title: 'Качество ниже требований',
      text: 'К сожалению, качество исполнения по фото ниже требований площадки. Что можно улучшить: показать работы крупным планом при хорошем свете.',
    },
    {
      code: 'reject-authorship',
      title: 'Сомнения в авторстве',
      text: 'К сожалению, у нас остались сомнения в авторстве работ. Что можно улучшить: рассказать о процессе создания и подтвердить происхождение работ.',
    },
  ],
  WAITLIST: [
    {
      code: 'waitlist-category',
      title: 'Категория пока закрыта',
      text: 'Мы отложили заявку до открытия категории или региона. Напишем, как только сможем вернуться к рассмотрению.',
    },
  ],
};
