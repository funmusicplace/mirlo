ALTER TABLE "Settings" ADD COLUMN "adminSecondFactorRequired" BOOLEAN NOT NULL DEFAULT false;

UPDATE "Settings" SET "adminSecondFactorRequired" = true
WHERE EXISTS (
  SELECT 1 FROM "User" u
  WHERE u."isAdmin"
    AND u."deletedAt" IS NULL
    AND u."disabledAt" IS NULL
    AND (
      u."totpSecret" IS NOT NULL
      OR EXISTS (SELECT 1 FROM "WebAuthnCredential" w WHERE w."userId" = u.id)
    )
);
