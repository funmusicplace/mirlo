/**
 * Data for the Showcase/Following stories: a fan, Lumen Tide and two more
 * artists the fan follows. Everything here is fictional.
 */
import { banner, FULL_ARTIST, THEMES } from "../artistPage/artistPageData";
import { FAN } from "../subscriptions/subscriptionsFixtures";

export { FAN };

export const LUMEN_TIDE = FULL_ARTIST;

const otherArtist = ({
  id,
  name,
  urlSlug,
  colors,
  background,
}: Pick<Artist, "id" | "name" | "urlSlug"> & {
  colors: (typeof THEMES)[keyof typeof THEMES];
  background: string;
}): Artist => ({
  ...FULL_ARTIST,
  id,
  userId: id,
  name,
  urlSlug,
  avatar: undefined,
  background: banner(background),
  properties: { ...FULL_ARTIST.properties, colors },
});

export const MOSS_CHOIR = otherArtist({
  id: 8,
  name: "Moss Choir",
  urlSlug: "moss-choir",
  colors: THEMES.moss,
  background: "banner-moss.svg",
});

export const EMBER_ROOMS = otherArtist({
  id: 9,
  name: "Ember Rooms",
  urlSlug: "ember-rooms",
  colors: THEMES.ember,
  background: "banner-ember.svg",
});

const tierFor = (
  artist: Artist,
  overrides: Partial<ArtistSubscriptionTier> = {}
): ArtistSubscriptionTier => ({
  id: artist.id * 10,
  artistId: artist.id,
  artist,
  name: "Follow",
  description: "",
  interval: "MONTH",
  isDefaultTier: true,
  platformPercent: 7,
  images: [],
  minAmount: 0,
  ...overrides,
});

/** One of the fan's follows, or a paid subscription when given a tier name */
export const followOf = (
  artist: Artist,
  {
    receiveEmail = true,
    paidTier,
  }: { receiveEmail?: boolean; paidTier?: string } = {}
): ArtistUserSubscription => {
  const tier = paidTier
    ? tierFor(artist, {
        id: artist.id * 10 + 1,
        name: paidTier,
        isDefaultTier: false,
        minAmount: 500,
      })
    : tierFor(artist);
  return {
    id: tier.id * 100,
    amount: tier.minAmount ?? 0,
    userId: FAN.id,
    isPaid: !!paidTier,
    receiveEmail,
    artistSubscriptionTierId: tier.id,
    artistSubscriptionTier: tier,
  };
};

/** The fan before following anyone */
export const NEW_FAN: LoggedInUser = { ...FAN, artistUserSubscriptions: [] };

/**
 * A fan who follows three artists: Lumen Tide by email, Moss Choir in their
 * feed only, and Ember Rooms as a paying supporter.
 */
export const FOLLOWING_FAN: LoggedInUser = {
  ...FAN,
  artistUserSubscriptions: [
    followOf(LUMEN_TIDE),
    followOf(MOSS_CHOIR, { receiveEmail: false }),
    followOf(EMBER_ROOMS, { paidTier: "Night Owls" }),
  ],
};
