import { ProfileType } from "@mirlo/prisma/client";

import { AppError } from "./error";

export const PROFILE_CAPABILITIES = [
  "releases",
  "catalogImport",
  "merch",
  "support",
  "tips",
  "fundraisers",
  "posts",
  "roster",
  "tourDates",
  "directMessages",
  "labelMembership",
  "team",
  "subscriberImport",
  "catalogExport",
  "yearGrid",
] as const;

export type ProfileCapability = (typeof PROFILE_CAPABILITIES)[number];

const MUSIC_PROFILE_CAPABILITIES = [
  "releases",
  "merch",
  "support",
  "tips",
  "fundraisers",
  "posts",
  "tourDates",
  "directMessages",
  "team",
  "subscriberImport",
  "catalogExport",
] as const satisfies readonly ProfileCapability[];

export const PROFILE_TYPE_CAPABILITIES = {
  ARTIST: [...MUSIC_PROFILE_CAPABILITIES, "catalogImport", "labelMembership"],
  LABEL: [...MUSIC_PROFILE_CAPABILITIES, "roster"],
  LISTENER: ["posts", "yearGrid"],
} as const satisfies Record<ProfileType, readonly ProfileCapability[]>;

export const capabilitiesForProfileType = (
  type: ProfileType
): ProfileCapability[] => [...PROFILE_TYPE_CAPABILITIES[type]];

export const profileTypeHasCapability = (
  type: ProfileType,
  capability: ProfileCapability
) => capabilitiesForProfileType(type).includes(capability);

export const PROFILE_CAPABILITY_MISSING_CODE = "profile_capability_missing";

export const assertProfileHasCapability = (
  type: ProfileType,
  capability: ProfileCapability
) => {
  if (!profileTypeHasCapability(type, capability)) {
    throw new AppError({
      httpCode: 400,
      description: "This isn't available for this profile.",
      code: PROFILE_CAPABILITY_MISSING_CODE,
    });
  }
};

export const assertProfileUpdateAllowed = (
  profile: { type: ProfileType } | null,
  body: { allowDirectMessages?: unknown; tourDates?: unknown }
) => {
  if (!profile) {
    return;
  }
  if (body.allowDirectMessages === true) {
    assertProfileHasCapability(profile.type, "directMessages");
  }
  if (Array.isArray(body.tourDates) && body.tourDates.length > 0) {
    assertProfileHasCapability(profile.type, "tourDates");
  }
};
