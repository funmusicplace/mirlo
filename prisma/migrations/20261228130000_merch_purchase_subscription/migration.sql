-- AlterTable
ALTER TABLE "MerchPurchase" ADD COLUMN     "profileUserSubscriptionId" INTEGER;

-- AddForeignKey
ALTER TABLE "MerchPurchase" ADD CONSTRAINT "MerchPurchase_profileUserSubscriptionId_fkey" FOREIGN KEY ("profileUserSubscriptionId") REFERENCES "ProfileUserSubscription"("id") ON DELETE SET NULL ON UPDATE CASCADE;
