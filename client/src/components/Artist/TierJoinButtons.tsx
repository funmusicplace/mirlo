import { ButtonProps } from "components/common/Button";
import React from "react";
import { useTranslation } from "react-i18next";
import { useAuthContext } from "state/AuthContext";

import { ArtistButton } from "./ArtistButtons";
import ArtistVariableSupport from "./ArtistVariableSupport";

type SupportButtonProps = { size?: ButtonProps["size"]; className?: string };

const SoldOutButton: React.FC<{ button?: SupportButtonProps }> = ({
  button,
}) => {
  const { t } = useTranslation("translation", { keyPrefix: "artist" });
  return (
    <ArtistButton
      disabled
      size={button?.size ?? "big"}
      className={button?.className ?? "w-full"}
    >
      {t("tierSoldOut")}
    </ArtistButton>
  );
};

export const TierSupportButton: React.FC<{
  tier: ArtistSubscriptionTier;
  button?: SupportButtonProps;
}> = ({ tier, button }) => {
  const { user } = useAuthContext();
  const holdsTier = user?.artistUserSubscriptions?.some(
    (sub) => sub.artistSubscriptionTier.id === tier.id
  );
  if (tier.isSoldOut && !holdsTier) {
    return <SoldOutButton button={button} />;
  }
  return <ArtistVariableSupport tier={tier} button={button} />;
};

export const TierSwitchButton: React.FC<{
  tier: ArtistSubscriptionTier;
  onClick: () => void;
  isLoading?: boolean;
}> = ({ tier, onClick, isLoading }) => {
  const { t } = useTranslation("translation", { keyPrefix: "artist" });
  if (tier.isSoldOut) {
    return <SoldOutButton />;
  }
  return (
    <ArtistButton onClick={onClick} isLoading={isLoading}>
      {t("chooseThisSubscription")}
    </ArtistButton>
  );
};
