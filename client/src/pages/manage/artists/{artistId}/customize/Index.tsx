import styled from "@emotion/styled";
import { useQueryClient } from "@tanstack/react-query";
import { ArtistButton } from "components/Artist/ArtistButtons";
import {
  SideNavLayout,
  SideNavStickyHead,
  useIsSideNavCollapsed,
} from "components/common/SideNav";
import StickyActionsBar from "components/common/StickyActionsBar";
import DeleteArtist from "components/ManageArtist/DeleteArtist";
import ArtistIdentitySection from "components/ManageArtist/ManageArtistDetails/ArtistIdentitySection";
import ArtistManagers from "components/ManageArtist/ManageArtistDetails/ArtistManagers";
import ArtistPaymentReceiver from "components/ManageArtist/ManageArtistDetails/ArtistPaymentReceiver";
import {
  AppearanceSection,
  MessagesSection,
  SalesSection,
  SocialWebSection,
} from "components/ManageArtist/ManageArtistDetails/CustomizeFormSections";
import CustomizeSectionNav, {
  customizeSectionId,
  CustomizeSectionKey,
  customizeSections,
} from "components/ManageArtist/ManageArtistDetails/CustomizeSectionNav";
import CustomNamesForTabs from "components/ManageArtist/ManageArtistDetails/CustomNamesForTabs";
import ExportPanel from "components/ManageArtist/ManageArtistDetails/ExportPanel";
import LabelConfirmation from "components/ManageArtist/ManageArtistDetails/LabelConfirmation";
import LayoutSettings from "components/ManageArtist/ManageArtistDetails/LayoutSettings";
import ProfileImportPanel from "components/ManageArtist/ManageArtistDetails/ProfileImportPanel";
import { merge } from "lodash";
import { useCreateArtistMutation, useUpdateArtistMutation } from "queries";
import { QUERY_KEY_ARTISTS } from "queries/queryKeys";
import React from "react";
import { FormProvider, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useAuthContext } from "state/AuthContext";
import { useSnackbar } from "state/SnackbarContext";
import { profileHasCapability } from "utils/profileCapabilities";
import useArtistRelationship from "utils/useArtistRelationship";
import useManagedArtistQuery from "utils/useManagedArtistQuery";

import { bp } from "../../../../../constants";

export interface ShareableTrackgroup {
  creatorId: number;
  slug: string;
}

export const ArtistFormSection = styled.div`
  display: flex;
  padding: 2rem !important;
  margin-top: 0.5rem;
  margin-bottom: 1rem;
  background: var(--mi-tint-color);
  gap: 1rem;

  &:first-child {
    margin-top: 0;
  }

  @media (max-width: ${bp.medium}px) {
    flex-direction: column;
    padding: 1rem !important;
    margin-top: 0;
  }
`;

const CUSTOMIZE_FORM_ID = "customize-profile-form";

export type ArtistFormData = {
  name: string;
  bio: string;
  urlSlug: string;
  background: File[];
  avatar: File[];
  activityPub: boolean;
  federatedStreaming: boolean;
  allowDirectMessages: boolean;
  notifyOnSubscriptionEnd: boolean;
  allowFediverseMentions: boolean;
  defaultPlatformFee: number;
  properties: {
    colors: ArtistColors;
    transparentContainer?: boolean;
    tileBackgroundImage?: boolean;
    titles?: {
      releases: string;
      merch: string;
      posts: string;
      support: string;
      supportButton: string;
      roster: string;
      groupName: string;
    };
    tabOrder?: Array<"roster" | "releases" | "posts" | "support" | "merch">;
    releasesPerRow?: number;
  };
};

const generateDefaults = (existing?: Artist) => {
  return {
    name: existing?.name ?? "",
    bio: existing?.bio ?? "",
    urlSlug: existing?.urlSlug ?? "",
    activityPub: existing?.activityPub ?? false,
    federatedStreaming: existing?.federatedStreaming ?? false,
    allowDirectMessages: existing?.allowDirectMessages ?? true,
    notifyOnSubscriptionEnd: existing?.notifyOnSubscriptionEnd ?? false,
    allowFediverseMentions: existing?.allowFediverseMentions ?? true,
    defaultPlatformFee: existing?.defaultPlatformFee ?? 10,
    shortDescription: existing?.shortDescription ?? "",
    maxFreePlays: existing?.maxFreePlays,
    properties: merge(
      {
        colors: {
          button: "#be3455",
          buttonText: "#ffffff",
          background: "#ffffff",
          text: "#000000",
        },
        titles: {
          releases: "Releases",
          merch: "Merch",
          posts: "Posts",
          support: "Support",
          supportButton: "Support",
          roster: "Roster",
        },
        releasesPerRow: 3,
      },
      existing?.properties ?? {}
    ),
  };
};

