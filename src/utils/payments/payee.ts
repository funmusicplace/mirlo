import { PaymentProcessorName } from "@mirlo/prisma/client";

import {
  PaymentAccountFlags,
  WithPaymentAccounts,
  WithPaymentFlags,
} from "./paymentAccount";
import { getPaymentProcessors } from "./PaymentProcessor";

/**
 * Resolves which user is the payee for an artist's money and payment
 * notifications: a release-level `paymentToUser` wins, then the artist's
 * `paymentToUser`, then the artist's own account.
 *
 * Resolution picks a whole user, not individual fields: if a payee is set
 * but missing a field (e.g. hasn't connected Stripe, no accounting email),
 * we don't fall back to another user's value for that field — money and
 * mail go to the payee or nowhere.
 *
 * The generics let callers pass whatever subset of `User` their query
 * selected; the returned union only exposes fields present on every
 * candidate that was provided.
 */
export const resolvePayee = <User, ProfilePayee = never, ReleasePayee = never>({
  profile,
  artist,
  releasePaymentToUser,
}: {
  profile?: { user: User; paymentToUser?: ProfilePayee | null };
  /**
   * Accepted while the artist->profile rename lands across the codebase.
   * Exactly one of `profile` or `artist` must be provided.
   */
  artist?: { user: User; paymentToUser?: ProfilePayee | null };
  releasePaymentToUser?: ReleasePayee | null;
}): User | ProfilePayee | ReleasePayee => {
  const payee = (profile ?? artist)!;
  return releasePaymentToUser ?? payee.paymentToUser ?? payee.user;
};

type Payees<User> = {
  profile: { user: User; paymentToUser?: User | null };
  releasePaymentToUser?: User | null;
};

export type PaymentPurpose =
  "oneOff" | "recurring" | "terminal" | "terminalRecurring";

const capabilitiesFor: Record<
  PaymentPurpose,
  ("checkout" | "recurring" | "terminal")[]
> = {
  oneOff: ["checkout"],
  recurring: ["recurring"],
  terminal: ["terminal"],
  terminalRecurring: ["terminal", "recurring"],
};

const accountsFor = <Account extends PaymentAccountFlags>(
  payee: { paymentAccounts?: Account[] } | null | undefined,
  purpose: PaymentPurpose
) =>
  getPaymentProcessors()
    .filter((processor) =>
      capabilitiesFor[purpose].every((capability) => processor[capability])
    )
    .flatMap(
      (processor) =>
        payee?.paymentAccounts?.find(
          (account) => account.processor === processor.name
        ) ?? []
    );

export type PayeeAccount = {
  processor: PaymentProcessorName;
  accountId: string;
};

export const payeeAccount = (
  payees: Payees<WithPaymentAccounts>,
  purpose: PaymentPurpose
): PayeeAccount | null => {
  const accounts = accountsFor(resolvePayee(payees), purpose);
  const account =
    accounts.find((candidate) => candidate.canReceivePayments) ?? accounts[0];
  return account
    ? { processor: account.processor, accountId: account.accountId }
    : null;
};

export type PayeePayments = { oneOff: boolean; recurring: boolean };

const canReceive = (payee: WithPaymentFlags, purpose: PaymentPurpose) =>
  accountsFor(payee, purpose).some((account) => account.canReceivePayments);

type PayeeOwner = {
  paymentToUserId?: number | null;
  paymentToUser?: WithPaymentFlags;
};

const payeeNotLoaded = (owner?: PayeeOwner) =>
  !!owner?.paymentToUserId && owner.paymentToUser === undefined;

export const payeePaymentsField = (
  profile: (PayeeOwner & { user?: WithPaymentFlags }) | null | undefined,
  release?: PayeeOwner
): { payments?: PayeePayments } => {
  if (!profile || payeeNotLoaded(profile) || payeeNotLoaded(release)) {
    return {};
  }
  const owner = { user: profile.user, paymentToUser: profile.paymentToUser };
  const profilePayee = resolvePayee({ profile: owner });
  const releasePayee = resolvePayee({
    profile: owner,
    releasePaymentToUser: release?.paymentToUser,
  });
  if (
    profilePayee?.paymentAccounts === undefined ||
    releasePayee?.paymentAccounts === undefined
  ) {
    return {};
  }
  return {
    payments: {
      oneOff: canReceive(releasePayee, "oneOff"),
      recurring: canReceive(profilePayee, "recurring"),
    },
  };
};
