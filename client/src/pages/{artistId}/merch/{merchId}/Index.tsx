import { css } from "@emotion/css";
import { useQuery } from "@tanstack/react-query";
import { ArtistButtonLink } from "components/Artist/ArtistButtons";
import Box from "components/common/Box";
import FullPageLoadingSpinner from "components/common/FullPageLoadingSpinner";
import ImageGallery from "components/common/ImageGallery";
import MarkdownContent from "components/common/MarkdownContent";
import { MetaCard } from "components/common/MetaCard";
import SpaceBetweenDiv from "components/common/SpaceBetweenDiv";
import SupportArtistPopUp from "components/common/SupportArtistPopUp";
import PublicTrackGroupListing from "components/common/TrackList/PublicTrackGroupListing";
import WidthContainer from "components/common/WidthContainer";
import MerchButtonPopUp from "components/Merch/MerchButtonPopUp";
import MerchDownloadableContent from "components/Merch/MerchDownloadableContent";
import WishlistMerch from "components/Merch/WishlistMerch";
import ImageWrapper from "components/TrackGroup/ImageWrapper";
import { MerchEmbed } from "components/TrackGroup/TrackGroupEmbed";
import { ItemViewTitle } from "components/TrackGroup/ItemViewTitle";
import { ImageAndDetailsWrapper } from "pages/{artistId}/release/{trackGroupId}/Index";
import { queryArtist, queryMerch, queryUserStripeStatus } from "queries";
import { useTranslation } from "react-i18next";
import { FaPen } from "react-icons/fa";
import { Link, useParams } from "react-router-dom";
import { useAuthContext } from "state/AuthContext";
import {
  canUserEditArtist,
  getArtistManageMerchUrl,
  getReleaseUrl,
} from "utils/artist";

import { bp, coverSizeMax, coverSizeMin } from "../../../../constants";

function Index() {
  const { t } = useTranslation("translation", {
    keyPrefix: "merchDetails",
  });

  const { artistId, merchId } = useParams();
  const { user } = useAuthContext();
  const { data: artist, isLoading: isLoadingArtist } = useQuery(
    queryArtist({ artistSlug: artistId ?? "" })
  );
  const { data: merch, isLoading: isLoadingMerch } = useQuery(
    queryMerch({ merchId: merchId ?? "", artistId: artistId ?? "" })
  );

  const { data: stripeAccountStatus } = useQuery(
    queryUserStripeStatus(artist?.userId ?? 0)
  );

  if (!artist && !isLoadingArtist) {
    return <Box>{t("doesNotExist")}</Box>;
  } else if (!artist) {
    return <FullPageLoadingSpinner />;
  }

  if (!merch && !isLoadingMerch) {
    return <Box>{t("doesNotExist")}</Box>;
  } else if (!merch) {
    return <FullPageLoadingSpinner />;
  }

  const merchDescription =
    merch.description === "" && merch.includePurchaseTrackGroup?.about
      ? merch.includePurchaseTrackGroup.about
      : merch.description;

  const userIsOwner = canUserEditArtist(user, artist);

  return (
    <WidthContainer variant="big" justify="center">
      <MetaCard
        title={merch.title}
        description={t("merchByArtist", {
          artist: merch.artist?.name ?? "an artist",
        })}
        image={merch.images?.[0]?.sizes?.[600]}
      />
      <div
        className={css`
          --cover-size: clamp(
            ${coverSizeMin},
            min(45vw, calc(100dvh - 320px)),
            ${coverSizeMax}
          );

          width: 100%;
          align-items: center;

          td {
            padding: 0rem 0.4rem 0rem 0rem;
            margin: 0.1rem 0rem;
          }

          a {
            color: var(--mi-button-color);
          }

          @media screen and (max-width: ${bp.small}px) {
            td {
              padding: 0.2rem 0.1rem 0.2rem 0rem;
            }
          }
        `}
      >
        <div
          className={css`
            display: flex;
            flex-direction: column;
            justify-content: center;

            @media screen and (max-width: ${bp.small}px) {
              padding-top: 0px;
            }
          `}
        >
          <SpaceBetweenDiv>
            <div>
              <ItemViewTitle title={merch.title} />
              {merch.itemType && (
                <p className="text-sm text-(--mi-secondary-text-color)">
                  {merch.itemType.name}
                </p>
              )}
            </div>
            {userIsOwner && (
              <ArtistButtonLink
                size="compact"
                startIcon={<FaPen />}
                variant="dashed"
                to={getArtistManageMerchUrl(artist.id, merch.id)}
              >
                {t("editMerch")}
              </ArtistButtonLink>
            )}
          </SpaceBetweenDiv>
          <div
            className={css`
              display: flex;
              justify-content: space-between;
              flex-wrap: nowrap;

              @media screen and (max-width: ${bp.small}px) {
                flex-direction: column;
              }
            `}
          >
            <ImageAndDetailsWrapper
              className={css`
                min-width: 45%;
              `}
            >
              <ImageWrapper>
                <ImageGallery images={merch.images} alt={merch.title} />
              </ImageWrapper>
              <div className="flex justify-end items-center my-2 max-md:mt-1">
                <MerchEmbed merch={merch} />
                <WishlistMerch merch={merch} />
              </div>
            </ImageAndDetailsWrapper>
            <div
              className={css`
                flex-direction: column;
                display: flex;
                flex-grow: 1;
                padding: 0 1rem 1rem 1rem;

                > button {
                  margin: 0 1rem;

                  @media screen and (max-width: ${bp.small}px) {
                    margin: 1rem 0 0;
                  }
                }
              `}
            >
              <MerchButtonPopUp merch={merch} artist={artist} />
              <div
                className={css`
                  margin: 1rem 1rem 0 1rem;
                  @media screen and (max-width: ${bp.small}px) {
                    max-width: 100%;
                    flex: 100%;
                    margin: 1rem 0 0 0;
                  }
                `}
              >
                <MarkdownContent content={merchDescription} />
              </div>
              {merch.includePurchaseTrackGroup && (
                <Link
                  to={getReleaseUrl(
                    // The trackGroup may belong to a roster artist while the
                    // merch belongs to the label that sells it; build the URL
                    // with the trackGroup's own artist when available so the
                    // link doesn't 404. See #2008.
                    merch.includePurchaseTrackGroup.artist ?? merch.artist,
                    merch.includePurchaseTrackGroup
                  )}
                  className={css`
                    margin: 1rem;

                    @media screen and (max-width: ${bp.small}px) {
                      margin: 0.5rem 0 1rem;
                    }
                  `}
                >
                  {t("merchFor", {
                    album: merch.includePurchaseTrackGroup?.title,
                  })}
                </Link>
              )}
              {merch.includePurchaseTrackGroup && (
                <div
                  className={css`
                    @media screen and (min-width: ${bp.small}px) {
                      margin-left: 0.5rem;
                      margin-right: 0.5rem;
                    }
                  `}
                >
                  <PublicTrackGroupListing
                    tracks={merch.includePurchaseTrackGroup?.tracks}
                    trackGroup={merch.includePurchaseTrackGroup}
                    size="compact"
                  />
                </div>
              )}
              <MerchDownloadableContent merch={merch} artist={artist} />
            </div>
          </div>
        </div>

        {merch.artist && stripeAccountStatus?.chargesEnabled && (
          <SupportArtistPopUp artist={merch.artist} />
        )}
      </div>
    </WidthContainer>
  );
}

export default Index;
