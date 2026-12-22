import prisma from "@mirlo/prisma";

import { stripeAccountIdOf, stripeAccountSelect } from "./paymentAccount";
import { getRecurringProcessor, TerminalReader } from "./PaymentProcessor";

/**
 * Terminal readers registered on the artist's connected payment-processor
 * account. Resolving artist → account happens here so callers (routers) never
 * touch processor-specific fields like `stripeAccountId`.
 */
export const listArtistReaders = async (
  artistId: number
): Promise<TerminalReader[]> => {
  const artist = await prisma.profile.findFirst({
    where: { id: artistId },
    include: {
      user: { select: stripeAccountSelect },
      paymentToUser: { select: stripeAccountSelect },
    },
  });

  const accountId =
    stripeAccountIdOf(artist?.paymentToUser) ?? stripeAccountIdOf(artist?.user);

  // No payment processor connected — nothing to list, but not an error: the
  // POS page shows its own "no connected account" warning.
  if (!accountId) {
    return [];
  }

  return getRecurringProcessor().listReaders({ accountId });
};
