import prisma from "@mirlo/prisma";

export const isAdminSecondFactorRequired = async () =>
  (
    await prisma.settings.findFirst({
      select: { adminSecondFactorRequired: true },
    })
  )?.adminSecondFactorRequired ?? false;
