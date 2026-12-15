import { useFollowEmailsMutation } from "queries/artists";
import React from "react";
import { useTranslation } from "react-i18next";
import useErrorHandler from "services/useErrorHandler";
import { useAuthContext } from "state/AuthContext";

import { Toggle } from "./Toggle";

const FollowEmailToggle: React.FC<{
  artist: Pick<Artist, "id" | "name">;
}> = ({ artist }) => {
  const { t } = useTranslation("translation", { keyPrefix: "artist" });
  const { user } = useAuthContext();
  const errorHandler = useErrorHandler();
  const { mutate, isPending } = useFollowEmailsMutation();

  const subscriptions =
    user?.artistUserSubscriptions?.filter(
      (s) => s.artistSubscriptionTier.artistId === artist.id
    ) ?? [];

  if (subscriptions.length === 0) {
    return null;
  }

  return (
    <Toggle
      label={t("emailMeUpdates", { artistName: artist.name })}
      labelClassName="text-sm"
      toggled={subscriptions.some((s) => s.receiveEmail !== false)}
      disabled={isPending}
      onClick={(receiveEmail) =>
        mutate(
          { artistId: artist.id, receiveEmail },
          { onError: (e) => errorHandler(e) }
        )
      }
    />
  );
};

export default FollowEmailToggle;
