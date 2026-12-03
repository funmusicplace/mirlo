CREATE TYPE "CatalogExportState" AS ENUM ('PREPARING', 'ASSEMBLING', 'READY', 'FAILED');

CREATE TYPE "CatalogExportReleaseStatus" AS ENUM ('QUEUED', 'READY', 'FAILED', 'NO_AUDIO');

CREATE TABLE "CatalogExport" (
    "id" SERIAL NOT NULL,
    "profileId" INTEGER NOT NULL,
    "format" TEXT NOT NULL,
    "requestedByUserId" INTEGER,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "state" "CatalogExportState" NOT NULL DEFAULT 'PREPARING',
    "archiveKey" TEXT,
    "archiveSize" BIGINT,
    "archiveExpiresAt" TIMESTAMP(3),

    CONSTRAINT "CatalogExport_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CatalogExportRelease" (
    "catalogExportId" INTEGER NOT NULL,
    "trackGroupId" INTEGER NOT NULL,
    "status" "CatalogExportReleaseStatus" NOT NULL,
    "runRequestedAt" TIMESTAMP(3) NOT NULL,
    "version" INTEGER,
    "missingTrackCount" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "CatalogExportRelease_pkey" PRIMARY KEY ("catalogExportId","trackGroupId")
);

CREATE UNIQUE INDEX "CatalogExport_profileId_format_key" ON "CatalogExport"("profileId", "format");

CREATE INDEX "CatalogExportRelease_trackGroupId_idx" ON "CatalogExportRelease"("trackGroupId");

ALTER TABLE "CatalogExport" ADD CONSTRAINT "CatalogExport_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CatalogExport" ADD CONSTRAINT "CatalogExport_requestedByUserId_fkey" FOREIGN KEY ("requestedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "CatalogExportRelease" ADD CONSTRAINT "CatalogExportRelease_catalogExportId_fkey" FOREIGN KEY ("catalogExportId") REFERENCES "CatalogExport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CatalogExportRelease" ADD CONSTRAINT "CatalogExportRelease_trackGroupId_fkey" FOREIGN KEY ("trackGroupId") REFERENCES "TrackGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