export const Index: React.FC = () => {
  const { t } = useTranslation("translation", { keyPrefix: "artistForm" });
  const snackbar = useSnackbar();
  const { user } = useAuthContext();
  const userId = user?.id;
  const { data: artist, refetch: refetchArtist } = useManagedArtistQuery();
  const { hasOwnerRights } = useArtistRelationship(artist);
  const isSideNavCollapsed = useIsSideNavCollapsed();

  const methods = useForm<ArtistFormData>({
    defaultValues: generateDefaults(artist),
  });

  const { handleSubmit } = methods;

  const existingId = artist?.id;

  React.useEffect(() => {
    if (existingId) {
      const defaults = generateDefaults(artist);
      methods.reset(defaults, { keepDirtyValues: true });
    }
  }, [artist, existingId, methods]);

  const { mutate: createArtist, isPending: isCreatePending } =
    useCreateArtistMutation();
  const { mutate: updateArtist, isPending: isUpdatePending } =
    useUpdateArtistMutation();
  const isPending = isCreatePending || isUpdatePending;
  const client = useQueryClient();

  const onSuccess = React.useCallback(
    (updated?: Artist) => {
      if (updated) {
        methods.reset(generateDefaults({ ...artist, ...updated }));
      }
      snackbar(t("updatedArtist"), { type: "success" });
    },
    [artist, methods, t, snackbar]
  );

  const onError = React.useCallback(() => {
    snackbar("Something went wrong with the API", { type: "warning" });
  }, [snackbar]);

  const onValidSubmit = React.useCallback(
    async (data: ArtistFormData) => {
      if (!userId) return;

      const sending = {
        urlSlug: data.urlSlug?.toLowerCase(),
        activityPub: data.activityPub,
        federatedStreaming: data.federatedStreaming,
        allowDirectMessages: data.allowDirectMessages,
        notifyOnSubscriptionEnd: data.notifyOnSubscriptionEnd,
        allowFediverseMentions: data.allowFediverseMentions,
        properties: { ...artist?.properties, ...data.properties },
      };

      if (existingId) {
        await updateArtist(
          { userId, artistId: existingId, body: sending },
          { onSuccess, onError }
        );
      } else {
        await createArtist({ userId, body: sending }, { onSuccess, onError });
      }

      const timeout = setTimeout(() => {
        client.invalidateQueries({
          predicate: (query) => {
            const shouldInvalidate = query.queryKey.find((obj) => {
              if (typeof obj === "string") {
                return obj
                  .toLowerCase()
                  .includes(QUERY_KEY_ARTISTS.toLowerCase());
              }
              return false;
            });

            return !!shouldInvalidate;
          },
        });

        snackbar(t("updated"), {
          type: "success",
        });
      }, 2000);
      return () => {
        clearTimeout(timeout);
      };
    },
    [userId, existingId, onSuccess, updateArtist, createArtist, onError]
  );

  if (!artist) {
    return null;
  }

  const sections = customizeSections(artist, hasOwnerRights);
  const shows = (key: CustomizeSectionKey) =>
    sections.some((section) => section.key === key);
  const section = (key: CustomizeSectionKey, children: React.ReactNode) =>
    shows(key) && (
      <section id={customizeSectionId(key)} className="scroll-mt-32">
        {children}
      </section>
    );

  return (
    <>
      <SideNavStickyHead>
        {isSideNavCollapsed && <CustomizeSectionNav sections={sections} />}
        <StickyActionsBar className="justify-end max-md:px-2">
          <ArtistButton
            type="submit"
            form={CUSTOMIZE_FORM_ID}
            disabled={isPending}
            isLoading={isPending}
          >
            {t("saveArtist")}
          </ArtistButton>
        </StickyActionsBar>
      </SideNavStickyHead>
      <SideNavLayout navWidth="12rem">
        {!isSideNavCollapsed && <CustomizeSectionNav sections={sections} />}
        <div className="min-w-0">
          <FormProvider {...methods}>
            <form id={CUSTOMIZE_FORM_ID} onSubmit={handleSubmit(onValidSubmit)}>
              {section("profile", <ArtistIdentitySection artist={artist} />)}
              {section("appearance", <AppearanceSection artist={artist} />)}
              {section("sales", <SalesSection artistId={artist.id} />)}
              {section("socialWeb", <SocialWebSection artist={artist} />)}
              {section("tabs", <CustomNamesForTabs />)}
              {section("layout", <LayoutSettings />)}
              {section(
                "messages",
                <MessagesSection
                  artist={artist}
                  onArtistUpdated={refetchArtist}
                />
              )}
            </form>
          </FormProvider>
          {section(
            "team",
            <ArtistFormSection>
              <ArtistManagers artist={artist} />
            </ArtistFormSection>
          )}
          {section(
            "labels",
            <>
              <LabelConfirmation />
              <ArtistPaymentReceiver artist={artist} />
            </>
          )}
          {section(
            "export",
            <>
              {userId === artist.userId &&
                profileHasCapability(artist, "catalogImport") && (
                  <ArtistFormSection>
                    <ProfileImportPanel artistId={artist.id} />
                  </ArtistFormSection>
                )}
              <ArtistFormSection>
                <ExportPanel
                  artistId={artist.id}
                  isLabelProfile={artist.type === "LABEL"}
                />
              </ArtistFormSection>
            </>
          )}
          {section("danger", <DeleteArtist />)}
        </div>
      </SideNavLayout>
    </>
  );
};

export default Index;
