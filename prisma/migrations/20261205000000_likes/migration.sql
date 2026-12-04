-- CreateTable
CREATE TABLE "ZineLike" (
    "zineId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ZineLike_pkey" PRIMARY KEY ("zineId","userId")
);

-- CreateTable
CREATE TABLE "PhotoLike" (
    "zineId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PhotoLike_pkey" PRIMARY KEY ("zineId","assetId","userId")
);

-- CreateIndex
CREATE INDEX "ZineLike_userId_idx" ON "ZineLike"("userId");

-- CreateIndex
CREATE INDEX "PhotoLike_assetId_idx" ON "PhotoLike"("assetId");

-- CreateIndex
CREATE INDEX "PhotoLike_userId_idx" ON "PhotoLike"("userId");

-- AddForeignKey
ALTER TABLE "ZineLike" ADD CONSTRAINT "ZineLike_zineId_fkey" FOREIGN KEY ("zineId") REFERENCES "Zine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ZineLike" ADD CONSTRAINT "ZineLike_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PhotoLike" ADD CONSTRAINT "PhotoLike_zineId_fkey" FOREIGN KEY ("zineId") REFERENCES "Zine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PhotoLike" ADD CONSTRAINT "PhotoLike_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "MediaAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PhotoLike" ADD CONSTRAINT "PhotoLike_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

