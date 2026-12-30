import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArtistButton,
  ArtistButtonLink,
} from "components/Artist/ArtistButtons";
import ImageWithPlaceholder from "components/common/ImageWithPlaceholder";
import Pill from "components/common/Pill";
import React from "react";
import { useTranslation } from "react-i18next";
import { AiOutlineDrag } from "react-icons/ai";
import { FaEdit, FaEye } from "react-icons/fa";
import { ImWarning } from "react-icons/im";
import { getMerchUrl } from "utils/artist";

import {
  MerchCatalogNumberField,
  MerchPriceField,
  MerchStockField,
  MerchVisibilityField,
} from "./MerchInlineFields";

const SortableMerchItem: React.FC<{ artist: Artist; item: Merch }> = ({
  artist,
  item,
}) => {
  const { t } = useTranslation("translation", { keyPrefix: "manageMerch" });
  const { t: tManage } = useTranslation("translation", {
    keyPrefix: "manageArtist",
  });
  const {
    attributes,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    transition,
  } = useSortable({ id: item.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <li
      ref={setNodeRef}
      style={style}
      className="gap-4 max-md:flex-wrap"
      {...attributes}
    >
      <div className="flex min-w-0 flex-1 items-start gap-4">
        <ArtistButton
          className="cursor-grab touch-none"
          {...listeners}
          ref={setActivatorNodeRef}
          startIcon={<AiOutlineDrag />}
          aria-label={t("reorder") ?? "reorder"}
        />
        <ImageWithPlaceholder
          src={item.images?.[0]?.sizes?.[60]}
          alt={item.title}
          size={60}
          className="w-[60px] shrink-0"
          square
          objectFit="contain"
        />
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-medium break-words">{item.title}</span>
            {!item.isPublic && (
              <Pill variant="warning" className="max-w-full">
                <ImWarning />
                {t("notPublic")}
              </Pill>
            )}
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            <MerchCatalogNumberField item={item} />
            <MerchPriceField item={item} />
            <MerchStockField item={item} />
            <MerchVisibilityField item={item} />
          </div>
        </div>
      </div>
      <div className="flex shrink-0 gap-2 max-md:w-full max-md:justify-end">
        <ArtistButtonLink
          to={item.id}
          variant="transparent"
          startIcon={<FaEdit />}
          onlyIcon
        >
          {t("edit")}
        </ArtistButtonLink>
        <ArtistButtonLink
          to={getMerchUrl(artist, item)}
          variant={item.isPublic ? "transparent" : "dashed"}
          startIcon={<FaEye />}
          onlyIcon
        >
          {item.isPublic ? tManage("viewLive") : tManage("preview")}
        </ArtistButtonLink>
      </div>
    </li>
  );
};

export default SortableMerchItem;
