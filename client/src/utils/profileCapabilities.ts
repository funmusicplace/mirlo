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
