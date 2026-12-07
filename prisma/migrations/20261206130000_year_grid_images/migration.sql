-- AlterTable
ALTER TABLE "YearGrid" ADD COLUMN     "ogImageId" UUID,
ADD COLUMN     "storyImageId" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "YearGrid_storyImageId_key" ON "YearGrid"("storyImageId");

-- CreateIndex
CREATE UNIQUE INDEX "YearGrid_ogImageId_key" ON "YearGrid"("ogImageId");

-- AddForeignKey
ALTER TABLE "YearGrid" ADD CONSTRAINT "YearGrid_storyImageId_fkey" FOREIGN KEY ("storyImageId") REFERENCES "Image"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "YearGrid" ADD CONSTRAINT "YearGrid_ogImageId_fkey" FOREIGN KEY ("ogImageId") REFERENCES "Image"("id") ON DELETE SET NULL ON UPDATE CASCADE;
