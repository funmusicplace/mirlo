import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArtistButton,
  ArtistButtonLink,
} from "components/Artist/ArtistButtons";
import ArtistSupportBox from "components/Artist/ArtistSupportBox";
import Pill from "components/common/Pill";
import React from "react";
import { useTranslation } from "react-i18next";
import { AiOutlineDrag } from "react-icons/ai";
import { FaEdit } from "react-icons/fa";
import { getArtistManageTiersUrl, getArtistTierUrl } from "utils/artist";

const ManageSubscriptionTierBox: React.FC<{
  tier: ArtistSubscriptionTier;
  artist: Artist;
}> = ({ tier, artist }) => {
  const { t } = useTranslation("translation", {
    keyPrefix: "subscriptionForm",
  });

  const {
    attributes,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    transition,
  } = useSortable({ id: tier.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div ref={setNodeRef} style={style} {...attributes}>
      <ArtistSupportBox
        subscriptionTier={tier}
        preview
        actionStrip={
          <>
            <div className="flex items-center gap-2">
              <ArtistButtonLink
                variant="transparent"
                size="compact"
                to={getArtistTierUrl(artist, tier)}
              >
                {t("viewTierPage")}
              </ArtistButtonLink>
              {tier.hiddenAt && <Pill variant="tint">{t("hidden")}</Pill>}
            </div>
            <div className="flex items-center gap-1">
              <ArtistButton
                variant="transparent"
                size="compact"
                className="cursor-grab touch-none"
                {...listeners}
                ref={setActivatorNodeRef}
                aria-label={t("reorderTier")}
                startIcon={<AiOutlineDrag />}
              />
              <ArtistButtonLink
                variant="transparent"
                size="compact"
                startIcon={<FaEdit />}
                onlyIcon
                to={`${getArtistManageTiersUrl(artist.id)}/${tier.id}`}
              >
                {t("editTier")}
              </ArtistButtonLink>
            </div>
          </>
        }
      />
    </div>
  );
};

export default ManageSubscriptionTierBox;
