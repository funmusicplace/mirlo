ALTER TABLE "Profile" ADD COLUMN "apIdentifier" TEXT;

UPDATE "Profile"
SET "apIdentifier" = 'artists/' || "urlSlug"
WHERE "deletedAt" IS NULL
  AND (
    "activityPub" = true
    OR "apPublicKey" IS NOT NULL
    OR EXISTS (
      SELECT 1 FROM "ActivityPubProfileFollowers" f
      WHERE f."profileId" = "Profile"."id"
    )
  );

CREATE UNIQUE INDEX "Profile_apIdentifier_key" ON "Profile"("apIdentifier");
