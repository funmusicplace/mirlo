import prisma from "@mirlo/prisma";

export const isAdminSecondFactorRequired = async () =>
  (
    await prisma.settings.findFirst({
      select: { adminSecondFactorRequired: true },
    })
  )?.adminSecondFactorRequired ?? true;

export const anyAdminHasSecondFactor = async () =>
  (await prisma.user.count({
    where: {
      isAdmin: true,
      disabledAt: null,
      deletedAt: null,
      OR: [
        { totpSecret: { not: null } },
        { webauthnCredentials: { some: {} } },
      ],
    },
  })) > 0;

export const canDecideAdminSecondFactorRequirement = async (
  required: boolean
) => required && !(await anyAdminHasSecondFactor());
