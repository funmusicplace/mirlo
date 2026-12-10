-- CreateEnum
CREATE TYPE "ProfileType" AS ENUM ('ARTIST', 'LABEL', 'LISTENER');

-- AlterTable
ALTER TABLE "Profile" ADD COLUMN "type" "ProfileType" NOT NULL DEFAULT 'ARTIST';

UPDATE "Profile" SET "type" = 'LISTENER' WHERE "isListenerProfile" = true;
UPDATE "Profile" SET "type" = 'LABEL' WHERE "isLabelProfile" = true AND "isListenerProfile" = false;

-- DropIndex
DROP INDEX "Profile_userId_listener_key";

-- AlterTable
ALTER TABLE "Profile" DROP COLUMN "isLabelProfile",
DROP COLUMN "isListenerProfile";

-- CreateIndex
CREATE UNIQUE INDEX "Profile_userId_listener_key" ON "Profile"("userId") WHERE ("type" = 'LISTENER' AND "deletedAt" IS NULL);
