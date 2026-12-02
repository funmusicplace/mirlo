ALTER TABLE "TrackGroup" ADD COLUMN "downloadVersion" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "TrackAudio" ADD COLUMN "missingReportedAt" TIMESTAMP(3);

CREATE INDEX "TrackGroupDownload_trackGroupId_createdAt_idx" ON "TrackGroupDownload"("trackGroupId", "createdAt");

