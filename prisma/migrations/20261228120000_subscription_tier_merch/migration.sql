-- CreateTable
CREATE TABLE "SubscriptionTierMerch" (
    "tierId" INTEGER NOT NULL,
    "merchId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionTierMerch_tierId_merchId_key" ON "SubscriptionTierMerch"("tierId", "merchId");

-- AddForeignKey
ALTER TABLE "SubscriptionTierMerch" ADD CONSTRAINT "SubscriptionTierMerch_tierId_fkey" FOREIGN KEY ("tierId") REFERENCES "ProfileSubscriptionTier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionTierMerch" ADD CONSTRAINT "SubscriptionTierMerch_merchId_fkey" FOREIGN KEY ("merchId") REFERENCES "Merch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
