import { useQuery } from "@tanstack/react-query";
import { ArtistButton } from "components/Artist/ArtistButtons";
import SectionActionStrip from "components/common/SectionActionStrip";
import { getPostAudience } from "components/ManageArtist/Posts/postAudience";
import FilterGroup from "components/Profile/UserNotificationFeed/FilterGroup";
import {
  queryManagedArtistPosts,
  queryManagedArtistSubscriptionTiers,
  useCreatePostMutation,
} from "queries";
import React from "react";
import { useTranslation } from "react-i18next";
import { FaPlus } from "react-icons/fa";
import { useNavigate } from "react-router-dom";
import useErrorHandler from "services/useErrorHandler";
import useManagedArtistQuery from "utils/useManagedArtistQuery";
import usePagination from "utils/usePagination";

import { ManageSectionWrapper } from "components/ManageArtist/ManageSectionWrapper";

import ManageArtistPostRow from "components/ManageArtist/Posts/ManageArtistPostRow";

const PAGE_SIZE = 10;

interface PostSectionProps {
  title: string;
  filterName: string;
  posts: Post[];
  total: number;
  PaginationComponent: React.FC<{ amount: number; total: number }>;
  artist: Artist;
  className?: string;
}

const matchesTierFilter = (
  post: Post,
  filter: string,
  tiers: ArtistSubscriptionTier[]
) => {
  if (filter === "all") return true;
  if (filter === "public") return post.isPublic;
  if (filter === "followers") {
    return getPostAudience(post, tiers)?.kind === "followers";
  }
  return !post.isPublic && String(post.minimumSubscriptionTierId) === filter;
};

const PostSection: React.FC<PostSectionProps> = ({
  title,
  filterName,
  posts,
  total,
  PaginationComponent,
  artist,
  className,
}) => {
  const { t } = useTranslation("translation", { keyPrefix: "manageArtist" });
  const [tierFilter, setTierFilter] = React.useState("all");
  const { data: tiersData } = useQuery(
    queryManagedArtistSubscriptionTiers({
      artistId: artist.id,
      includeDefault: true,
    })
  );
  const tiers = tiersData?.results ?? [];

  if (total === 0) return null;

  const tierOptions = [
    { value: "all", label: t("allTiers") },
    { value: "public", label: t("publicLabel") },
    { value: "followers", label: t("audienceFollowers") },
    ...(artist.subscriptionTiers ?? []).map((tier) => ({
      value: String(tier.id),
      label: tier.name,
    })),
  ];
  const filteredPosts = posts.filter((post) =>
    matchesTierFilter(post, tierFilter, tiers)
  );

  return (
    <div className={className}>
      <h2 className="mb-3">{title}</h2>
      <FilterGroup
        legend={t("filterByTier")}
        name={filterName}
        options={tierOptions}
        compact
        value={tierFilter}
        onChange={setTierFilter}
      />
      <ol>
        {filteredPosts.map((p) => (
          <ManageArtistPostRow
            key={p.id}
            post={p}
            artist={artist}
            tiers={tiers}
          />
        ))}
      </ol>
      <PaginationComponent amount={posts.length} total={total} />
    </div>
  );
};

const Index: React.FC<{}> = () => {
  const { t } = useTranslation("translation", {
    keyPrefix: "manageArtist",
  });
  const navigate = useNavigate();
  const errorHandler = useErrorHandler();
  const { data: artist } = useManagedArtistQuery();

  const artistId = artist?.id;

  const { page: draftsPage, PaginationComponent: DraftsPagination } =
    usePagination({ pageSize: PAGE_SIZE, pageParam: "dpage" });
  const { page: queuedPage, PaginationComponent: QueuedPagination } =
    usePagination({ pageSize: PAGE_SIZE, pageParam: "qpage" });
  const { page: publishedPage, PaginationComponent: PublishedPagination } =
    usePagination({ pageSize: PAGE_SIZE, pageParam: "ppage" });

  const { data: draftsData } = useQuery(
    queryManagedArtistPosts(artistId ?? 0, {
      skip: draftsPage * PAGE_SIZE,
      take: PAGE_SIZE,
      isDraft: true,
    })
  );
  const { data: queuedData } = useQuery(
    queryManagedArtistPosts(artistId ?? 0, {
      skip: queuedPage * PAGE_SIZE,
      take: PAGE_SIZE,
      isDraft: false,
      isScheduled: true,
    })
  );
  const { data: publishedData } = useQuery(
    queryManagedArtistPosts(artistId ?? 0, {
      skip: publishedPage * PAGE_SIZE,
      take: PAGE_SIZE,
      isDraft: false,
      isScheduled: false,
    })
  );

  const { mutate: createPost } = useCreatePostMutation();

  const handleCreatePost = React.useCallback(() => {
    if (artistId) {
      createPost(
        { artistId },
        {
          onSuccess: (response) => {
            navigate(`/manage/artists/${artistId}/post/${response.result.id}/`);
          },
          onError: (error) => errorHandler(error),
        }
      );
    }
  }, [artistId, createPost, errorHandler, navigate]);

  if (!artist) {
    return null;
  }

  return (
    <ManageSectionWrapper>
      <SectionActionStrip>
        <ArtistButton
          onClick={handleCreatePost}
          startIcon={<FaPlus />}
          size="compact"
          variant="dashed"
          collapsible
        >
          {t("addNewPost", { artist: artist.name })}
        </ArtistButton>
      </SectionActionStrip>

      <PostSection
        title={t("drafts")}
        filterName="drafts-tier-filter"
        posts={draftsData?.results ?? []}
        total={draftsData?.total ?? 0}
        PaginationComponent={DraftsPagination}
        artist={artist}
        className="mb-8"
      />
      <PostSection
        title={t("queuedPosts")}
        filterName="queued-tier-filter"
        posts={queuedData?.results ?? []}
        total={queuedData?.total ?? 0}
        PaginationComponent={QueuedPagination}
        artist={artist}
        className="mb-8"
      />
      <PostSection
        title={t("publishedPosts")}
        filterName="published-tier-filter"
        posts={publishedData?.results ?? []}
        total={publishedData?.total ?? 0}
        PaginationComponent={PublishedPagination}
        artist={artist}
      />
    </ManageSectionWrapper>
  );
};

export default Index;
