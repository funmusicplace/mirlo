import assert from "node:assert";

import { beforeEach, describe, it } from "mocha";
import sinon from "sinon";

import { serializeMerch } from "../../src/serializers/merch";
import { serializeNotification } from "../../src/serializers/notification";
import { serializeProfileSubscriptionTier } from "../../src/serializers/profileSubscriptionTier";
import { processSingleTrackGroup } from "../../src/serializers/trackGroup";
import { recordCompletedTransaction } from "../../src/utils/handleFinishedTransactions";
import { getSiteSettings } from "../../src/utils/settings";
import stripe from "../../src/utils/stripe";
import { getCurrency } from "../../src/utils/stripe/currency";
import { getUserCurrencyString } from "../../src/utils/user";
import {
  clearTables,
  createProfile,
  createSiteSettings,
  createUser,
} from "../utils";

const stripeAccount = { processor: "STRIPE" as const, accountId: "acct_1" };

const owner = (currency?: string) => ({
  id: 4,
  name: "Artist",
  urlSlug: "artist",
  user: { currency: currency ?? null },
});

const release = (currency?: string) => ({
  id: 7,
  title: "Album",
  profileId: 4,
  notifiedFollowersAt: null,
  trackGroupArtists: [],
  profile: owner(currency),
});

const serializedCurrencies = (currency?: string) => {
  const trackGroup = processSingleTrackGroup(
    release(currency) as unknown as Parameters<
      typeof processSingleTrackGroup
    >[0]
  );
  const merch = serializeMerch({ id: "merch", profile: owner(currency) });
  const tier = serializeProfileSubscriptionTier({
    id: 5,
    releases: [{ trackGroup: release(currency) }],
  }) as unknown as { releases: { trackGroup: { currency: string } }[] };
  const notification = serializeNotification({
    id: "notification",
    trackGroup: release(currency),
  }) as unknown as { trackGroup: { currency: string } };

  return [
    trackGroup.currency,
    merch.currency,
    tier.releases[0].trackGroup.currency,
    notification.trackGroup.currency,
  ];
};

describe("instance default currency as a fallback", () => {
  beforeEach(async () => {
    await clearTables();
    await createSiteSettings({ defaultCurrency: "eur" });
    await getSiteSettings();
  });

  afterEach(() => {
    sinon.restore();
  });

  it("is used by the serializers when the artist has no currency", () => {
    assert.deepEqual(serializedCurrencies(), ["eur", "eur", "eur", "eur"]);
  });

  it("doesn't replace the artist's own currency", () => {
    assert.deepEqual(serializedCurrencies("gbp"), ["gbp", "gbp", "gbp", "gbp"]);
  });

  it("is used for a transaction without a payment", async () => {
    const transaction = await recordCompletedTransaction(null);

    assert.equal(transaction.currency, "eur");
  });

  describe("getCurrency", () => {
    const setup = async (currency?: string) => {
      const { user } = await createUser({
        email: "artist@artist.com",
        currency: currency ?? null,
      });
      return { user, profile: await createProfile(user.id) };
    };

    it("charges in the instance default without a Stripe account", async () => {
      const { user, profile } = await setup();

      assert.equal(await getCurrency(profile.id), "eur");
      assert.equal(await getUserCurrencyString(user.id), "eur");
    });

    it("prefers the user's currency", async () => {
      const { user, profile } = await setup("gbp");

      assert.equal(await getCurrency(profile.id, stripeAccount), "gbp");
      assert.equal(await getUserCurrencyString(user.id), "gbp");
    });

    it("prefers the Stripe account's currency", async () => {
      const { profile } = await setup();
      sinon
        .stub(stripe.accounts, "retrieve")
        .resolves({ default_currency: "sek" } as never);

      assert.equal(await getCurrency(profile.id, stripeAccount), "sek");
    });

    it("uses the instance default when Stripe can't be reached", async () => {
      const { profile } = await setup();
      sinon.stub(stripe.accounts, "retrieve").rejects(new Error("offline"));

      assert.equal(await getCurrency(profile.id, stripeAccount), "eur");
    });
  });
});
