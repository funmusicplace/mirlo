import prisma from "@mirlo/prisma";

export const getAdminSecondFactorRequirement = async () =>
  (
    await prisma.settings.findFirst({
      select: { adminSecondFactorRequired: true },
    })
  )?.adminSecondFactorRequired ?? null;

export const isAdminSecondFactorRequired = async () =>
  (await getAdminSecondFactorRequirement()) !== false;

export const anyAdminHasSecondFactor = async () =>
  (await prisma.user.count({
    where: {
      isAdmin: true,
      OR: [
        { totpSecret: { not: null } },
        { webauthnCredentials: { some: {} } },
      ],
    },
  })) > 0;
