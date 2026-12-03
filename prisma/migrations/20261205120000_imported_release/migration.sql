CREATE TABLE "ImportedRelease" (
    "trackGroupId" INTEGER NOT NULL,
    "origin" TEXT NOT NULL,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "ImportedRelease_pkey" PRIMARY KEY ("trackGroupId")
);

ALTER TABLE "ImportedRelease" ADD CONSTRAINT "ImportedRelease_trackGroupId_fkey" FOREIGN KEY ("trackGroupId") REFERENCES "TrackGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;
