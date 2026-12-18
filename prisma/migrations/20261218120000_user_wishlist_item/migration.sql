-- CreateTable
CREATE TABLE "UserWishlistItem" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "trackGroupId" INTEGER,
    "trackId" INTEGER,
    "merchId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserWishlistItem_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "UserWishlistItem_one_target_check" CHECK (num_nonnulls("trackGroupId", "trackId", "merchId") = 1)
);

-- CreateIndex
CREATE UNIQUE INDEX "UserWishlistItem_userId_trackGroupId_key" ON "UserWishlistItem"("userId", "trackGroupId");

-- CreateIndex
CREATE UNIQUE INDEX "UserWishlistItem_userId_trackId_key" ON "UserWishlistItem"("userId", "trackId");

-- CreateIndex
CREATE UNIQUE INDEX "UserWishlistItem_userId_merchId_key" ON "UserWishlistItem"("userId", "merchId");

-- AddForeignKey
ALTER TABLE "UserWishlistItem" ADD CONSTRAINT "UserWishlistItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserWishlistItem" ADD CONSTRAINT "UserWishlistItem_trackGroupId_fkey" FOREIGN KEY ("trackGroupId") REFERENCES "TrackGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserWishlistItem" ADD CONSTRAINT "UserWishlistItem_trackId_fkey" FOREIGN KEY ("trackId") REFERENCES "Track"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserWishlistItem" ADD CONSTRAINT "UserWishlistItem_merchId_fkey" FOREIGN KEY ("merchId") REFERENCES "Merch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Move existing rows
INSERT INTO "UserWishlistItem" ("userId", "trackGroupId", "createdAt")
SELECT "userId", "trackGroupId", "createdAt" FROM "UserTrackGroupWishlist"
ORDER BY "createdAt";

INSERT INTO "UserWishlistItem" ("userId", "trackId", "createdAt")
SELECT "userId", "trackId", "createdAt" FROM "UserTrackFavorite"
ORDER BY "createdAt";

-- DropTable
DROP TABLE "UserTrackGroupWishlist";

-- DropTable
DROP TABLE "UserTrackFavorite";
