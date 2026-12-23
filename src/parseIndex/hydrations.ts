import * as cheerio from "cheerio";

import { serializeProfile } from "../serializers/artist";
import { serializePost } from "../serializers/post";
import { processSingleTrack } from "../serializers/track";
import { processSingleTrackGroup } from "../serializers/trackGroup";
import { payeePayments } from "../utils/payments/payee";

/**
 * JSON.stringify, with "<" escaped so a value containing "</script>" can't
 * close the tag early. JSON.parse turns "\u003c" back into "<".
 */
export const serializeForScript = (data: unknown) =>
  JSON.stringify(data).replace(/</g, "\\u003c");

export type HydrationData = {
  scriptId: string;
  objectId: string | number;
  data: any;
  artistId?: string | number;
};
/**
 * Appends a hydration script to the head with data-object-id and data-injected-at attributes
 * to avoid parsing the JSON blob to determine object matching or injection timing
 */
export const appendHydrationScript = (
  $: cheerio.CheerioAPI,
  scriptId: string,
  objectId: string | number,
  data: any,
  artistId?: string | number
) => {
  try {
    const injectedAt = new Date().toISOString();
    $("head").append(
      $("<script>")
        .attr({
          id: scriptId,
          type: "application/json",
          "data-object-id": `${objectId}`,
          "data-injected-at": injectedAt,
          "data-artist-id": artistId ? `${artistId}` : null,
        })
        .text(serializeForScript(data))
    );
  } catch (err) {
    console.error(
      `Error appending hydration script ${scriptId}:${objectId}`,
      err
    );
  }
};

/**
 * Register a hydration to be applied after route handling
 */
export const registerHydration = (
  hydrations: HydrationData[],
  scriptId: string,
  objectId: string | number,
  data: any,
  artistId?: string | number
) => {
  hydrations.push({
    scriptId,
    objectId,
    data,
    artistId,
  });
};

/**
 * Helper to register track hydration
 */
export const registerTrackHydration = (
  hydrations: HydrationData[],
  track: Parameters<typeof processSingleTrack>[0]
) => {
  registerHydration(hydrations, "__MIRLO_TRACK__", track.id, {
    track: processSingleTrack(track),
  });
};

/**
 * Helper to register trackgroup hydration
 */
export const registerTrackGroupHydration = (
  hydrations: HydrationData[],
  trackGroup: Parameters<typeof processSingleTrackGroup>[0]
) => {
  registerHydration(hydrations, "__MIRLO_TRACKGROUP__", trackGroup.urlSlug, {
    trackGroup: processSingleTrackGroup(trackGroup, {}),
  });
};

/**
 * Helper to register post hydration. Callers should pass the same
 * purchase / visibility args as `/v1/posts/{id}` (via postAccess helpers).
 */
export const registerPostHydration = (
  hydrations: HydrationData[],
  post: Parameters<typeof serializePost>[0],
  userTrackGroupPurchases?: Parameters<typeof serializePost>[1],
  userTrackPurchases?: Parameters<typeof serializePost>[2],
  canSeeContent?: Parameters<typeof serializePost>[3]
) => {
  registerHydration(hydrations, "__MIRLO_POST__", post.urlSlug ?? post.id, {
    post: serializePost(
      post,
      userTrackGroupPurchases,
      userTrackPurchases,
      canSeeContent
    ),
  });
};

/**
 * Helper to register artist hydration
 */
export const registerProfileHydration = (
  hydrations: HydrationData[],
  profile: any,
  options?: { partial?: boolean }
) => {
  if (options?.partial) {
    registerHydration(hydrations, "__MIRLO_ARTIST__", profile.urlSlug, {
      artist: {
        ...serializeProfile({
          ...profile,
          trackGroups: [],
          merch: [],
          posts: [],
        }),
        payments: payeePayments({ profile }),
      },
      partial: true,
    });
    return;
  }
  registerHydration(hydrations, "__MIRLO_ARTIST__", profile.urlSlug, {
    artist: {
      ...serializeProfile(profile),
      payments: payeePayments({ profile }),
    },
  });
};
