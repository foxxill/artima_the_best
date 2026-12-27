-- CreateEnum
CREATE TYPE "notifications"."NotificationChannel" AS ENUM ('EMAIL', 'IN_APP');

-- CreateEnum
CREATE TYPE "notifications"."NotificationOutboxStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');

-- CreateTable
CREATE TABLE "notifications"."NotificationTemplate" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "channel" "notifications"."NotificationChannel" NOT NULL,
    "version" INTEGER NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "variables" TEXT[],
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotificationTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications"."NotificationOutbox" (
    "id" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "templateCode" TEXT NOT NULL,
    "channel" "notifications"."NotificationChannel" NOT NULL DEFAULT 'EMAIL',
    "recipientUserId" TEXT,
    "recipientEmail" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "status" "notifications"."NotificationOutboxStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "runAfter" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastError" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotificationOutbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications"."NotificationLog" (
    "id" TEXT NOT NULL,
    "outboxId" TEXT NOT NULL,
    "channel" "notifications"."NotificationChannel" NOT NULL,
    "recipientEmail" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "messageId" TEXT,
    "status" TEXT NOT NULL,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotificationLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications"."NotificationPreference" (
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "channel" "notifications"."NotificationChannel" NOT NULL DEFAULT 'EMAIL',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotificationPreference_pkey" PRIMARY KEY ("userId","type","channel")
);

-- CreateIndex
CREATE INDEX "NotificationTemplate_code_channel_isActive_idx" ON "notifications"."NotificationTemplate"("code", "channel", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationTemplate_code_channel_version_key" ON "notifications"."NotificationTemplate"("code", "channel", "version");

-- CreateIndex (этап 0.4): идемпотентность постановки письма.
CREATE UNIQUE INDEX "NotificationOutbox_idempotencyKey_key" ON "notifications"."NotificationOutbox"("idempotencyKey");

-- CreateIndex (этап 0.4): очередь воркера `PENDING` с наступившим `runAfter`.
CREATE INDEX "NotificationOutbox_status_runAfter_idx" ON "notifications"."NotificationOutbox"("status", "runAfter");

-- CreateIndex
CREATE INDEX "NotificationLog_outboxId_idx" ON "notifications"."NotificationLog"("outboxId");

-- CreateIndex
CREATE INDEX "NotificationLog_createdAt_idx" ON "notifications"."NotificationLog"("createdAt");
