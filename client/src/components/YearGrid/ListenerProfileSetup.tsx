import Button from "components/common/Button";
import ListenerSlugForm from "components/ProfileSetup/ListenerSlugForm";
import ProfileImagesFields from "components/ProfileSetup/ProfileImagesFields";
import React from "react";
import { useTranslation } from "react-i18next";
import { FaArrowRight } from "react-icons/fa";

const AddressStep: React.FC<{
  currentName?: string;
  onCreated: (profile: Artist) => void;
}> = ({ currentName, onCreated }) => {
  const { t } = useTranslation("translation", { keyPrefix: "yearGrid" });
  return (
    <ListenerSlugForm
      id="listener-profile-slug"
      label={t("slugLabel")}
      submitLabel={t("next")}
      submitIcon={<FaArrowRight />}
      currentName={currentName}
      onCreated={onCreated}
    >
      <h1>{t("pickSlugTitle")}</h1>
      <p className="m-0">{t("pickSlugIntro")}</p>
    </ListenerSlugForm>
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
