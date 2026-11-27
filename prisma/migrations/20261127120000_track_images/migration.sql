-- AlterEnum
ALTER TYPE "ImageSlot" ADD VALUE 'TRACK';

-- AlterTable
ALTER TABLE "Track" ADD COLUMN     "imageId" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "Track_imageId_key" ON "Track"("imageId");

-- AddForeignKey
ALTER TABLE "Track" ADD CONSTRAINT "Track_imageId_fkey" FOREIGN KEY ("imageId") REFERENCES "Image"("id") ON DELETE SET NULL ON UPDATE CASCADE;
