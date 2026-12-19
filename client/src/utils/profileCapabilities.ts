export const PRICING_CAPABILITIES: ProfileCapability[] = ["releases", "merch"];

export const FUNDRAISER_CAPABILITIES: ProfileCapability[] = ["fundraisers"];

export const SELLING_CAPABILITIES: ProfileCapability[] = [
  "releases",
  "merch",
  "support",
  "tips",
  "fundraisers",
];

export const profileHasCapability = (
  profile: Pick<Artist, "capabilities"> | undefined,
  capability: ProfileCapability
) => profile?.capabilities?.includes(capability) ?? false;

export const profileHasAnyCapability = (
  profile: Pick<Artist, "capabilities"> | undefined,
  capabilities: readonly ProfileCapability[]
) =>
  capabilities.some((capability) => profileHasCapability(profile, capability));

export const profileCanSell = (
  profile: Pick<Artist, "capabilities"> | undefined
) => profileHasAnyCapability(profile, SELLING_CAPABILITIES);

export const profileLacksCapability = (
  profile: Pick<Artist, "capabilities"> | undefined,
  capability: ProfileCapability
) => !!profile?.capabilities && !profile.capabilities.includes(capability);

export const profileLacksAllCapabilities = (
  profile: Pick<Artist, "capabilities"> | undefined,
  capabilities: readonly ProfileCapability[]
) =>
  capabilities.every((capability) =>
    profileLacksCapability(profile, capability)
  );
