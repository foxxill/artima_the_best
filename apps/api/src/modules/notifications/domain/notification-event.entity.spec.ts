import { describe, expect, it } from 'vitest';
import {
  defaultChannelPreference,
  isKnownEventType,
  isMarketingEventType,
  isTransactionalEventType,
  resolveChannelPreferences,
  TRANSACTIONAL_EVENT_TYPES,
} from './notification-event.entity.js';

describe('notification-event.entity', () => {
  it('различает транзакционные и маркетинговые типы', () => {
    expect(isTransactionalEventType('auth.welcome')).toBe(true);
    expect(isMarketingEventType('marketing.digest')).toBe(true);
    expect(isKnownEventType('order.paid')).toBe(false);
  });

  it('транзакционные типы по умолчанию включены, маркетинг — нет', () => {
    expect(defaultChannelPreference('auth.welcome')).toBe(true);
    expect(defaultChannelPreference('marketing.digest')).toBe(false);
  });

  it('без строк настроек отдаёт дефолты по всем известным типам', () => {
    expect(resolveChannelPreferences([])).toEqual({
      'auth.welcome': true,
      'marketing.digest': false,
    });
  });

  it('накладывает строки пользователя поверх дефолтов', () => {
    expect(
      resolveChannelPreferences([
        { type: 'marketing.digest', channel: 'EMAIL', enabled: true },
      ]),
    ).toEqual({ 'auth.welcome': true, 'marketing.digest': true });
  });

  it('транзакционный тип остаётся включённым даже при строке false', () => {
    expect(
      resolveChannelPreferences([{ type: 'auth.welcome', channel: 'EMAIL', enabled: false }]),
    ).toEqual({ 'auth.welcome': true, 'marketing.digest': false });
  });

  it('игнорирует неизвестные типы и чужие каналы', () => {
    expect(
      resolveChannelPreferences([
        { type: 'order.paid', channel: 'EMAIL', enabled: false },
        { type: 'marketing.digest', channel: 'IN_APP', enabled: true },
      ]),
    ).toEqual({ 'auth.welcome': true, 'marketing.digest': false });
  });

  it('в списке транзакционных есть код приветствия', () => {
    expect(TRANSACTIONAL_EVENT_TYPES).toContain('auth.welcome');
  });
});
