import prisma from "@mirlo/prisma";

import { payeeAccount } from "./payee";
import { payeeInclude } from "./paymentAccount";
import { getPaymentCapability, TerminalReader } from "./PaymentProcessor";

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
    include: payeeInclude,
  });

  const account = artist && payeeAccount({ profile: artist }, "terminal");

  // No payment processor connected — nothing to list, but not an error: the
  // POS page shows its own "no connected account" warning.
  if (!account) {
    return [];
  }

  return getPaymentCapability(account.processor, "terminal").listReaders({
    accountId: account.accountId,
  });
};
