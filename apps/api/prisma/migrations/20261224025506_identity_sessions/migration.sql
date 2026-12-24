-- CreateTable
CREATE TABLE "identity"."Session" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "familyId" TEXT NOT NULL,
    "refreshTokenHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "replacedBySessionId" TEXT,
    "userAgent" TEXT,
    "ip" TEXT,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Session_refreshTokenHash_key" ON "identity"."Session"("refreshTokenHash");

-- CreateIndex
CREATE INDEX "Session_accountId_idx" ON "identity"."Session"("accountId");

-- CreateIndex
CREATE INDEX "Session_familyId_idx" ON "identity"."Session"("familyId");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "identity"."Session"("expiresAt");

-- AddForeignKey
ALTER TABLE "identity"."Session" ADD CONSTRAINT "Session_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "identity"."Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
