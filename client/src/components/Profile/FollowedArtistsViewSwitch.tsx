import Button from "components/common/Button";
import { useTranslation } from "react-i18next";
import { BsGrid, BsList } from "react-icons/bs";

const ViewButton: React.FC<{
  active: boolean;
  icon: React.ReactElement;
  label: string;
  onClick: () => void;
}> = ({ active, icon, label, onClick }) => (
  <Button
    onlyIcon
    variant={active ? "outlined" : "transparent"}
    startIcon={icon}
    aria-label={label}
    aria-pressed={active}
    onClick={onClick}
  />
);

const FollowedArtistsViewSwitch: React.FC<{
  asList: boolean;
  setAsList: (asList: boolean) => void;
}> = ({ asList, setAsList }) => {
  const { t } = useTranslation("translation", { keyPrefix: "profile" });

  return (
    <>
      <ViewButton
        active={!asList}
        icon={<BsGrid />}
        label={t("showAsGrid")}
        onClick={() => setAsList(false)}
      />
      <ViewButton
        active={asList}
        icon={<BsList />}
        label={t("showAsList")}
        onClick={() => setAsList(true)}
      />
    </>
  );
};

export default FollowedArtistsViewSwitch;
