-- Gate 0: парольный вход. Храним только argon2id-хеш; NULL у аккаунтов,
-- созданных до миграции (они смогут войти после сброса пароля в Gate 2).
ALTER TABLE "identity"."Account" ADD COLUMN "passwordHash" TEXT;
