import { convertMetaData, parse } from "components/ManageArtist/utils";
import { pick } from "lodash";
import api from "services/api";
import { normalizeArtistName } from "utils/artist";
import { sendTrackAudio } from "utils/tracks";

import { fileFromEntry } from "./importEntries";
import { rethrowRunError } from "./importErrors";
import {
  ImportArtistCredit,
  ImportIdentity,
  ImportRelease,
  ImportSource,
  ImportTrack,
} from "./importPlan";

const isIdentityName = (identity: ImportIdentity, name: string) =>
  identity.names.some(
    (candidate) => normalizeArtistName(candidate) === normalizeArtistName(name)
  );

const isProfileCredit = (
  identity: ImportIdentity,
  credit: ImportArtistCredit
) => credit.isProfile ?? isIdentityName(identity, credit.name);

const profileLink = (identity: ImportIdentity) => ({
  artistName: identity.name,
  artistId: identity.artistId,
});

export const releaseArtists = (
  release: ImportRelease,
  identity: ImportIdentity
) => {
  if (
    release.artists.length === 0 ||
    (release.artists.length === 1 &&
      isProfileCredit(identity, release.artists[0]))
  ) {
    return undefined;
  }
  return release.artists.map((credit) =>
    isProfileCredit(identity, credit)
      ? profileLink(identity)
      : { artistName: credit.name }
  );
};

const trackArtists = (
  track: ImportTrack,
  source: ImportSource,
  tagged: ReturnType<typeof convertMetaData>,
  identity: ImportIdentity
) =>
  source === "faircamp" && track.artists.length === 0
    ? tagged.trackArtists.map((credit) =>
        credit.artistName && isIdentityName(identity, credit.artistName)
          ? { ...credit, ...profileLink(identity) }
          : credit
      )
    : track.artists.map((credit, order) => ({
        ...(isProfileCredit(identity, credit)
          ? profileLink(identity)
          : { artistName: credit.name }),
        role: credit.role ?? undefined,
        appearsAs: credit.appearsAs ?? "MAIN",
        order,
      }));

const setTrackRights = async (
  trackId: number,
  track: ImportTrack,
  licenses: License[]
) => {
  const license = licenses.find(
    (candidate) => candidate.short === track.license
  );
  if (!track.iswc && !license) {
    return;
  }
  try {
    await api.put(`manage/tracks/${trackId}`, {
      iswc: track.iswc ?? undefined,
      licenseId: license?.id,
    });
  } catch (e) {
    rethrowRunError(e);
  }
};

export const uploadTrack = async ({
  trackGroupId,
  track,
  release,
  source,
  identity,
  licenses,
}: {
  trackGroupId: number;
  track: ImportTrack;
  release: ImportRelease;
  source: ImportSource;
  identity: ImportIdentity;
  licenses: License[];
}) => {
  const file = await fileFromEntry(track.audio!);
  const [parsed] = await parse([file]);
  const tagged = convertMetaData(parsed, 0, {
    tracks: [],
    releaseArtists: release.artists.map((credit) => ({
      name: credit.name,
      artistId: isProfileCredit(identity, credit)
        ? identity.artistId
        : undefined,
    })),
  });
  const metadata = pick(tagged.metadata, ["format", "common"]);
  delete metadata.common?.picture;

  const response = await api.post<
    unknown,
    { result: { id: number }; uploadUrl: string | null }
  >("manage/tracks", {
    title: track.title ?? tagged.title,
    filename: file.name,
    metadata,
    trackGroupId,
    order: track.order,
    lyrics: track.lyrics ?? tagged.lyrics?.join("\n"),
    isrc: track.isrc ?? tagged.isrc,
    description: track.description ?? undefined,
    minPrice: track.minPrice ?? undefined,
    allowIndividualSale: track.allowIndividualSale ?? undefined,
    isPreview: track.isPreview ?? undefined,
    trackArtists: trackArtists(track, source, tagged, identity),
  });
  const trackId = response.result.id;
  try {
    await sendTrackAudio(trackId, file, response.uploadUrl);
  } catch (e) {
    await api.delete(`manage/tracks/${trackId}`).catch(() => undefined);
    throw e;
  }
  await setTrackRights(trackId, track, licenses);
};
