import type { DataMigration } from "..";
import syncPaymentAccountStatuses from "../../jobs/tasks/sync-payment-account-statuses";
import { getPaymentProcessors } from "../../utils/payments/PaymentProcessor";
import { getSiteSettings } from "../../utils/settings";

const syncPaymentAccountStatusesMigration: DataMigration = {
  name: "2026-12-sync-payment-account-statuses",
  run: async () => {
    const { error } = await syncPaymentAccountStatuses();
    if (!error) {
      return true;
    }
    const settings = await getSiteSettings();
    return !getPaymentProcessors().some((processor) =>
      processor.isConfigured(settings)
    );
  },
};

export default syncPaymentAccountStatusesMigration;
