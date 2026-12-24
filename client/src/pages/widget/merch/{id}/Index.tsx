import { useQuery } from "@tanstack/react-query";
import { ButtonAnchor } from "components/common/Button";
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

  const cover = merch.images?.[0]?.sizes?.[600];
  const bgColor =
    merch.artist.properties?.colors?.background || "var(--mi-background-color)";

  return (
    <WidgetWrapper
      artistColors={merch.artist.properties?.colors}
      embeddedInMirlo={embeddedInMirlo}
      className="h-screen w-screen relative [&_a]:no-underline!"
    >
      <a href={merchUrl} {...newTab} className="absolute inset-0">
        {cover ? (
          <img
            src={cover}
            alt={merch.title}
            className="w-full h-full object-cover"
            loading="lazy"
            decoding="async"
          />
        ) : (
          <div className="w-full h-full bg-(--mi-darken-background-color)" />
        )}
      </a>
      <div
        className="absolute inset-x-0 bottom-0 px-6 py-3 flex items-center gap-4"
        style={{
          background: `linear-gradient(to bottom, color-mix(in srgb, ${bgColor} 85%, transparent) 0%, ${bgColor} 100%)`,
        }}
      >
        <div className="flex-1 min-w-0 flex flex-col">
          <a
            href={merchUrl}
            {...newTab}
            className="font-bold truncate hover:underline!"
          >
            {merch.title}
          </a>
          <a href={artistUrl} {...newTab} className="truncate hover:underline!">
            {merch.artist.name}
          </a>
        </div>
        <ButtonAnchor href={merchUrl} {...newTab} variant="pill">
          {t("buyMerch")}
        </ButtonAnchor>
      </div>
    </WidgetWrapper>
  );
};

export default Index;
