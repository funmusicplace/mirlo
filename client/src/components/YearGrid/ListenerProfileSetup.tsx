import Button from "components/common/Button";
import ContentPolicyCheckbox from "components/ProfileSetup/ContentPolicyCheckbox";
import ProfileImagesFields from "components/ProfileSetup/ProfileImagesFields";
import ProfileUrlField from "components/ProfileSetup/ProfileUrlField";
import { useCreateListenerProfileMutation } from "queries";
import React from "react";
import { FormProvider, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { FaArrowRight } from "react-icons/fa";
import useErrorHandler from "services/useErrorHandler";

const AddressStep: React.FC<{
  currentName?: string;
  onCreated: (profile: Artist) => void;
}> = ({ currentName, onCreated }) => {
  const { t } = useTranslation("translation", { keyPrefix: "yearGrid" });
  const errorHandler = useErrorHandler();
  const methods = useForm<{ urlSlug: string; confirmContentPolicy: boolean }>({
    defaultValues: { urlSlug: "", confirmContentPolicy: false },
  });
  const { mutateAsync: create, isPending } = useCreateListenerProfileMutation();

  const onSubmit = methods.handleSubmit(async ({ urlSlug }) => {
    try {
      onCreated(await create({ urlSlug }));
    } catch (e) {
      errorHandler(e);
    }
  });

  return (
    <FormProvider {...methods}>
      <form onSubmit={onSubmit} className="flex flex-col gap-2">
        <h1>{t("pickSlugTitle")}</h1>
        <p className="m-0">{t("pickSlugIntro")}</p>
        <ProfileUrlField
          id="listener-profile-slug"
          label={t("slugLabel")}
          currentName={currentName}
        />
        <ContentPolicyCheckbox />
        <Button type="submit" isLoading={isPending} endIcon={<FaArrowRight />}>
          {t("next")}
        </Button>
      </form>
    </FormProvider>
  );
};

const PicturesStep: React.FC<{ profile: Artist; onDone: () => void }> = ({
  profile,
  onDone,
}) => {
  const { t } = useTranslation("translation", { keyPrefix: "yearGrid" });
  return (
    <div className="flex flex-col gap-2">
      <h1>{t("picturesTitle")}</h1>
      <p className="m-0">{t("picturesIntro")}</p>
      <ProfileImagesFields profile={profile} />
      <Button type="button" onClick={onDone} endIcon={<FaArrowRight />}>
        {t("startMyYear")}
      </Button>
    </div>
  );
};

const ListenerProfileSetup: React.FC<{
  currentName?: string;
  onDone: () => void;
}> = ({ currentName, onDone }) => {
  const { t } = useTranslation("translation", { keyPrefix: "yearGrid" });
  const [created, setCreated] = React.useState<Artist>();

  return (
    <div className="flex max-w-2xl flex-col gap-2">
      <p className="m-0 text-sm">
        {t("setupStep", { number: created ? 2 : 1, total: 2 })}
      </p>
      {created ? (
        <PicturesStep profile={created} onDone={onDone} />
      ) : (
        <AddressStep currentName={currentName} onCreated={setCreated} />
      )}
    </div>
  );
};

export default ListenerProfileSetup;
