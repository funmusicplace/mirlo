import {
  Track,
  TrackArtist,
  TrackGroup,
  Post,
  Profile,
} from "@mirlo/prisma/client";
import { escape } from "lodash";
import RSS from "rss";

import { getClient } from "./getClient";
import { markdownAsHtml } from "./post";
import {
  ReleaseArtistRow,
  releaseArtistText,
  trackArtistTextForRelease,
} from "./releaseArtists";
import { isArtist, isPost, isTrack, isTrackGroup } from "./typeguards";

type FeedArtistRef = { name: string; urlSlug: string; id: number } | null;

type FeedTrackGroup = Omit<TrackGroup, "profileId"> & {
  artistId?: number;
  artist: FeedArtistRef;
  tags?: string[];
  trackGroupArtists?: ReleaseArtistRow[];
};

type FeedTrack = Track & {
  trackGroup: FeedTrackGroup | null;
};

type FeedPost = Omit<Post, "profileId"> & {
  artistId?: number;
  artist: FeedArtistRef;
};

type FeedItem =
  | FeedTrackGroup
  | FeedTrack
  | FeedPost
  | Omit<Profile, "apPrivateKey">;

const trackDescription = (
  track: FeedTrack,
  tg: FeedTrackGroup | null,
  artistName: string
) => {
  if (track.description) {
    return markdownAsHtml(track.description);
  }
  return tg?.title
    ? `A track from "${escape(tg.title)}" by ${escape(artistName)}.`
    : `A track by ${escape(artistName)}.`;
};

const trackItem = (track: FeedTrack, appUrl?: string): RSS.ItemOptions => {
  const tg = track.trackGroup;
  const artistName = trackArtistTextForRelease(
    (track as { trackArtists?: TrackArtist[] }).trackArtists ?? [],
    tg?.trackGroupArtists ?? [],
    { name: tg?.artist?.name ?? "an artist" }
  );
  return {
    title: track.title
      ? `${track.title} by ${artistName}`
      : `A track by ${artistName}`,
    description: trackDescription(track, tg, artistName),
    url: tg?.artist
      ? `${appUrl}/${tg.artist.urlSlug}/release/${tg.urlSlug}/tracks/${track.id}`
      : `${appUrl}/`,
    date: track.createdAt,
    categories: tg?.tags ?? [],
  };
};

const trackGroupItem = (
  tg: FeedTrackGroup,
  appUrl?: string
): RSS.ItemOptions => {
  const releaseArtistName = releaseArtistText(tg.trackGroupArtists ?? [], {
    name: tg.artist?.name,
  });
  return {
    title: tg.title
      ? `${tg.title} by ${releaseArtistName}`
      : `A release by ${releaseArtistName}`,
    description: tg.about
      ? markdownAsHtml(tg.about)
      : `<h2>A release by artist ${escape(releaseArtistName)}.</h2>`,
    url: `${appUrl}/${tg.artist?.urlSlug}/release/${tg.urlSlug}`,
    date: tg.releaseDate ?? tg.createdAt,
    categories: tg.tags ?? [],
  };
};

const postItem = (post: FeedPost, appUrl?: string): RSS.ItemOptions => ({
  title: post.title
    ? `${post.title} by ${post.artist?.name}`
    : `A post by ${post.artist?.name}`,
  description: markdownAsHtml(post.content),
  url: `${appUrl}/${post.artist?.urlSlug}/posts/${post.urlSlug ?? post.id}`,
  date: post.publishedAt,
});

const artistItem = (
  profile: Omit<Profile, "apPrivateKey">,
  appUrl: string | undefined,
  instanceName: string
): RSS.ItemOptions => ({
  title: profile.name,
  description: profile.bio
    ? markdownAsHtml(profile.bio)
    : `An artist on ${instanceName}`,
  url: `${appUrl}/${profile.urlSlug}`,
  date: new Date(),
});

const feedItem = (
  p: FeedItem,
  appUrl: string | undefined,
  instanceName: string
): RSS.ItemOptions | null => {
  if (isTrack(p)) {
    return trackItem(p, appUrl);
  }
  if (isTrackGroup(p)) {
    return trackGroupItem(p as FeedTrackGroup, appUrl);
  }
  if (isPost(p)) {
    return postItem(p as FeedPost, appUrl);
  }
  if (isArtist(p)) {
    return artistItem(p, appUrl, instanceName);
  }
  return null;
};

export const turnItemsIntoRSS = async (
  feedDetails: {
    name: string;
    description?: string | null;
    apiEndpoint: string;
    clientUrl: string;
    imageUrl?: string | null;
    instanceName: string;
  },
  zipped: FeedItem[]
) => {
  // TODO: probably want to convert this to some sort of module
  const client = await getClient();
  const appUrl = client?.applicationUrl;

  const feed = new RSS({
    title: `${feedDetails.name} Feed`,
    description: feedDetails.description ?? "",
    feed_url: `${process.env.API_DOMAIN}/v1/${feedDetails.apiEndpoint}?format=rss`,
    site_url: `${appUrl}/${feedDetails.clientUrl}`,
    ...(feedDetails.imageUrl ? { image_url: feedDetails.imageUrl } : {}),
  });

  for (const p of zipped) {
    const item = feedItem(p, appUrl, feedDetails.instanceName);
    if (item) {
      feed.item(item);
    }
  }
  return feed;
};
