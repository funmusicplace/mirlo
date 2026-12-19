const MUSIC_PROFILE_CAPABILITIES: ProfileCapability[] = [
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
];

export const ARTIST_CAPABILITIES: ProfileCapability[] = [
  ...MUSIC_PROFILE_CAPABILITIES,
  "catalogImport",
  "labelMembership",
];

export const LABEL_CAPABILITIES: ProfileCapability[] = [
  ...MUSIC_PROFILE_CAPABILITIES,
  "roster",
];

export const LISTENER_CAPABILITIES: ProfileCapability[] = ["posts", "yearGrid"];
