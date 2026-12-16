-- AlterTable
ALTER TABLE "Settings" ADD COLUMN     "faviconId" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "Settings_faviconId_key" ON "Settings"("faviconId");

-- AddForeignKey
ALTER TABLE "Settings" ADD CONSTRAINT "Settings_faviconId_fkey" FOREIGN KEY ("faviconId") REFERENCES "InstanceLogo"("id") ON DELETE SET NULL ON UPDATE CASCADE;
