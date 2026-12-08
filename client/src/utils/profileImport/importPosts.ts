import {
  postImageAttrs,
  uploadPostImage,
  UploadedPostImage,
} from "components/common/TextEditor/uploadPostImage";
import { compact, uniq } from "lodash";
import api from "services/api";

import {
  ImportedReleaseRecord,
  importSlug,
  isDoneWith,
} from "./importedReleaseRecords";
import { fileFromEntry } from "./importEntries";
import { rethrowRunError } from "./importErrors";
import { ImportPost, ImportPostTier } from "./importPlan";

const DEFAULT_POST_SLUG = "post";

type ImportedPostRecord = {
  postId: number;
  origin: string;
  completedAt: string | null;
};

export type PostReport = {
  title: string;
  failed: boolean;
  keptAsDraft: boolean;
  alreadyImported?: boolean;
};

type ProfileTier = { id: number; name: string; isDefaultTier: boolean };

type ImportedReleaseLink = {
  id: number;
  tracks: { id: number; order: number; title: string | null }[];
};

type PostContext = {
  artistId: number;
  tiers: ProfileTier[];
  releaseLinks: Map<string, ImportedReleaseLink>;
  signal: AbortSignal;
};

const findTier = (tiers: ProfileTier[], tier: ImportPostTier) =>
  tier.isFollowTier
    ? tiers.find((candidate) => candidate.isDefaultTier)
    : tiers.find(
        (candidate) => !candidate.isDefaultTier && candidate.name === tier.name
      );

export const postAudience = (post: ImportPost, tiers: ProfileTier[]) => {
  if (post.tiers.length > 0) {
    const found = post.tiers.map((tier) => findTier(tiers, tier));
    return {
      tierIds: found.flatMap((tier) => (tier ? [tier.id] : [])),
      minimumTierId: undefined,
      allFound: found.every((tier) => !!tier),
    };
  }
  const minimum =
    post.minimumTier && !post.minimumTier.isFollowTier
      ? findTier(tiers, post.minimumTier)
      : undefined;
  return {
    tierIds: [],
    minimumTierId: minimum?.id,
    allFound: !post.minimumTier || post.minimumTier.isFollowTier || !!minimum,
  };
};

const relinkedPlayer = (
  src: string,
  post: ImportPost,
  links: Map<string, ImportedReleaseLink>
) => {
  const player = post.players.find((candidate) => candidate.src === src);
  const release = player ? links.get(player.releaseOrigin) : undefined;
  if (!player || !release) {
    return null;
  }
  if (player.type === "trackGroup") {
    return `/widget/trackGroup/${release.id}`;
  }
  const match = release.tracks.find(
    (candidate) =>
      candidate.order === player.order &&
      (!player.title || candidate.title === player.title)
  );
  return match ? `/widget/track/${match.id}` : null;
};

const contentDocument = (post: ImportPost) =>
  new DOMParser().parseFromString(
    `<body>${post.content ?? ""}</body>`,
    "text/html"
  );

export const importedContent = (
  post: ImportPost,
  uploaded: Map<string, UploadedPostImage>,
  links: Map<string, ImportedReleaseLink>
) => {
  const doc = contentDocument(post);
  doc.querySelectorAll("img").forEach((img) => {
    const image = uploaded.get(img.getAttribute("src") ?? "");
    img.removeAttribute("data-image-id");
    if (image) {
      Object.entries(postImageAttrs(image)).forEach(([name, value]) =>
        img.setAttribute(name, value)
      );
    }
  });
  doc.querySelectorAll("iframe[src]").forEach((iframe) => {
    const relinked = relinkedPlayer(
      iframe.getAttribute("src") ?? "",
      post,
      links
    );
    if (relinked) {
      iframe.setAttribute("src", relinked);
    }
  });
  return doc.body.innerHTML;
};

const imagePaths = (post: ImportPost) =>
  uniq(
    compact([
      ...Array.from(contentDocument(post).querySelectorAll("img"))
        .map((img) => img.getAttribute("src") ?? "")
        .filter((src) => post.files.has(src)),
      post.featuredImage,
    ])
  );

