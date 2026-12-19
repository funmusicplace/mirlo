import prisma, { PrismaTransactionClient } from "@mirlo/prisma";

export const removeOwnedFromWishlist = (
  userIds: number | number[],
  owned: { trackGroupIds?: number[]; trackId?: number; merchId?: string },
  tx: PrismaTransactionClient = prisma
) => {
  const { trackGroupIds = [], trackId, merchId } = owned;
  return tx.userWishlistItem.deleteMany({
    where: {
      userId: { in: ([] as number[]).concat(userIds) },
      OR: [
        ...(trackGroupIds.length
          ? [
              { trackGroupId: { in: trackGroupIds } },
              { track: { trackGroupId: { in: trackGroupIds } } },
            ]
          : []),
        ...(trackId ? [{ trackId }] : []),
        ...(merchId ? [{ merchId }] : []),
      ],
    },
  });
};
