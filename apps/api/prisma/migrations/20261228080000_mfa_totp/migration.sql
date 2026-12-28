-- CreateEnum
CREATE TYPE "identity"."MfaEventType" AS ENUM ('MFA_ENABLED', 'MFA_DISABLED', 'MFA_FAILED');

-- AlterTable
ALTER TABLE "identity"."Account" ADD COLUMN     "mfaRequiredAt" TIMESTAMP(3),
ADD COLUMN     "totpEnabledAt" TIMESTAMP(3),
ADD COLUMN     "totpSecretEnc" TEXT;

-- CreateTable
CREATE TABLE "identity"."RecoveryCode" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecoveryCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "identity"."MfaEvent" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "type" "identity"."MfaEventType" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MfaEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RecoveryCode_accountId_idx" ON "identity"."RecoveryCode"("accountId");

-- CreateIndex
CREATE UNIQUE INDEX "RecoveryCode_accountId_codeHash_key" ON "identity"."RecoveryCode"("accountId", "codeHash");

-- CreateIndex
CREATE INDEX "MfaEvent_accountId_createdAt_idx" ON "identity"."MfaEvent"("accountId", "createdAt");

-- AddForeignKey
ALTER TABLE "identity"."RecoveryCode" ADD CONSTRAINT "RecoveryCode_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "identity"."Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "identity"."MfaEvent" ADD CONSTRAINT "MfaEvent_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "identity"."Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Инварианты этапа 3.5 (ACCF-04): включённая 2FA невозможна без секрета, а резервный
-- код хранится только sha256-хешем.
ALTER TABLE "identity"."Account"
    ADD CONSTRAINT "Account_mfa_secret_chk" CHECK ("totpEnabledAt" IS NULL OR "totpSecretEnc" IS NOT NULL);

ALTER TABLE "identity"."RecoveryCode"
    ADD CONSTRAINT "RecoveryCode_codeHash_chk" CHECK ("codeHash" ~ '^[0-9a-f]{64}$');
