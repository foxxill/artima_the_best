import { useSession } from '../../app/session';
import { SectionPage, type SectionContent } from './SectionPage';
import { SECTIONS } from './sections';

/**
 * Маршруты информационных разделов этапа 4.1. Каждая страница — один `SectionPage`
 * с текстом из `sections.ts`: ссылки из sitemap открываются осмысленно, а будущие
 * части раздела честно перечислены в сноске.
 */
export function AboutPage() {
  return <SectionPage content={SECTIONS.about} />;
}

export function HowWeCuratePage() {
  return <SectionPage content={SECTIONS.howWeCurate} />;
}

export function AiPage() {
  return <SectionPage content={SECTIONS.ai} />;
}

export function ForBrandsPage() {
  return <SectionPage content={SECTIONS.forBrands} />;
}

export function ForBrandsTermsPage() {
  return <SectionPage content={SECTIONS.forBrandsTerms} />;
}

export function NewBrandsPage() {
  return <SectionPage content={SECTIONS.newBrands} />;
}

export function HelpPage() {
  return <SectionPage content={SECTIONS.help} />;
}

export function LegalPage() {
  return <SectionPage content={SECTIONS.legal} />;
}

export function ReportPage() {
  return <SectionPage content={SECTIONS.report} />;
}

export function ReportIpPage() {
  return <SectionPage content={SECTIONS.reportIp} />;
}

export function TrackPage() {
  return <SectionPage content={SECTIONS.track} />;
}

/** Заявка бренда (`PUB-25`, этап 4.1): сам мастер живёт в кабинете бренда (этап 3.1). */
export function ForBrandsApplyPage() {
  const session = useSession();
  const signedIn = Boolean(session.data);
  const content = {
    title: 'Заявка бренда',
    lead: 'Заявка подаётся из кабинета бренда: мастер из 10 шагов сохраняет черновик и показывает, чего не хватает до отправки.',
    points: [
      'Зарегистрируйтесь по email и создайте бренд в кабинете.',
      'Заполните шаги заявки: контакты, бренд, юридические данные, категории, портфолио, производство, логистика, возвраты.',
      'Отправьте заявку — куратор рассмотрит её и ответит в этом же кабинете.',
      'Статус заявки открывается и по ссылке из письма — вход не нужен.',
    ],
    links: [
      {
        label: signedIn ? 'Открыть кабинет бренда →' : 'Зарегистрироваться →',
        to: signedIn ? '/seller' : '/register',
      },
      { label: 'Условия для брендов →', to: '/for-brands/terms' },
    ],
    note: 'Публичной формы заявки без регистрации не будет: мастер заявки живёт в кабинете бренда.',
  } as const satisfies SectionContent;
  return <SectionPage content={content} />;
}