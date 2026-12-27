import type { AppConfig } from '../../../shared/kernel/config/index.js';
import type { MailSender } from '../domain/ports/mail-sender.port.js';
import { FileMailSender } from './file-mail-sender.js';

/**
 * Выбор транспорта писем по конфигу. Пока реализация одна — файловая (`ST-01`):
 * реальный провайдер появится отдельным адаптером после решения `D-09`, домен не меняется.
 */
export function createMailSender(config: AppConfig): MailSender {
  switch (config.MAIL_TRANSPORT) {
    case 'file':
      return new FileMailSender(config);
  }
}
