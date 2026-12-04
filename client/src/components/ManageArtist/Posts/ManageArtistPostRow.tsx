import ArtistRouterLink, {
  ArtistButton,
  ArtistButtonLink,
} from "components/Artist/ArtistButtons";
import Box from "components/common/Box";
import DropdownMenu from "components/common/DropdownMenu";
import { DropdownMenuItemLink } from "components/common/DropdownMenuItem";
import MarkdownWrapper from "components/common/MarkdownWrapper";
import Pill from "components/common/Pill";
import { formatDate } from "components/TrackGroup/ReleaseDate";
import parse from "html-react-parser";
import { TFunction } from "i18next";
import React from "react";
import { useTranslation } from "react-i18next";
import { FaChevronDown, FaChevronUp, FaEdit, FaEye } from "react-icons/fa";
import { getManagePostURLReference, getPostURLReference } from "utils/artist";

import { getPostAudience, PostAudience } from "./postAudience";

type ManageArtistPostRowProps = {
  post: Post;
  artist: Artist;
  tiers: ArtistSubscriptionTier[];
};

const audienceLabel = (
  audience: PostAudience,
  t: TFunction,
  tPostForm: TFunction
) => {
  switch (audience.kind) {
    case "public":
      return t("publicLabel");
    case "followers":
      return t("audienceFollowers");
    case "paid":
      return tPostForm("audiencePaid");
    case "free":
      return tPostForm("audienceFree");
    case "tier":
      return audience.tierName;
    case "tierAndAbove":
      return t("tierAndAbove", { tier: audience.tierName });
    case "tierCount":
      return t("tierCount", { count: audience.count });
  }
};

const PostAudiencePill: React.FC<{
  post: Post;
  tiers: ArtistSubscriptionTier[];
  className?: string;
}> = ({ post, tiers, className }) => {
  const { t } = useTranslation("translation", { keyPrefix: "manageArtist" });
  const { t: tPostForm } = useTranslation("translation", {
    keyPrefix: "postForm",
  });
  const audience = getPostAudience(post, tiers);

  if (!audience) {
    return null;
  }

  const label = audienceLabel(audience, t, tPostForm);

  return (
    <Pill variant="tint" className={className} title={label}>
      {label}
    </Pill>
  );
};

const PostRowActions: React.FC<{
  post: Post;
  artist: Artist;
  isLive: boolean;
}> = ({ post, artist, isLive }) => {
  const { t } = useTranslation("translation", { keyPrefix: "manageArtist" });

  return (
    <div className="flex items-center gap-2">
      <ArtistButtonLink
        to={getManagePostURLReference(post)}
        variant="transparent"
        startIcon={<FaEdit />}
        onlyIcon
      >
        {t("editPost")}
      </ArtistButtonLink>
      {isLive && (
        <ArtistButtonLink
          to={getPostURLReference({ ...post, artist })}
          variant="transparent"
          startIcon={<FaEye />}
          onlyIcon
        >
          {t("viewLive")}
        </ArtistButtonLink>
      )}
    </div>
  );
};

const PostRowMobileMenu: React.FC<{
  post: Post;
  artist: Artist;
  isLive: boolean;
}> = ({ post, artist, isLive }) => {
  const { t } = useTranslation("translation", { keyPrefix: "manageArtist" });

  return (
    <DropdownMenu compact>
      <ul>
        <li>
          <DropdownMenuItemLink
            to={getManagePostURLReference(post)}
            startIcon={<FaEdit />}
          >
            {t("editPost")}
          </DropdownMenuItemLink>
        </li>
        {isLive && (
          <li>
            <DropdownMenuItemLink
              to={getPostURLReference({ ...post, artist })}
              startIcon={<FaEye />}
            >
              {t("viewLive")}
            </DropdownMenuItemLink>
          </li>
        )}
      </ul>
    </DropdownMenu>
  );
};

const ExpandToggle: React.FC<{
  isExpanded: boolean;
  controls: string;
  onToggle: () => void;
  className?: string;
}> = ({ isExpanded, controls, onToggle, className }) => {
  const { t } = useTranslation("translation", { keyPrefix: "manageArtist" });

  return (
    <ArtistButton
      type="button"
      variant="transparent"
      size="compact"
      onlyIcon
      className={className}
      startIcon={isExpanded ? <FaChevronUp /> : <FaChevronDown />}
      aria-expanded={isExpanded}
      aria-controls={controls}
      aria-label={isExpanded ? t("collapseDetails") : t("expandDetails")}
      onClick={onToggle}
    />
  );
};

