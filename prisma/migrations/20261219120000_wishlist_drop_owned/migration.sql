-- Drop wishlisted releases and tracks the user already owns
DELETE FROM "UserWishlistItem" w
USING "UserTrackGroupPurchase" p
WHERE p."userId" = w."userId"
  AND p."trackGroupId" = w."trackGroupId";

DELETE FROM "UserWishlistItem" w
USING "Track" t, "UserTrackGroupPurchase" p
WHERE t."id" = w."trackId"
  AND p."userId" = w."userId"
  AND p."trackGroupId" = t."trackGroupId";

DELETE FROM "UserWishlistItem" w
USING "UserTrackPurchase" p
WHERE p."userId" = w."userId"
  AND p."trackId" = w."trackId";
