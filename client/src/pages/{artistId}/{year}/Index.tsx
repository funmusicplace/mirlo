import { useQuery } from "@tanstack/react-query";
import NotFound from "components/404";
import { ArtistButtonLink } from "components/Artist/ArtistButtons";
import FeatureFlag from "components/common/FeatureFlag";
import ShareButton from "components/common/ShareButton";
import YearGridCard from "components/YearGrid/YearGridCard";
import YearGridShareActions from "components/YearGrid/YearGridShareActions";
import {
  queryProfileYearGrid,
  useReorderYearGridMutation,
} from "queries/yearGrids";
import { useTranslation } from "react-i18next";
import { Navigate, useParams } from "react-router-dom";
import useErrorHandler from "services/useErrorHandler";
import { useAuthContext } from "state/AuthContext";
import { withRedirect } from "utils/safeRedirect";
import useArtistQuery from "utils/useArtistQuery";

import { CLIENT_ROOT } from "../../../constants";

const invertedClassName = "bg-(--mi-button-text-color)!";

const ProfileYearGrid: React.FC = () => {
  const { t } = useTranslation("translation", { keyPrefix: "yearGrid" });
  const { artistId: profileSlug = "", year = "" } = useParams();
  const { user } = useAuthContext();
  const errorHandler = useErrorHandler();
  const { mutateAsync: reorder } = useReorderYearGridMutation(
    profileSlug,
    year
  );

  const { data: profile } = useArtistQuery();
  const { data: grid, isError } = useQuery(
    queryProfileYearGrid({ profileSlug, year })
  );

  const isOwner = !!user && !!profile && user.id === profile.userId;

  if (isError) {
    return isOwner ? (
      <Navigate to={`/profile/year/${year}`} replace />
    ) : (
      <NotFound />
    );
  }

  if (!grid || !profile) {
    return null;
  }

  const onReorder = async (ids: number[]) => {
    try {
      await reorder({ profileId: profile.id, grid, ids });
    } catch (e) {
      errorHandler(e);
    }
  };

  return (
    <div className="flex w-full flex-col items-center gap-4 bg-(--mi-tint-x-color) px-4 py-8">
      <YearGridCard
        grid={grid}
        profile={profile}
        className="w-[min(100%,calc((100dvh-12rem)*9/16))] shadow-lg lg:w-[min(100%,calc((100dvh-12rem)*40/21))]"
        isWideOnLarge
        onReorder={isOwner ? onReorder : undefined}
      />
      <div className="flex flex-wrap justify-center gap-2">
        <YearGridShareActions
          profileSlug={profileSlug}
          grid={grid}
          secondaryClassName={invertedClassName}
        />
        <ShareButton
          showLabel
          title={grid.headline || t("defaultHeadline", { year: grid.year })}
          url={`${CLIENT_ROOT}/${profileSlug}/${year}`}
          modalTitle={t("shareTitle", { name: profile.name, year: grid.year })}
        />
        <FeatureFlag flag="yearGrid">
          <ArtistButtonLink
            to={
              user
                ? `/profile/year/${year}`
                : withRedirect("/login", `/profile/year/${year}`)
            }
            variant="outlined"
            className={invertedClassName}
          >
            {t("makeYourOwn")}
          </ArtistButtonLink>
        </FeatureFlag>
      </div>
    </div>
  );
};

export default ProfileYearGrid;
