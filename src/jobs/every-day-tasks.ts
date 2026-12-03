import "dotenv/config";

import logger from "../logger";

import sendOnboardingEmail from "./send-onboarding-email";
import sendSubscriptionRenewalReminders from "./send-subscription-renewal-reminders";
import cleanUpCatalogExportArchives from "./tasks/clean-up-catalog-export-archives";
import cleanUpCheckouts from "./tasks/clean-up-checkouts";
import cleanUpExpiredZips from "./tasks/clean-up-expired-zips";
import cleanUpOAuthPayloads from "./tasks/clean-up-oauth-payloads";
import cleanUpOrphanedImages from "./tasks/clean-up-orphaned-images";
import endExpiredSubscriptions from "./tasks/end-expired-subscriptions";
import syncPaymentAccountStatuses from "./tasks/sync-payment-account-statuses";

export const dailyTasks = async () => {
  await sendOnboardingEmail();
  await sendSubscriptionRenewalReminders();
  await endExpiredSubscriptions();
  await syncPaymentAccountStatuses();
  await cleanUpCheckouts();
  await cleanUpOAuthPayloads();
  await cleanUpOrphanedImages();
  await cleanUpExpiredZips().catch((e) =>
    logger.error("cleanUpExpiredZips failed", e)
  );
  await cleanUpCatalogExportArchives().catch((e) =>
    logger.error("cleanUpCatalogExportArchives failed", e)
  );
};

if (require.main === module) {
  dailyTasks()
    .then(() => {
      logger.info("Daily tasks completed successfully");
      process.exit(0);
    })
    .catch((error) => {
      logger.error("Daily tasks failed:", error);
      process.exit(1);
    });
}
