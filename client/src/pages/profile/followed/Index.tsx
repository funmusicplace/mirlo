import Box from "components/common/Box";
import WidthContainer from "components/common/WidthContainer";
import FollowedArtists from "components/Profile/FollowedArtists";
import FollowedArtistsViewSwitch from "components/Profile/FollowedArtistsViewSwitch";
import FilterGroup from "components/Profile/UserNotificationFeed/FilterGroup";
import React from "react";
import { useTranslation } from "react-i18next";
import { useAuthContext } from "state/AuthContext";

type Filter = "all" | "follows" | "subscriptions";

function Index() {
  const { t } = useTranslation("translation", { keyPrefix: "profile" });
  const { user } = useAuthContext();
  const [filter, setFilter] = React.useState<Filter>("all");
  const [asList, setAsList] = React.useState(false);

  if (!user) {
    return null;
  }

  const subs = (user.artistUserSubscriptions ?? []).filter(
    (s) => s.artistSubscriptionTier.artist.type !== "LISTENER"
  );
  const items = subs.filter((s) => {
    if (filter === "all") return true;
    if (filter === "follows") return s.artistSubscriptionTier.isDefaultTier;
    return !s.artistSubscriptionTier.isDefaultTier;
  });

  const emptyKey =
    filter === "subscriptions" ? "noSubscriptionsYet" : "noFollowedArtistsYet";

  return (
    <div className="p-(--mi-side-paddings-xsmall)">
      <WidthContainer variant="big" justify="center">
        <div className="flex items-center gap-2">
          <h1 className="mr-auto">{t("followedArtists")}</h1>
          <FollowedArtistsViewSwitch asList={asList} setAsList={setAsList} />
        </div>
        <FilterGroup
          legend={t("profileFilterLegend")}
          name="profile-filter"
          options={[
            { value: "all", label: t("filterAll") },
            { value: "follows", label: t("filterFollows") },
            { value: "subscriptions", label: t("filterSubscriptions") },
          ]}
          value={filter}
          onChange={(value) => setFilter(value as Filter)}
        />
        {items.length === 0 ? (
          <Box>{t(emptyKey)}</Box>
        ) : (
          <FollowedArtists subscriptions={items} asList={asList} />
        )}
      </WidthContainer>
    </div>
  );
}

export default Index;
