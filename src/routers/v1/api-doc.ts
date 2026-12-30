import {
  MAX_RELEASE_ARTIST_NAME_LENGTH,
  MAX_RELEASE_ARTISTS,
} from "../../utils/trackGroup";

const apiDoc = {
  swagger: "2.0",
  basePath: "/",
  info: {
    title: "Mirlo API",
    version: "1.0.0",
    description: [
      "The API behind this Mirlo instance, an open-source platform where artists sell music, merch and subscriptions directly to their supporters.",
      "",
      "Developer guide (API keys, OAuth, catalog feeds): https://github.com/funmusicplace/mirlo/blob/main/docs/api/index.md",
      "",
      "## Usage policy",
      "",
      "These rules come from the instance's [Terms of Use](/pages/terms). They apply to people, scripts, bots and AI agents alike.",
      "",
      "- Third-party apps must identify themselves with a registered API key or a Sign in with Mirlo (OAuth) token. Act on a user's behalf through OAuth, never with their password.",
      "- Artists decide how their music can be heard: free plays, previews, play limits and purchase requirements. Recording, downloading or saving audio streams, or working around those limits, violates the Terms and takes income away from artists. Downloads are for people who bought or were given the music.",
      "- Don't bulk-collect content, or the personal data of artists, users or supporters. To list a catalog, use the catalog feeds described in the developer guide.",
      "- Respect the rate limits. A `429` response means slow down, not retry from more addresses.",
    ].join("\n"),
  },
  definitions: {
    TrackGroup: {
      type: "object",
      required: [],
      properties: {
        id: { type: "number" },
        title: { type: "string" },
        urlSlug: { type: "string" },
        artistId: { type: "number" },
        minPrice: {
          type: ["number", "null"],
          description: "Minimum price in cents",
        },
        currency: { type: ["string", "null"] },
        publishedAt: { type: ["string", "null"], format: "date-time" },
        about: { type: ["string", "null"] },
        coverImageAlt: { type: ["string", "null"] },
        coverCredit: { type: ["string", "null"] },
        upc: {
          type: ["string", "null"],
          description: "UPC or EAN barcode",
        },
        trackGroupArtists: {
          type: "array",
          description:
            "Artists credited for the release, in place of the publishing profile",
          maxItems: MAX_RELEASE_ARTISTS,
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              artistName: {
                type: "string",
                maxLength: MAX_RELEASE_ARTIST_NAME_LENGTH,
              },
              artistId: { type: ["number", "null"] },
            },
          },
        },
        releaseArtists: {
          type: "array",
          description:
            "Read only, when the release artists are loaded. Names to show as the artist of the release: the credited release artists, else the publishing profile",
          items: { $ref: "#/definitions/ArtistLink" },
        },
        releaseArtistsSource: {
          type: "string",
          enum: ["credited", "owner"],
          description: "Read only. Where releaseArtists comes from",
        },
      },
    },
    ArtistLink: {
      type: "object",
      required: ["name"],
      properties: {
        name: { type: "string" },
        urlSlug: { type: "string" },
        artistId: { type: "number" },
        role: { type: "string" },
      },
    },
    Fundraiser: {
      type: "object",
      required: [],
      properties: {
        string: {
          description: "Name of the fundraiser",
          type: "string",
        },
      },
    },
    Merch: {
      type: "object",
      required: [],
      properties: {
        id: { type: "string" },
        title: { type: "string" },
        urlSlug: { type: ["string", "null"] },
        artistId: { type: "number" },
        description: { type: ["string", "null"] },
        minPrice: {
          type: ["number", "null"],
          description: "Minimum price in cents",
        },
        suggestedPrice: {
          type: ["number", "null"],
          description: "Suggested price in cents",
        },
        currency: { type: ["string", "null"] },
        isPublic: { type: "boolean" },
      },
    },
    MerchPurchase: {
      type: "object",
      required: [],
    },
    TrackGroupPurchase: {
      type: "object",
      required: ["userId", "trackGroupId"],
      properties: {
        userId: {
          description: "ID of the user who bought the album",
          type: "number",
        },
        trackGroupId: {
          description: "ID of the trackGroup",
          type: "number",
        },
      },
    },
    Artist: {
      type: "object",
      properties: {
        id: { type: "number" },
        name: { type: "string" },
        bio: { type: ["string", "null"] },
        urlSlug: {
          type: "string",
          description: "Used in URLs and as lookup key",
        },
        userId: { type: "number" },
        trackGroups: {
          type: "array",
          description: "Published releases",
          items: { $ref: "#/definitions/TrackGroup" },
        },
        merch: {
          type: "array",
          description: "Public merch items",
          items: { $ref: "#/definitions/Merch" },
        },
        subscriptionTiers: {
          type: "array",
          description: "Available subscription tiers",
          items: { $ref: "#/definitions/ArtistSubscriptionTierResult" },
        },
      },
    },
    PurchaseRequest: {
      type: "object",
      description:
        "`artistId` and `items` are required unless `checkoutId` is sent.",
      properties: {
        readerId: {
          type: "string",
          description:
            "Stripe Terminal reader ID (tmr_*). Provide to dispatch to a physical reader; omit for an online PaymentIntent. Implies `pointOfSale`.",
        },
        pointOfSale: {
          type: "boolean",
          description:
            "The logged-in user is selling on the artist's behalf, not buying: the sale is credited to `email`, or to no one when it's left out. Releases and subscriptions need `email`. Requires edit rights on the artist.",
        },
        artistId: {
          type: "number",
          description:
            "ID of the artist whose connected account will receive payment",
        },
        email: {
          type: "string",
          description:
            "Buyer email — used when no logged-in session is present",
        },
        hosted: {
          type: "boolean",
          description:
            "When true, an online paid purchase returns a `redirectUrl` to Mirlo's " +
            "hosted checkout page instead of a `clientSecret`. Lets external API " +
            "consumers complete payment with a single redirect. Nothing is created " +
            "with the payment processor until the buyer pays on that page.",
        },
        deferred: {
          type: "boolean",
          description:
            "When true, opens a checkout: saves the cart and returns " +
            "`deferred`, what Stripe Elements needs to render (mode, amount, " +
            "currency, account) and the cart's `checkoutId`. No intent is " +
            "created. Pay with `{ checkoutId }`.",
        },
        checkoutId: {
          type: "string",
          description:
            "An open checkout, from a `deferred` response or a hosted checkout " +
            "`redirectUrl`. Stands in for artistId, items, email, successUrl and " +
            "the client, which come from the checkout as it was opened. Without " +
            "`deferred`, creates the intent (or returns the one already created).",
        },
        amount: {
          type: "number",
          description:
            "With `checkoutId`, the amount Stripe Elements was set up with. " +
            "A 409 means the price changed since the checkout opened.",
        },
        shippingAddress: {
          type: "object",
          description:
            "Buyer's shipping address, for a subscription tier that collects one.",
          required: ["address"],
          properties: {
            name: { type: "string" },
            address: { type: "object" },
          },
        },
        successUrl: {
          type: "string",
          description:
            "Where the hosted checkout page sends the buyer after payment. Must " +
            "share an origin with the calling client's registered application URL " +
            "or allowed CORS origins. Defaults to Mirlo's post-purchase page.",
        },
        items: {
          type: "array",
          description:
            "Items to purchase. Mix merch/trackGroup/tip freely for terminal. " +
            "Online currently supports a single trackGroup item; other types coming soon. " +
            "Subscription must be the only item.",
          items: {
            type: "object",
            required: ["type"],
            properties: {
              type: {
                type: "string",
                enum: [
                  "trackGroup",
                  "track",
                  "merch",
                  "tip",
                  "catalogue",
                  "subscription",
                  "fundraiserPledge",
                ],
              },
              id: {
                type: ["number", "string"],
                description:
                  "trackGroup ID as a number (trackGroup items) or merch ID as a UUID string (merch items)",
              },
              tierId: {
                type: "number",
                description: "Subscription tier ID (subscription items only)",
              },
              fundraiserId: {
                type: "number",
                description: "Fundraiser ID (fundraiserPledge items only)",
              },
              price: {
                type: "string",
                description:
                  "Price in cents — online trackGroup/fundraiserPledge/catalogue only; allows pay-what-you-want above the minimum",
              },
              quantity: {
                type: "number",
                description: "Quantity (merch only)",
              },
              amount: {
                type: "number",
                description:
                  "Amount in cents — tip items (required) or subscription items (overrides tier default)",
              },
              message: {
                type: "string",
                description: "Optional message to the artist",
              },
            },
          },
        },
      },
    },
    User: {
      type: "object",
      required: ["name"],
      properties: {
        string: {
          description: "Name of the artist",
          type: "string",
        },
      },
    },
    Post: {
      type: "object",
      required: ["title"],
      properties: {
        string: {
          description: "Title of the post",
          type: "string",
        },
      },
    },
    Track: {
      type: "object",
      required: [],
      properties: {
        string: {
          description: "Title of the track",
          type: "string",
        },
        mainArtists: {
          type: "array",
          description:
            "Read only, when the track artists are loaded. The track's main artists, else the release artists",
          items: { $ref: "#/definitions/ArtistLink" },
        },
        featuredArtists: {
          type: "array",
          description: "Read only, when the track artists are loaded",
          items: { $ref: "#/definitions/ArtistLink" },
        },
        mainArtistsSource: {
          type: "string",
          enum: ["track", "release"],
          description: "Read only. Where mainArtists comes from",
        },
      },
    },
    InstanceFont: {
      type: "object",
      properties: {
        id: { type: "string" },
        name: { type: "string" },
        family: { type: "string" },
        stack: { type: "string" },
        css: { type: "string" },
        files: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              url: { type: "string" },
              format: {
                type: "string",
                enum: ["woff2", "woff", "ttf", "otf"],
              },
              weightMin: { type: "number" },
              weightMax: { type: "number" },
              style: { type: "string", enum: ["normal", "italic"] },
              scripts: { type: "array", items: { type: "string" } },
              ascentOverride: { type: ["number", "null"] },
              descentOverride: { type: ["number", "null"] },
              byteSize: { type: "number" },
            },
          },
        },
      },
    },
    ArtistSubscriptionTierResult: {
      type: "object",
      properties: {
        name: {
          description: "name of the subscription",
          type: "string",
        },
        description: {
          description: "description of the subscription",
          type: "string",
        },
        minAmount: {
          description: "minimum amount of the subscription",
          type: "number",
        },
        digitalDiscountPercent: {
          description:
            "discount percentage applied for subscribers on digital purchases",
          type: "number",
        },
        merchDiscountPercent: {
          description:
            "discount percentage applied for subscribers on merch purchases",
          type: "number",
        },
        maxSubscribers: {
          description:
            "how many people can subscribe to the tier at once, or null for no limit",
          type: ["number", "null"],
        },
        isSoldOut: {
          description: "whether the tier has reached maxSubscribers",
          type: "boolean",
        },
        hiddenAt: {
          description:
            "when the tier was hidden from the artist's profile, or null if it is listed",
          type: "string",
          format: "date-time",
        },
      },
    },
    ArtistSubscriptionTierCreate: {
      type: "object",
      required: ["name"],
      properties: {
        name: {
          description: "name of the subscription",
          type: "string",
        },
        description: {
          description: "description of the subscription",
          type: "string",
        },
        minAmount: {
          description: "minimum amount of the subscription",
          type: "number",
        },
        digitalDiscountPercent: {
          description:
            "discount percentage applied for subscribers on digital purchases",
          type: "number",
        },
        merchDiscountPercent: {
          description:
            "discount percentage applied for subscribers on merch purchases",
          type: "number",
        },
        maxSubscribers: {
          description:
            "how many people can subscribe to the tier at once, or null for no limit",
          type: ["number", "null"],
        },
        isHidden: {
          description:
            "hide the tier from the artist's profile; it stays reachable by direct link",
          type: "boolean",
        },
      },
    },
    ArtistSubscriptionTierUpdate: {
      type: "object",
      properties: {
        name: {
          description: "name of the subscription",
          type: "string",
        },
        description: {
          description: "description of the subscription",
          type: "string",
        },
        minAmount: {
          description: "minimum amount of the subscription",
          type: "number",
        },
        digitalDiscountPercent: {
          description:
            "discount percentage applied for subscribers on digital purchases",
          type: "number",
        },
        merchDiscountPercent: {
          description:
            "discount percentage applied for subscribers on merch purchases",
          type: "number",
        },
        maxSubscribers: {
          description:
            "how many people can subscribe to the tier at once, or null for no limit",
          type: ["number", "null"],
        },
        isHidden: {
          description:
            "hide the tier from the artist's profile; it stays reachable by direct link",
          type: "boolean",
        },
      },
    },
  },
  paths: {},
};

export default apiDoc;
