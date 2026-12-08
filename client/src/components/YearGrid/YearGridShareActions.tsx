import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArtistButton } from "components/Artist/ArtistButtons";
import {
  queryProfileYearGrid,
  queryYearGridImageFile,
} from "queries/yearGrids";
import React from "react";
import { useTranslation } from "react-i18next";
import { BsDownload, BsShare } from "react-icons/bs";
import useErrorHandler from "services/useErrorHandler";

import { CLIENT_ROOT } from "../../constants";

const canShareFiles = () =>
  typeof navigator !== "undefined" &&
  typeof navigator.canShare === "function" &&
  navigator.canShare({
    files: [new File([], "grid.png", { type: "image/png" })],
  });

const isAbort = (e: unknown) => e instanceof Error && e.name === "AbortError";

const YearGridImageActions: React.FC<{
  imageUrl: string;
  fileName: string;
  text: string;
}> = ({ imageUrl, fileName, text }) => {
  const { t } = useTranslation("translation", { keyPrefix: "yearGrid" });
  const queryClient = useQueryClient();
  const errorHandler = useErrorHandler();
  const [canShare] = React.useState(canShareFiles);
  const fileQuery = queryYearGridImageFile({ url: imageUrl, fileName });
  const { isFetching } = useQuery(
    queryYearGridImageFile({ url: imageUrl, fileName }, canShare)
  );

  const share = async () => {
    try {
      const file = await queryClient.fetchQuery(fileQuery);
      await navigator.share({ files: [file], text });
    } catch (e) {
      if (!isAbort(e)) {
        errorHandler(e);
      }
    }
  };

  const download = async () => {
    try {
      const file = await queryClient.fetchQuery(fileQuery);
      const href = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = href;
      link.download = fileName;
      link.click();
      URL.revokeObjectURL(href);
    } catch (e) {
      errorHandler(e);
    }
  };

  return (
    <>
      {canShare && (
        <ArtistButton
          onClick={share}
          isLoading={isFetching}
          startIcon={<BsShare />}
        >
          {t("shareImage")}
        </ArtistButton>
      )}
      <ArtistButton
        variant="outlined"
        onClick={download}
        startIcon={<BsDownload />}
      >
        {t("downloadImage")}
      </ArtistButton>
    </>
  );
};

const YearGridShareActions: React.FC<{
  profileSlug: string;
  grid: YearGrid;
}> = ({ profileSlug, grid }) => {
  const { t } = useTranslation("translation", { keyPrefix: "yearGrid" });
  if (!grid.storyImageUrl) {
    return null;
  }
  const text =
    grid.description ||
    grid.headline ||
    t("defaultHeadline", { year: grid.year });
  return (
    <YearGridImageActions
      imageUrl={grid.storyImageUrl}
      fileName={`${profileSlug}-${grid.year}.png`}
      text={`${text} ${CLIENT_ROOT}/${profileSlug}/${grid.year}`}
    />
  );
};

export const PublishedYearGridShareActions: React.FC<{
  profileSlug: string;
  year: string;
}> = ({ profileSlug, year }) => {
  const { data: grid } = useQuery(
    queryProfileYearGrid({ profileSlug, year }, { untilImage: true })
  );
  return grid?.storyImageUrl ? (
    <div className="flex flex-wrap gap-2">
      <YearGridShareActions profileSlug={profileSlug} grid={grid} />
    </div>
  ) : null;
};

export default YearGridShareActions;