const PostStatusLabel: React.FC<{ post: Post; isFuture: boolean }> = ({
  post,
  isFuture,
}) => {
  const { t, i18n } = useTranslation("translation", {
    keyPrefix: "manageArtist",
  });

  if (isFuture) {
    return (
      <>
        <strong className="font-bold!">{t("willBePublishedAtLabel")}</strong>{" "}
        {formatDate({
          date: post.publishedAt,
          i18n,
          options: { dateStyle: "short" },
        })}
      </>
    );
  }
  if (post.isDraft) {
    return <>{t("draftLabel")}</>;
  }
  return (
    <>
      <span className="md:hidden">
        {formatDate({
          date: post.publishedAt,
          i18n,
          options: { dateStyle: "short" },
        })}
      </span>
      <span className="max-md:hidden">
        {t("publishedAt", {
          date: formatDate({ date: post.publishedAt, i18n }),
        })}
      </span>
    </>
  );
};

const ManageArtistPostRow: React.FC<ManageArtistPostRowProps> = ({
  post,
  artist,
  tiers,
}) => {
  const { t } = useTranslation("translation", {
    keyPrefix: "manageArtist",
  });
  const [isExpanded, setIsExpanded] = React.useState(false);
  const detailsId = `post-details-${post.id}`;
  const toggleExpanded = () => setIsExpanded((v) => !v);

  const isFuture = new Date(post.publishedAt) > new Date();
  const isLive = !post.isDraft && !isFuture;

  return (
    <Box
      as="li"
      noPadding
      className="relative mb-4 bg-(--mi-button-tint-color) border border-(--mi-tint-x-color) overflow-hidden max-md:p-0!"
    >
      <div className="flex flex-col md:flex-row">
        {post.featuredImage && (
          <div className="hidden md:block md:w-32 md:shrink-0 md:self-stretch relative">
            <img
              src={post.featuredImage.src}
              alt=""
              className="absolute inset-0 w-full h-full object-cover"
            />
          </div>
        )}
        <div className="flex flex-col flex-1 min-w-0 p-3 md:p-2">
          <div className="w-full flex items-center justify-between gap-4">
            <div className="flex-1 min-w-0 flex items-center gap-3 md:gap-4">
              <ExpandToggle
                isExpanded={isExpanded}
                controls={detailsId}
                onToggle={toggleExpanded}
                className="max-md:hidden!"
              />
              {post.featuredImage && (
                <img
                  src={post.featuredImage.src}
                  alt=""
                  className="h-11 w-11 shrink-0 object-cover md:hidden"
                />
              )}
              <ArtistRouterLink
                to={
                  post.isDraft || isFuture
                    ? getManagePostURLReference(post)
                    : getPostURLReference({ ...post, artist })
                }
                className="min-w-0 flex-1 flex flex-col justify-start items-start no-underline! hover:underline!"
              >
                <h2 className="w-full line-clamp-1 md:line-clamp-2 mb-0! pb-1 text-sm! md:text-lg!">
                  {post.title === "" || !post.title ? (
                    <span className="italic">{t("untitledPost")}</span>
                  ) : (
                    post.title
                  )}
                </h2>
                <p className="w-full flex items-center gap-1.5 text-xs text-(--mi-secondary-text-color) mt-0.5">
                  <span className="min-w-0 truncate">
                    <PostStatusLabel post={post} isFuture={isFuture} />
                  </span>
                  <span className="md:hidden min-w-0">
                    <PostAudiencePill
                      post={post}
                      tiers={tiers}
                      className="block! max-w-24 truncate text-xs! leading-none! px-1.5! py-0.5!"
                    />
                  </span>
                </p>
              </ArtistRouterLink>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <div className="max-md:hidden">
                <PostAudiencePill post={post} tiers={tiers} />
              </div>
              <div className="max-md:hidden">
                <PostRowActions post={post} artist={artist} isLive={isLive} />
              </div>
              <div className="md:hidden flex items-center gap-1">
                <PostRowMobileMenu
                  post={post}
                  artist={artist}
                  isLive={isLive}
                />
                <ExpandToggle
                  isExpanded={isExpanded}
                  controls={detailsId}
                  onToggle={toggleExpanded}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
      {isExpanded && (
        <div id={detailsId} className="p-4 border-t border-(--mi-tint-color)">
          <MarkdownWrapper className="line-clamp-5">
            {parse(post.content ?? "")}
          </MarkdownWrapper>
        </div>
      )}
    </Box>
  );
};

export default ManageArtistPostRow;
