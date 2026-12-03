const SYNOPSIS_MAX_LENGTH = 256;
const BACKGROUND_ALPHA = 30;

type EnoField =
  | { kind: "value"; key: string; value: string | null | undefined }
  | { kind: "flag"; key: string }
  | { kind: "list"; key: string; items: string[] }
  | { kind: "entries"; key: string; entries: Record<string, string> | null }
  | { kind: "block"; key: string; content: string | null | undefined };

const singleLine = (value: string) => value.replace(/\s+/g, " ").trim();

const blockDelimiter = (key: string, content: string) => {
  const delimiterLine = new RegExp(`^\\s*(-{2,})\\s*${key}\\s*$`);
  const longest = Math.max(
    1,
    ...content
      .split("\n")
      .map((line) => line.match(delimiterLine)?.[1].length ?? 0)
  );
  return `${"-".repeat(longest + 1)} ${key}`;
};

const renderField = (field: EnoField): string | null => {
  switch (field.kind) {
    case "flag":
      return field.key;
    case "value": {
      const value = field.value ? singleLine(field.value) : "";
      return value ? `${field.key}: ${value}` : null;
    }
    case "list": {
      const items = field.items.map(singleLine).filter(Boolean);
      return items.length > 0
        ? [`${field.key}:`, ...items.map((item) => `- ${item}`)].join("\n")
        : null;
    }
    case "entries": {
      const entries = Object.entries(field.entries ?? {});
      return entries.length > 0
        ? [
            `${field.key}:`,
            ...entries.map(([name, value]) => `${name} = ${singleLine(value)}`),
          ].join("\n")
        : null;
    }
    case "block": {
      const content = field.content?.replace(/\r\n?/g, "\n").trim();
      if (!content) {
        return null;
      }
      const delimiter = blockDelimiter(field.key, content);
      return [delimiter, content, delimiter].join("\n");
    }
  }
};

export const renderEnoManifest = (fields: EnoField[]) =>
  `${fields
    .map(renderField)
    .filter((line): line is string => line !== null)
    .join("\n")}\n`;

export const faircampPermalink = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

export const uniquePermalink = (taken: Set<string>, value: string) => {
  const base = faircampPermalink(value) || "release";
  let permalink = base;
  let suffix = 2;
  while (taken.has(permalink)) {
    permalink = `${base}-${suffix}`;
    suffix += 1;
  }
  taken.add(permalink);
  return permalink;
};

export const markdownWithHardBreaks = (text: string | null | undefined) =>
  text?.replace(/\r\n?/g, "\n").replace(/([^\n])\n(?=[^\n])/g, "$1  \n");

const synopsis = (text: string | null | undefined) => {
  const plain = text ? singleLine(text) : "";
  return plain.length > SYNOPSIS_MAX_LENGTH
    ? `${plain.slice(0, SYNOPSIS_MAX_LENGTH - 1).trimEnd()}…`
    : plain;
};

export const faircampDate = (date: Date | null | undefined) =>
  date ? date.toISOString().slice(0, 10) : undefined;

export const faircampPrice = ({
  minPrice,
  currency,
  isPriceFixed,
}: {
  minPrice: number;
  currency: string;
  isPriceFixed: boolean;
}) =>
  `${currency.toUpperCase()} ${(minPrice / 100).toFixed(2).replace(/\.00$/, "")}${isPriceFixed ? "" : "+"}`;

const absoluteUrl = (url: string) => {
  const trimmed = url.trim();
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
    return trimmed;
  }
  return trimmed.includes("@") && !trimmed.includes("/")
    ? `mailto:${trimmed}`
    : `https://${trimmed}`;
};

export const faircampLink = (link: { url: string; label?: string | null }) => {
  const url = absoluteUrl(link.url);
  return link.label ? `${link.label} ${url}` : url;
};

export const siteManifest = ({
  title,
  downloadFormats,
}: {
  title: string;
  downloadFormats: string[];
}) =>
  renderEnoManifest([
    { kind: "value", key: "title", value: title },
    {
      kind: "list",
      key: "*.download_formats",
      items: downloadFormats,
    },
  ]);

const themeBackground = (backgroundImage: string | undefined) =>
  backgroundImage
    ? {
        background_image: backgroundImage,
        background_alpha: String(BACKGROUND_ALPHA),
      }
    : null;

export const artistManifest = ({
  name,
  permalink,
  backgroundImage,
  shortDescription,
  bio,
  links,
}: {
  name: string;
  permalink: string;
  backgroundImage?: string;
  shortDescription?: string | null;
  bio?: string | null;
  links: { url: string; label?: string | null }[];
}) =>
  renderEnoManifest([
    { kind: "value", key: "name", value: name },
    { kind: "value", key: "permalink", value: permalink },
    { kind: "list", key: "links", items: links.map(faircampLink) },
    {
      kind: "entries",
      key: "theme.dark",
      entries: themeBackground(backgroundImage),
    },
    {
      kind: "entries",
      key: "theme.light",
      entries: themeBackground(backgroundImage),
    },
    { kind: "flag", key: "homepage" },
    { kind: "block", key: "synopsis", content: synopsis(shortDescription) },
    { kind: "block", key: "more", content: markdownWithHardBreaks(bio) },
  ]);

export type FaircampReleaseVisibility = "public" | "unlisted" | "offline";

export type FaircampDownloadAccess = "free" | "paycurtain" | "disabled";

export const multitrackManifest = ({
  title,
  permalink,
  released,
  artists,
  cover,
  coverDescription,
  visibility,
  downloadAccess,
  price,
  about,
  paymentInfo,
}: {
  title: string;
  permalink: string;
  released?: string;
  artists: string[];
  cover?: string;
  coverDescription?: string | null;
  visibility: FaircampReleaseVisibility;
  downloadAccess: FaircampDownloadAccess;
  price?: string;
  about?: string | null;
  paymentInfo?: string;
}) =>
  renderEnoManifest([
    { kind: "value", key: "title", value: title },
    { kind: "value", key: "permalink", value: permalink },
    { kind: "value", key: "released", value: released },
    { kind: "list", key: "artists", items: artists },
    { kind: "value", key: "cover", value: cover },
    { kind: "value", key: "cover_description", value: coverDescription },
    { kind: "value", key: "order", value: "track_number_asc" },
    {
      kind: "value",
      key: "visibility",
      value: visibility === "public" ? undefined : visibility,
    },
    { kind: "value", key: "download_access", value: downloadAccess },
    { kind: "value", key: "price", value: price },
    { kind: "block", key: "payment_info", content: paymentInfo },
    { kind: "block", key: "more", content: markdownWithHardBreaks(about) },
  ]);
