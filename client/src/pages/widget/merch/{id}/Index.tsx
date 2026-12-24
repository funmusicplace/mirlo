import { useQuery } from "@tanstack/react-query";
import ImageWithPlaceholder from "components/common/ImageWithPlaceholder";
import Money from "components/common/Money";
import { WidgetWrapper } from "components/Widget/utils";
import { queryMerch } from "queries/merch";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";
import { getArtistUrl, getMerchUrl } from "utils/artist";
import { isEmbeddedInMirlo } from "utils/widgetContext";

import { CLIENT_ROOT } from "../../../../constants";

const newTab = { target: "_blank", rel: "noopener noreferrer" };

const Index = () => {
  const { t } = useTranslation("translation", { keyPrefix: "merchWidget" });
  const params = useParams();
  const { data: merch, isLoading } = useQuery(
    queryMerch({ merchId: params.id ?? "", artistId: "" })
  );
  const embeddedInMirlo = isEmbeddedInMirlo();

  if (isLoading) {
    return null;
  }

  if (!merch?.artist) {
    return (
      <div className="[border:var(--mi-border)] flex w-full justify-center p-4">
        {t("merchDoesntExist")}
      </div>
    );
  }

  const origin = embeddedInMirlo ? "" : CLIENT_ROOT;
  const merchUrl = `${origin}${getMerchUrl(merch.artist, merch)}`;
  const artistUrl = `${origin}${getArtistUrl(merch.artist)}`;

  return (
    <WidgetWrapper
      artistColors={merch.artist.properties?.colors}
      embeddedInMirlo={embeddedInMirlo}
      className="h-screen [&_a]:no-underline!"
    >
      <a href={merchUrl} {...newTab} className="shrink-0 h-full aspect-square">
        <ImageWithPlaceholder
          src={merch.images?.[0]?.sizes?.[600]}
          alt={merch.title}
          size={600}
          square
          objectFit="cover"
        />
      </a>
      <div className="flex flex-col justify-center gap-1 min-w-0 p-4 border-l border-current/20">
        <a
          href={merchUrl}
          {...newTab}
          className="text-xl font-bold truncate max-sm:text-base"
        >
          {merch.title}
        </a>
        <a href={artistUrl} {...newTab} className="truncate">
          {merch.artist.name}
        </a>
        <Money amount={merch.minPrice / 100} currency={merch.currency} />
        <a
          href={merchUrl}
          {...newTab}
          className="mt-2 self-start rounded px-4 py-2 bg-(--mi-button-color) text-(--mi-button-text-color)!"
        >
          {t("viewMerch")}
        </a>
      </div>
    </WidgetWrapper>
  );
};

export default Index;
