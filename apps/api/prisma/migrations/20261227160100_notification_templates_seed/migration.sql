-- Сид первого транзакционного шаблона (этап 0.4, ADR-0010): приветствие после регистрации.
-- Текст plain-text, ссылка относительная: `webUrl` подставляет воркер из WEB_PUBLIC_URL,
-- поэтому смена домена витрины не требует правки шаблона (D-07).
INSERT INTO "notifications"."NotificationTemplate"
    ("id", "code", "channel", "version", "subject", "body", "variables", "isActive", "updatedAt")
VALUES
    (
        'tpl-auth-welcome-v1',
        'auth.welcome',
        'EMAIL',
        1,
        'Добро пожаловать в ARTIMA',
        $mail$Здравствуйте, {{displayName}}!

Аккаунт ARTIMA создан: здесь собраны вещи с характером от независимых брендов и мастеров.

Ваш кабинет: {{webUrl}}{{link}}

Если вы не регистрировались в ARTIMA, просто проигнорируйте это письмо.

—
ARTIMA$mail$,
        ARRAY['displayName', 'link', 'webUrl'],
        true,
        CURRENT_TIMESTAMP
    )
ON CONFLICT ("code", "channel", "version") DO NOTHING;