const uploadImages = async (
  postId: number,
  post: ImportPost,
  signal: AbortSignal
) => {
  const uploaded = new Map<string, UploadedPostImage>();
  for (const path of imagePaths(post)) {
    signal.throwIfAborted();
    const entry = post.files.get(path);
    if (entry) {
      uploaded.set(
        path,
        await uploadPostImage(postId, await fileFromEntry(entry))
      );
    }
  }
  return uploaded;
};

const createPost = async (post: ImportPost, context: PostContext) => {
  const audience = postAudience(post, context.tiers);
  const { result } = await api.post<unknown, { result: { id: number } }>(
    `manage/artists/${context.artistId}/posts`,
    {
      title: post.title,
      publishedAt: post.publishedAt,
      isPublic: post.isPublic,
      shouldSendEmail: post.shouldSendEmail ?? undefined,
      urlSlug: importSlug(post.urlSlug || post.title) || DEFAULT_POST_SLUG,
      importOrigin: post.origin,
      alreadyPublished: !post.isDraft,
      minimumSubscriptionTierId: audience.minimumTierId,
      postSubscriptionTierIds: audience.tierIds,
    }
  );
  return result.id;
};

const fillPost = async (
  postId: number,
  post: ImportPost,
  context: PostContext
) => {
  const uploaded = await uploadImages(postId, post, context.signal);
  const featured = post.featuredImage
    ? uploaded.get(post.featuredImage)
    : undefined;
  if (featured) {
    await api.put(`manage/posts/${postId}/featuredImage`, {
      featuredImageId: featured.imageId,
    });
  }
  context.signal.throwIfAborted();
  await api.put(`manage/posts/${postId}`, {
    title: post.title,
    content: importedContent(post, uploaded, context.releaseLinks),
    publishedAt: post.publishedAt,
    featuredImageCredit: post.featuredImageCredit ?? undefined,
  });
};

const importPost = async (
  post: ImportPost,
  record: ImportedPostRecord | undefined,
  context: PostContext
): Promise<PostReport> => {
  const report: PostReport = {
    title: post.title,
    failed: false,
    keptAsDraft: false,
  };
  if (record && isDoneWith(record)) {
    return { ...report, alreadyImported: true };
  }
  try {
    const { allFound } = postAudience(post, context.tiers);
    const postId = record?.postId ?? (await createPost(post, context));
    await fillPost(postId, post, context);
    context.signal.throwIfAborted();
    await api.put(
      `manage/artists/${context.artistId}/importedPosts/${postId}/complete`,
      post.isDraft || !allFound ? {} : { publish: true }
    );
    report.keptAsDraft = !post.isDraft && !allFound;
  } catch (e) {
    if (context.signal.aborted) {
      throw e;
    }
    rethrowRunError(e);
    report.failed = true;
  }
  return report;
};

const releaseLinks = async (artistId: number) => {
  const [{ results: records }, { results: releases }] = await Promise.all([
    api.getMany<ImportedReleaseRecord>(
      `manage/artists/${artistId}/importedReleases`
    ),
    api.getMany<ImportedReleaseLink>(`manage/artists/${artistId}/trackGroups`),
  ]);
  const links = new Map<string, ImportedReleaseLink>();
  for (const record of records) {
    const release = releases.find((item) => item.id === record.trackGroupId);
    if (release) {
      links.set(record.origin, release);
    }
  }
  return links;
};

export const importPosts = async ({
  posts,
  artistId,
  signal,
  onPost,
  onReport,
}: {
  posts: ImportPost[];
  artistId: number;
  signal: AbortSignal;
  onPost: (index: number, title: string) => void;
  onReport: (report: PostReport) => void;
}): Promise<PostReport[]> => {
  if (posts.length === 0) {
    return [];
  }
  const [{ results: tiers }, links, { results: records }] = await Promise.all([
    api.getMany<ProfileTier>(
      `manage/artists/${artistId}/subscriptionTiers?includeDefault=true`
    ),
    releaseLinks(artistId),
    api.getMany<ImportedPostRecord>(`manage/artists/${artistId}/importedPosts`),
  ]);
  const context: PostContext = {
    artistId,
    tiers,
    releaseLinks: links,
    signal,
  };
  const reports: PostReport[] = [];
  for (const [index, post] of posts.entries()) {
    signal.throwIfAborted();
    onPost(index, post.title);
    const report = await importPost(
      post,
      records.find((record) => record.origin === post.origin),
      context
    );
    reports.push(report);
    onReport(report);
  }
  return reports;
};
