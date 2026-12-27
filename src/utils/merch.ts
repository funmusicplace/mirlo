import prisma from "@mirlo/prisma";
import {
  Image,
  Merch,
  MerchImage,
  MerchOption,
  MerchOptionType,
  Prisma,
} from "@mirlo/prisma/client";

import {
  whereForAllProfilesUserCanAddReleasesFor,
  whereForAllProfilesUserCanEdit,
} from "./artist";
import { deleteDownloadableContent } from "./content";
import countryCodesCurrencies from "./country-codes-currencies";
import { AppError } from "./error";
import {
  deleteStoredImage,
  deleteStoredImages,
  storedImageVariantUrl,
} from "./images";

export const assertMerchCanIncludeTrackGroup = async (
  trackGroupId: number,
  merchProfileId: number | undefined,
  userId: number
) => {
  const trackGroup = await prisma.trackGroup.findFirst({
    where: {
      id: trackGroupId,
      OR: [
        { profileId: merchProfileId },
        { paymentToUserId: userId },
        { profile: whereForAllProfilesUserCanEdit(userId) },
        { profile: whereForAllProfilesUserCanAddReleasesFor(userId) },
      ],
    },
  });

  if (!trackGroup) {
    throw new AppError({
      httpCode: 400,
      description:
        "The includePurchaseTrackGroupId must belong to the merch's artist",
    });
  }
};

export const merchImagesInclude = {
  include: { image: true },
  orderBy: { position: "asc" },
} satisfies Prisma.Merch$imagesArgs;

export type MerchImageWithImage = MerchImage & { image: Image };

