import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { COOKIE_CONSENT_KEY, CookieConsent, readCookieConsent } from './CookieConsent';

function renderBanner() {
  return render(
    <MemoryRouter>
      <CookieConsent />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
});

describe('CookieConsent', () => {
  it('без выбора показывает баннер с ссылкой на политику cookies', () => {
    renderBanner();

    expect(screen.getByRole('region', { name: 'Согласие на cookies' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'политика cookies' })).toHaveAttribute(
      'href',
      '/legal/cookies',
    );
  });

  it('«Принять все» сохраняет согласие на аналитику и скрывает баннер', async () => {
    const user = userEvent.setup();
    renderBanner();

    await user.click(screen.getByRole('button', { name: 'Принять все' }));

    expect(screen.queryByRole('region', { name: 'Согласие на cookies' })).not.toBeInTheDocument();
    expect(readCookieConsent()).toMatchObject({ necessary: true, analytics: true });
  });

  it('«Только необходимые» выключает аналитику', async () => {
    const user = userEvent.setup();
    renderBanner();

    await user.click(screen.getByRole('button', { name: 'Только необходимые' }));

    expect(readCookieConsent()).toMatchObject({ analytics: false });
    expect(window.localStorage.getItem(COOKIE_CONSENT_KEY)).toContain('"analytics":false');
  });

  it('«Настроить» раскрывает переключатель категорий и сохраняет выбор', async () => {
    const user = userEvent.setup();
    renderBanner();

    await user.click(screen.getByRole('button', { name: 'Настроить' }));
    const analytics = screen.getByLabelText('Аналитика посещений');
    expect(analytics).not.toBeChecked();

    await user.click(analytics);
    await user.click(screen.getByRole('button', { name: 'Сохранить выбор' }));

    expect(readCookieConsent()).toMatchObject({ analytics: true });
  });

  it('с сохранённым выбором баннер не показывается', () => {
    window.localStorage.setItem(
      COOKIE_CONSENT_KEY,
      JSON.stringify({ necessary: true, analytics: false, decidedAt: '2026-01-01T00:00:00.000Z' }),
    );

    renderBanner();

    expect(screen.queryByRole('region', { name: 'Согласие на cookies' })).not.toBeInTheDocument();
  });
});