-- AlterTable
ALTER TABLE "Zine" ADD COLUMN     "inDiscover" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "trendingRank" INTEGER,
ADD COLUMN     "trendingScore" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Follow" ADD COLUMN     "sourceZineId" TEXT;

-- CreateTable
CREATE TABLE "ZineView" (
    "zineId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "visitor" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ZineView_pkey" PRIMARY KEY ("zineId","day","visitor")
);

-- CreateIndex
CREATE INDEX "ZineView_day_idx" ON "ZineView"("day");

-- CreateIndex
CREATE INDEX "Zine_trendingRank_idx" ON "Zine"("trendingRank");

-- CreateIndex
CREATE INDEX "Zine_published_visibility_inDiscover_publishedAt_id_idx" ON "Zine"("published", "visibility", "inDiscover", "publishedAt" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "Follow_sourceZineId_idx" ON "Follow"("sourceZineId");

-- AddForeignKey
ALTER TABLE "Follow" ADD CONSTRAINT "Follow_sourceZineId_fkey" FOREIGN KEY ("sourceZineId") REFERENCES "Zine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ZineView" ADD CONSTRAINT "ZineView_zineId_fkey" FOREIGN KEY ("zineId") REFERENCES "Zine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

