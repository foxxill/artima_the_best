-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "identity"."Role" ADD VALUE 'MODERATOR';
ALTER TYPE "identity"."Role" ADD VALUE 'EDITOR';

-- CreateTable
CREATE TABLE "identity"."RoleChangeEvent" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "roles" "identity"."Role"[],
    "actorUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RoleChangeEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RoleChangeEvent_accountId_createdAt_idx" ON "identity"."RoleChangeEvent"("accountId", "createdAt");

-- AddForeignKey
ALTER TABLE "identity"."RoleChangeEvent" ADD CONSTRAINT "RoleChangeEvent_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "identity"."Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
