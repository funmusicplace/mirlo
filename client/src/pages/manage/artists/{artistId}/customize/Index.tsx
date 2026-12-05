import { css } from "@emotion/css";
import styled from "@emotion/styled";
import { useQueryClient } from "@tanstack/react-query";
import { ArtistButton } from "components/Artist/ArtistButtons";
import FormComponent from "components/common/FormComponent";
import { InputEl } from "components/common/Input";
import { SideNavLayout } from "components/common/SideNav";
import StickyActionsBar from "components/common/StickyActionsBar";
import { Toggle } from "components/common/Toggle";
import DeleteArtist from "components/ManageArtist/DeleteArtist";
import ApplyPlatformFeeButton from "components/ManageArtist/ManageArtistDetails/ApplyPlatformFeeButton";
import ArtistFormColors from "components/ManageArtist/ManageArtistDetails/ArtistFormColors";
import ArtistIdentitySection from "components/ManageArtist/ManageArtistDetails/ArtistIdentitySection";
import ArtistManagers from "components/ManageArtist/ManageArtistDetails/ArtistManagers";
import ArtistPaymentReceiver from "components/ManageArtist/ManageArtistDetails/ArtistPaymentReceiver";
import CustomizeSectionNav, {
  customizeSectionId,
  CustomizeSectionKey,
  customizeSections,
} from "components/ManageArtist/ManageArtistDetails/CustomizeSectionNav";
import CustomNamesForTabs from "components/ManageArtist/ManageArtistDetails/CustomNamesForTabs";
import ExportPanel from "components/ManageArtist/ManageArtistDetails/ExportPanel";
import FederatedStreamingToggle from "components/ManageArtist/ManageArtistDetails/FederatedStreamingToggle";
import LabelConfirmation from "components/ManageArtist/ManageArtistDetails/LabelConfirmation";
import LayoutSettings from "components/ManageArtist/ManageArtistDetails/LayoutSettings";
import ProfileImportPanel from "components/ManageArtist/ManageArtistDetails/ProfileImportPanel";
import ThankYouMessageEditors from "components/ManageArtist/ManageArtistDetails/ThankYouMessageEditors";
import PaymentSlider from "components/ManageArtist/ManageTrackGroup/AlbumFormComponents/PaymentSlider";
import SavingInput from "components/ManageArtist/ManageTrackGroup/AlbumFormComponents/SavingInput";
import UploadArtistImage from "components/ManageArtist/UploadArtistImage";
import { merge } from "lodash";
import { useCreateArtistMutation, useUpdateArtistMutation } from "queries";
import { QUERY_KEY_ARTISTS } from "queries/queryKeys";
import React from "react";
import { FormProvider, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useAuthContext } from "state/AuthContext";
import { useSnackbar } from "state/SnackbarContext";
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

  const activityPub = methods.watch("activityPub");
  const allowDirectMessages = methods.watch("allowDirectMessages");
  const notifyOnSubscriptionEnd = methods.watch("notifyOnSubscriptionEnd");
  const allowFediverseMentions = methods.watch("allowFediverseMentions");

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
    <SideNavLayout navWidth="12rem">
      <CustomizeSectionNav sections={sections} />
      <div className="min-w-0">
        <FormProvider {...methods}>
          <form onSubmit={handleSubmit(onValidSubmit)}>
            <StickyActionsBar className="justify-end">
              <ArtistButton
                type="submit"
                disabled={isPending}
                isLoading={isPending}
              >
                {t("saveArtist")}
              </ArtistButton>
            </StickyActionsBar>
            {section("profile", <ArtistIdentitySection artist={artist} />)}
            {section(
              "appearance",
              <ArtistFormSection>
                <div
                  className={css`
                    display: flex;
                    width: 100%;
                    margin-bottom: 1rem;
                    gap: 5%;
                    @media (max-width: ${bp.medium}px) {
                      flex-direction: column;
                    }
                  `}
                >
                  <div
                    className={css`
                      flex: 35%;
                      flex-direction: column;
                    `}
                  >
                    <FormComponent>
                      <ArtistFormColors />
                    </FormComponent>
                  </div>
                  <div
                    className={css`
                      flex: 55%;
                      @media (max-width: ${bp.medium}px) {
                        flex-direction: column;
                        padding-bottom: 2rem !important;
                      }
                    `}
                  >
                    <FormComponent>
                      <label>{t("backgroundImageLabel")}</label>
                      <UploadArtistImage
                        existing={artist}
                        imageTypeDescription={t("backgroundImageDescription")}
                        imageType="background"
                        height="auto"
                        width="100%"
                        maxDimensions="2500x2500"
                        maxSize="15mb"
                      />
                    </FormComponent>
                    <FormComponent>
                      <label
                        htmlFor="input-tile-background-image"
                        className="flex items-center gap-2"
                      >
                        <InputEl
                          aria-describedby="hint-tile-background-image"
                          id="input-tile-background-image"
                          type="checkbox"
                          {...methods.register(
                            "properties.tileBackgroundImage"
                          )}
                        />
                        <span>{t("tileImage")}</span>
                      </label>
                      <small id="hint-tile-background-image">
                        {t("tileImageDescription")}
                      </small>
                    </FormComponent>
                  </div>
                </div>
              </ArtistFormSection>
            )}
            {section(
              "sales",
              <ArtistFormSection className="flex-col">
                <FormComponent className="w-full max-w-[500px]">
                  <PaymentSlider
                    label={t("defaultPlatformFee")}
                    url={`manage/artists/${artist.id}`}
                    ariaDescribedBy="hint-default-platform-fee"
                    keyName="defaultPlatformFee"
                    extraData={{
                      artistId: 0,
                    }}
                  />
                  <small id="hint-default-platform-fee">
                    {t("defaultPlatformFeeDescription")}
                  </small>
                  <ApplyPlatformFeeButton artistId={artist.id} />
                </FormComponent>
                <FormComponent className="w-full max-w-[300px]">
                  <label>{t("maxFreePlays")}</label>
                  <SavingInput
                    type="number"
                    min={0}
                    step={1}
                    placeholder=""
                    url={`manage/artists/${artist.id}`}
                    formKey="maxFreePlays"
                  />
                  <small>{t("maxFreePlaysDescription")}</small>
                </FormComponent>
              </ArtistFormSection>
            )}
            {section(
              "socialWeb",
              <ArtistFormSection className="flex-col">
                <FormComponent>
                  <Toggle
                    ariaDescribedBy="hint-enable-activity-pub"
                    label={t("enableActivityPub")}
                    toggled={activityPub}
                    onClick={() => {
                      methods.setValue("activityPub", !activityPub);
                    }}
                  />
                  <small id="hint-enable-activity-pub">
                    {t("makeSearchable")}
                  </small>
                </FormComponent>
                {activityPub && (
                  <FormComponent>
                    <Toggle
                      id="input-allow-fediverse-mentions"
                      ariaDescribedBy="hint-allow-fediverse-mentions"
                      label={t("allowFediverseMentions")}
                      toggled={allowFediverseMentions}
                      onClick={() => {
                        methods.setValue(
                          "allowFediverseMentions",
                          !allowFediverseMentions
                        );
                      }}
                    />
                    <small id="hint-allow-fediverse-mentions">
                      {t("allowFediverseMentionsDescription")}
                    </small>
                  </FormComponent>
                )}
                {!artist.isListenerProfile && <FederatedStreamingToggle />}
                {!artist.isListenerProfile && (
                  <FormComponent>
                    <Toggle
                      ariaDescribedBy="hint-allow-direct-messages"
                      label={t("allowDirectMessages")}
                      toggled={allowDirectMessages}
                      onClick={() => {
                        methods.setValue(
                          "allowDirectMessages",
                          !allowDirectMessages
                        );
                      }}
                    />
                    <small id="hint-allow-direct-messages">
                      {t("allowDirectMessagesDescription")}
                    </small>
                  </FormComponent>
                )}
              </ArtistFormSection>
            )}
            {section("tabs", <CustomNamesForTabs />)}
            {section("layout", <LayoutSettings />)}
            {section(
              "messages",
              <ArtistFormSection className="flex-col">
                <ThankYouMessageEditors
                  artist={artist}
                  onArtistUpdated={refetchArtist}
                />
                <FormComponent>
                  <Toggle
                    ariaDescribedBy="hint-notify-on-subscription-end"
                    label={t("notifyOnSubscriptionEnd")}
                    toggled={notifyOnSubscriptionEnd}
                    onClick={() => {
                      methods.setValue(
                        "notifyOnSubscriptionEnd",
                        !notifyOnSubscriptionEnd
                      );
                    }}
                  />
                  <small id="hint-notify-on-subscription-end">
                    {t("notifyOnSubscriptionEndDescription")}
                  </small>
                </FormComponent>
              </ArtistFormSection>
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
            {userId === artist.userId && !artist.isLabelProfile && (
              <ArtistFormSection>
                <ProfileImportPanel artistId={artist.id} />
              </ArtistFormSection>
            )}
            <ArtistFormSection>
              <ExportPanel
                artistId={artist.id}
                isLabelProfile={artist.isLabelProfile}
              />
            </ArtistFormSection>
          </>
        )}
        {section("danger", <DeleteArtist />)}
      </div>
    </SideNavLayout>
  );
};

export default Index;
