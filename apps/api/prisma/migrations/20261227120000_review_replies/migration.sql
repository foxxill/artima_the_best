-- CreateTable
CREATE TABLE "reviews"."ReviewReply" (
    "id" TEXT NOT NULL,
    "reviewId" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "authorUserId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReviewReply_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ReviewReply_reviewId_key" ON "reviews"."ReviewReply"("reviewId");

-- CreateIndex
CREATE INDEX "ReviewReply_shopId_createdAt_idx" ON "reviews"."ReviewReply"("shopId", "createdAt");

-- AddForeignKey
ALTER TABLE "reviews"."ReviewReply" ADD CONSTRAINT "ReviewReply_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "reviews"."Review"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Manual (этап 8 «Кабинеты v1»): текст ответа после trim не пустой и не длиннее 2000.
ALTER TABLE "reviews"."ReviewReply" ADD CONSTRAINT "ReviewReply_text_chk" CHECK (char_length(btrim("text")) BETWEEN 2 AND 2000);
