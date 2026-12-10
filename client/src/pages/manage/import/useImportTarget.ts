import { useQuery } from "@tanstack/react-query";
import {
  queryManagedArtistSubscriptionTiers,
  queryManagedArtistTrackGroups,
} from "queries";
import { queryImportedReleases } from "queries/profileImport";
import { useSearchParams } from "react-router-dom";
import { useAuthContext } from "state/AuthContext";
import {
  deletedBefore,
  ImportedReleaseRecord,
  slugConflicts,
} from "utils/profileImport/importedReleaseRecords";
import { ImportPlan } from "utils/profileImport/importPlan";
import {
  ExistingImportTarget,
  ImportedProfile,
} from "utils/profileImport/runImport";

const useExistingTarget = (
  importedProfile: ImportedProfile | undefined
): ExistingImportTarget | undefined => {
  const { user } = useAuthContext();
  const [searchParams] = useSearchParams();
  const requestedId = Number(searchParams.get("artistId"));
  const profile =
    importedProfile ??
    (user?.artists ?? []).find(
      (artist) => artist.type !== "LABEL" && artist.id === requestedId
    );
  return profile
    ? { kind: "existing", artistId: profile.id, name: profile.name }
    : undefined;
};

const conflictKeys = (
  plan: ImportPlan | undefined,
  releases: { urlSlug?: string }[] | undefined,
  records: ImportedReleaseRecord[] | undefined
) =>
  plan && releases && records
    ? slugConflicts(plan.releases, releases, records).map(
        (release) => release.key
      )
    : [];

const useImportTarget = (
  plan: ImportPlan | undefined,
  importedProfile: ImportedProfile | undefined
) => {
  const existingTarget = useExistingTarget(importedProfile);
  const artistId = existingTarget?.artistId;
  const releases = useQuery(queryManagedArtistTrackGroups({ artistId }));
  const records = useQuery(queryImportedReleases({ artistId }));
  const tiers = useQuery(queryManagedArtistSubscriptionTiers({ artistId }));

  return {
    existingTarget,
    conflicts: conflictKeys(plan, releases.data?.results, records.data),
    deleted:
      plan && records.data
        ? deletedBefore(plan.releases, records.data).map(
            (release) => release.key
          )
        : [],
    canGrantToSubscribers: !!tiers.data?.results.some(
      (tier) => tier.autoPurchaseAlbums
    ),
    isLoading: releases.isLoading || records.isLoading || tiers.isLoading,
  };
};

export default useImportTarget;
