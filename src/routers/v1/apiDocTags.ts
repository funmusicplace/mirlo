import { Request, Response } from "express";
import type { OpenAPIV2 } from "openapi-types";

const ARTIST_ROUTE = /^(\/|\/manage\/|\/users\/\{userId\}\/)artists(?=\/|$)/;

export const toProfilePath = (path: string) =>
  path.replace(ARTIST_ROUTE, "$1profiles");

const profile = "/profiles/{id}";
const managedProfile = "/manage/profiles/{artistId}";

const API_TAGS: { name: string; description: string; paths: string[] }[] = [
  {
    name: "Profiles",
    description: "Artist and listener profiles, following and contact",
    paths: ["/profiles"],
  },
  {
    name: "Releases",
    description: "Albums, EPs and singles",
    paths: ["/trackGroups"],
  },
  {
    name: "Tracks",
    description: "Tracks, streaming and plays",
    paths: ["/tracks", "/playable"],
  },
  {
    name: "Merch",
    description: "Merch and downloadable content",
    paths: ["/merch", "/merchItemTypes", "/downloadableContent"],
  },
  { name: "Posts", description: "Artist posts", paths: ["/posts"] },
  {
    name: "Fundraisers",
    description: "Fundraising campaigns and pledges",
    paths: ["/fundraisers"],
  },
  { name: "Labels", description: "Label profiles", paths: ["/labels"] },
  {
    name: "Subscriptions",
    description: "Subscribing to an artist's support tiers",
    paths: [`${profile}/subscribe`, `${profile}/subscriptionTiers`],
  },
  {
    name: "Purchases",
    description: "Checkout and payment",
    paths: [
      "/purchase",
      `${profile}/purchaseCatalogue`,
      "/stripe/setupIntentStatus",
    ],
  },
  {
    name: "Discovery",
    description: "Tags, licenses, images and embeds",
    paths: ["/tags", "/locationTags", "/licenses", "/images", "/oembed"],
  },
  {
    name: "Account",
    description:
      "The signed-in user: profile, notifications, collection and purchases",
    paths: ["/users", "/manage/subscriptions", "/manage/purchases", "/flag"],
  },
  {
    name: "Manage: profiles & labels",
    description: "Profiles, managers, invites and label rosters",
    paths: [
      "/manage/profiles",
      "/manage/listenerProfile",
      "/manage/artistInvites",
      "/manage/label",
    ],
  },
  {
    name: "Manage: releases",
    description: "Uploading and editing releases and tracks",
    paths: [
      `${managedProfile}/trackGroups`,
      `${managedProfile}/drafts`,
      `${managedProfile}/trackGroupOrder`,
      `${managedProfile}/codes`,
      "/manage/trackGroups",
      "/manage/tracks",
      "/manage/bulkTrackUpload",
    ],
  },
  {
    name: "Manage: merch",
    description: "Merch, options, shipping and downloadable content",
    paths: [
      `${managedProfile}/merch`,
      `${managedProfile}/merchOrder`,
      "/manage/merch",
      "/manage/downloadableContent",
    ],
  },
  {
    name: "Manage: posts",
    description: "Writing and publishing posts",
    paths: [`${managedProfile}/posts`, "/manage/posts"],
  },
  {
    name: "Manage: fundraisers",
    description: "Running fundraisers and charging pledges",
    paths: [`${managedProfile}/fundraisers`, "/manage/fundraisers"],
  },
  {
    name: "Manage: subscriptions",
    description: "Support tiers and subscribers",
    paths: [
      `${managedProfile}/subscriptionTiers`,
      `${managedProfile}/subscriptionTierOrder`,
      `${managedProfile}/subscribers`,
    ],
  },
  {
    name: "Manage: sales & payouts",
    description: "Sales, payouts, card readers and Stripe accounts",
    paths: [
      `${managedProfile}/subscriptionPayouts`,
      `${managedProfile}/applyPlatformFee`,
      `${managedProfile}/readers`,
      "/manage/sales",
      "/users/{userId}/stripe",
    ],
  },
  {
    name: "Instance",
    description: "Instance information and public settings",
    paths: ["/instance", "/settings"],
  },
  {
    name: "Federation & feeds",
    description: "ActivityPub, RSS and catalog feeds",
    paths: [
      "/activityPub",
      `${profile}/feed`,
      `${profile}/remoteFollow`,
      `${profile}/canimus.json`,
      "/trackGroups/{id}/canimus.json",
      "/sm",
    ],
  },
  {
    name: "Webhooks",
    description: "Incoming webhooks from payment and email providers",
    paths: ["/webhooks"],
  },
  {
    name: "Admin",
    description: "Instance administration",
    paths: ["/admin", "/jobs"],
  },
];

const OTHER_TAG = "Other";

const matchesPrefix = (path: string, prefix: string) =>
  path === prefix || path.startsWith(`${prefix}/`);

const tagForPath = (path: string) => {
  let best = { name: OTHER_TAG, length: 0 };
  for (const tag of API_TAGS) {
    for (const prefix of tag.paths) {
      if (matchesPrefix(path, prefix) && prefix.length > best.length) {
        best = { name: tag.name, length: prefix.length };
      }
    }
  }
  return best.name;
};

const METHODS = ["get", "put", "post", "delete", "options", "head", "patch"];

export const serveGroupedApiDoc = (req: Request, res: Response) => {
  const apiDoc = (req as Request & { apiDoc: OpenAPIV2.Document }).apiDoc;
  const used = new Set<string>();

  for (const [path, pathItem] of Object.entries(apiDoc.paths)) {
    const profilePath = toProfilePath(path);
    const tag = tagForPath(profilePath);
    const deprecated = profilePath !== path || undefined;
    for (const method of METHODS) {
      const operation = pathItem[method as keyof typeof pathItem] as
        | OpenAPIV2.OperationObject
        | undefined;
      if (operation) {
        operation.tags = [tag];
        operation.deprecated = deprecated;
        used.add(tag);
      }
    }
  }

  apiDoc.tags = [
    ...API_TAGS.map(({ name, description }) => ({ name, description })),
    { name: OTHER_TAG, description: "Not yet grouped" },
  ].filter((tag) => used.has(tag.name));

  res.status(200).json(apiDoc);
};
