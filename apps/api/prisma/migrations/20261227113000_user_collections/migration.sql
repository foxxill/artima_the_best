-- CreateTable
CREATE TABLE "community"."UserCollection" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserCollection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "community"."UserCollectionItem" (
    "collectionId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserCollectionItem_pkey" PRIMARY KEY ("collectionId","productId")
);

-- CreateIndex
CREATE INDEX "UserCollection_userId_createdAt_idx" ON "community"."UserCollection"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "UserCollectionItem_collectionId_position_idx" ON "community"."UserCollectionItem"("collectionId", "position");

-- AddForeignKey
ALTER TABLE "community"."UserCollectionItem" ADD CONSTRAINT "UserCollectionItem_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "community"."UserCollection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Manual (этап 3 «Кабинеты v1»): название подборки после trim не пустое и не длиннее 80.
ALTER TABLE "community"."UserCollection" ADD CONSTRAINT "UserCollection_title_chk" CHECK (char_length(btrim("title")) BETWEEN 1 AND 80);
