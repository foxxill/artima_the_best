import { describe, expect, it } from 'vitest';
import {
  placeholderNames,
  renderNotification,
  type NotificationTemplateRecord,
} from './notification-template.entity.js';

const template: NotificationTemplateRecord = {
  id: 'tpl-1',
  code: 'auth.welcome',
  channel: 'EMAIL',
  version: 1,
  subject: 'Добро пожаловать, {{displayName}}',
  body: 'Кабинет: {{webUrl}}{{link}}\n\n— ARTIMA',
  variables: ['displayName', 'webUrl', 'link'],
  isActive: true,
};

describe('renderNotification', () => {
  it('подставляет все объявленные переменные', () => {
    const rendered = renderNotification(template, {
      displayName: 'Анна',
      webUrl: 'https://artima.example',
      link: '/account',
    });

    expect(rendered.subject).toBe('Добро пожаловать, Анна');
    expect(rendered.text).toContain('https://artima.example/account');
    expect(rendered.text).not.toContain('{{');
  });

  it('допускает пробелы внутри плейсхолдера', () => {
    const rendered = renderNotification(
      { ...template, subject: 'Привет, {{ displayName }}', body: '{{link}}' },
      { displayName: 'Анна', webUrl: 'https://artima.example', link: '/account' },
    );

    expect(rendered.subject).toBe('Привет, Анна');
  });

  it('падает, если переменной нет в данных', () => {
    expect(() =>
      renderNotification(template, { displayName: 'Анна', webUrl: 'https://artima.example' }),
    ).toThrow('TEMPLATE_VARIABLE_MISSING: link');
  });

  it('падает, если в шаблоне плейсхолдер не объявлен', () => {
    const broken: NotificationTemplateRecord = {
      ...template,
      body: 'Код: {{ promoCode }}',
      variables: ['displayName', 'webUrl', 'link'],
    };

    expect(() =>
      renderNotification(broken, { displayName: 'Анна', webUrl: 'https://x', link: '/account' }),
    ).toThrow('TEMPLATE_VARIABLE_UNDECLARED: promoCode');
  });

  it('игнорирует лишние ключи данных', () => {
    const rendered = renderNotification(template, {
      displayName: 'Анна',
      webUrl: 'https://artima.example',
      link: '/account',
      orderId: 'ignored',
    });

    expect(rendered.subject).toBe('Добро пожаловать, Анна');
  });

  it('находит все плейсхолдеры текста', () => {
    expect(placeholderNames('{{a}} и {{ b }}')).toEqual(['a', 'b']);
  });
});
