-- CreateEnum
CREATE TYPE "YearGridKind" AS ENUM ('ARTISTS', 'RELEASES');

-- AlterTable
ALTER TABLE "Profile" ADD COLUMN     "isListenerProfile" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "YearGrid" (
    "id" UUID NOT NULL,
    "profileId" INTEGER NOT NULL,
    "year" INTEGER NOT NULL,
    "kind" "YearGridKind" NOT NULL DEFAULT 'ARTISTS',
    "headline" TEXT,
    "items" INTEGER[],
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "YearGrid_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TrackPlay_userId_createdAt_idx" ON "TrackPlay"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "YearGrid_profileId_year_key" ON "YearGrid"("profileId", "year");

-- AddForeignKey
ALTER TABLE "YearGrid" ADD CONSTRAINT "YearGrid_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