export const publicMerchArgs = {
  where: {
    isPublic: true,
    deletedAt: null,
  },
  orderBy: [{ order: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
} satisfies Prisma.Profile$merchArgs;

export const merchImageUrl = (
  merchImage: MerchImageWithImage | undefined,
  size: number
) => storedImageVariantUrl(merchImage?.image, size);

export const deleteMerchImage = (merchImage: MerchImageWithImage) =>
  deleteStoredImage(merchImage.image);

export const deleteMerchImages = async (merchId: string) => {
  const images = await prisma.merchImage.findMany({
    where: { merchId },
    include: { image: true },
  });
  await deleteStoredImages(images.map((merchImage) => merchImage.image));
};

export const deleteMerch = async (merchId: string) => {
  await deleteMerchImages(merchId);

  const downloadableContents = await prisma.merchDownloadableContent.findMany({
    where: {
      merchId,
    },
  });

  await Promise.all(
    downloadableContents.map((dc) =>
      deleteDownloadableContent(dc.downloadableContentId)
    )
  );

  await prisma.merch.delete({
    where: {
      id: merchId,
    },
  });
};

// --- Order-resolution helpers for merch purchases ---

const stripeBannedDestinations =
  "AS, CX, CC, CU, HM, IR, KP, MH, FM, NF, MP, PW, SD, SY, UM, VI".split(", ");

export const getStripeShippableCountries = (exclude: string[] = []) =>
  countryCodesCurrencies
    .map((country) => country.countryCode)
    .filter(
      (code) =>
        !stripeBannedDestinations.includes(code) && !exclude.includes(code)
    );

const EU_COUNTRY_CODES = [
  "AT",
  "BE",
  "BG",
  "CY",
  "CZ",
  "DE",
  "DK",
  "EE",
  "ES",
  "FI",
  "FR",
  "GR",
  "HR",
  "HU",
  "IE",
  "IT",
  "LT",
  "LU",
  "LV",
  "MT",
  "NL",
  "PL",
  "PT",
  "RO",
  "SE",
  "SI",
  "SK",
];

export type MerchWithOptionsAndShipping = Merch & {
  optionTypes: (MerchOptionType & { options: MerchOption[] })[];
  shippingDestinations: {
    id: string;
    destinationCountry: string | null;
    costUnit: number;
    costExtraUnit: number;
  }[];
};

/**
 * Validates the buyer's selected option ids against the merch's own option
 * types and returns the resolved options plus their total per-unit price
 * add-on.
 */
export const resolveMerchOptionIds = (
  merch: MerchWithOptionsAndShipping,
  merchOptionIds?: string[]
): { options: MerchOption[]; additionalPricePerUnit: number } => {
  const allOptions = merch.optionTypes.flatMap((ot) => ot.options);
  const options = (merchOptionIds ?? []).filter(Boolean).map((id) => {
    const option = allOptions.find((o) => o.id === id);
    if (!option) {
      throw new AppError({
        httpCode: 400,
        description: `Option ${id} is not valid for this merch item`,
      });
    }
    return option;
  });

  const unanswered = merch.optionTypes.find(
    (ot) =>
      ot.required &&
      ot.options.length > 0 &&
      !ot.options.some((o) => options.some((chosen) => chosen.id === o.id))
  );

  if (unanswered) {
    throw new AppError({
      httpCode: 400,
      description: `You have to choose a ${unanswered.optionName} for this merch item`,
    });
  }

  return {
    options,
    additionalPricePerUnit: options.reduce(
      (sum, o) => sum + (o.additionalPrice ?? 0),
      0
    ),
  };
};

/**
 * Resolves the shipping cost (in cents, for the whole order), the set of
 * country codes valid for that destination (doubles as the `allowedCountries`
 * list for the frontend's address collector), and the matched destination's
 * own country (for display purposes).
 *
 * Assumes a non-empty `shippingDestinations` and a real `shippingDestinationId`
 * — callers must skip this entirely for merch items with no shipping
 * destinations at all (digital items).
 */
export const calculateMerchShippingCost = (
  shippingDestinations: MerchWithOptionsAndShipping["shippingDestinations"],
  shippingDestinationId: string,
  quantity: number
): {
  costCents: number;
  allowedCountries: string[];
  destinationCountry: string | null;
} => {
  const isShippingToEU = EU_COUNTRY_CODES.includes(
    shippingDestinationId.toUpperCase()
  );

  const euCosts = shippingDestinations.find(
    (s) => s.destinationCountry === "EU"
  );

  const destination = isShippingToEU
    ? euCosts && { ...euCosts, destinationCountry: shippingDestinationId }
    : shippingDestinations.find((s) => s.id === shippingDestinationId);

  if (!destination) {
    throw new AppError({
      httpCode: 400,
      description:
        "Supplied destination isn't a valid destination for the seller",
    });
  }

  let allowedCountries = [destination.destinationCountry as string];

  if (!destination.destinationCountry) {
    const specificShippingCosts = shippingDestinations.filter(
      (d) => d.destinationCountry !== ""
    );

    allowedCountries = getStripeShippableCountries(
      specificShippingCosts.map((d) => d.destinationCountry as string)
    );
  }

  const costCents =
    (destination.costUnit ?? 0) +
    (quantity > 1 ? (quantity - 1) * (destination.costExtraUnit ?? 0) : 0);

  return {
    costCents,
    allowedCountries,
    destinationCountry: destination.destinationCountry ?? null,
  };
};

/**
 * Throws 400 if the merch item is sold out or the quantity exceeds stock.
 * Selected options that track stock are checked; if none do, the item's own
 * stock is. Takes the resolved options from `resolveMerchOptionIds` rather
 * than option ids.
 */
export const checkMerchStock = (
  merch: MerchWithOptionsAndShipping,
  options: MerchOption[],
  quantity: number
) => {
  if (merch.quantityRemaining === 0) {
    throw new AppError({
      httpCode: 400,
      description: "This merch item is sold out",
    });
  }

  const hasStockedOption = options.some((o) => o.quantityRemaining !== null);

  if (
    !hasStockedOption &&
    merch.quantityRemaining !== null &&
    quantity > merch.quantityRemaining
  ) {
    throw new AppError({
      httpCode: 400,
      description: `Only ${merch.quantityRemaining} of this merch item left in stock`,
    });
  }

  const outOfStock = options.find(
    (o) => o.quantityRemaining !== null && quantity > o.quantityRemaining
  );

  if (outOfStock) {
    throw new AppError({
      httpCode: 400,
      description: `Only ${outOfStock.quantityRemaining} of option ${outOfStock.name} left in stock`,
    });
  }
};

/**
 * Decrements stock after a successful purchase — the selected options' stock
 * if any of them track it, otherwise the merch item's own stock. Uses Prisma's
 * atomic `decrement` so each target gets a single update, with no read/write
 * race.
 */
export const decrementMerchStock = async (
  merchId: string,
  optionIds: string[],
  quantity: number
) => {
  if (optionIds.length > 0) {
    const { count } = await prisma.merchOption.updateMany({
      where: { id: { in: optionIds }, quantityRemaining: { not: null } },
      data: { quantityRemaining: { decrement: quantity } },
    });
    if (count > 0) {
      return;
    }
  }

  await prisma.merch.updateMany({
    where: { id: merchId, quantityRemaining: { not: null } },
    data: { quantityRemaining: { decrement: quantity } },
  });
};
