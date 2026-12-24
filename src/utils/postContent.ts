import * as cheerio from "cheerio";
import { compact, uniq } from "lodash";
import sanitizeHtml from "sanitize-html";

import { originOf } from "./clientUrl";
import { getClient } from "./getClient";
import { storedImageFileUrl } from "./images";

export type ContentImage = {
  image: { id: string; url: string[]; keyPrefix: string | null };
};

export const postImagesForContent = {
  select: { image: { select: { id: true, url: true, keyPrefix: true } } },
} as const;

const imageIdInUrlRegex =
  /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:-x\d+)?\.[a-z0-9]+(?:[?#].*)?$/i;

export const addImageRefs = (content: string, imageIds: string[]) => {
  if (!/<img\b/i.test(content)) {
    return content;
  }
  const $ = cheerio.load(content, null, false);
  let changed = false;
  $("img:not([data-image-id])").each((_, el) => {
    const id = $(el).attr("src")?.match(imageIdInUrlRegex)?.[1].toLowerCase();
    if (id && imageIds.includes(id)) {
      $(el).attr("data-image-id", id);
      changed = true;
    }
  });
  return changed ? $.html() : content;
};

export const resolveImageRefs = (content: string, images: ContentImage[]) => {
  if (!content.includes("data-image-id")) {
    return content;
  }
  const $ = cheerio.load(content, null, false);
  $("img[data-image-id]").each((_, el) => {
    const image = images.find(
      (i) => i.image.id === $(el).attr("data-image-id")
    )?.image;
    if (image) {
      $(el).attr("src", storedImageFileUrl(image));
    }
  });
  return $.html();
};

const cssColor =
  /^(#[0-9a-f]{3,8}|(rgb|rgba|hsl|hsla)\([\d\s.,%deg/]+\)|[a-z]+)$/i;

const postContentSanitizeOptions: sanitizeHtml.IOptions = {
  allowedTags: [
    ...sanitizeHtml.defaults.allowedTags,
    "img",
    "iframe",
    "del",
    "ins",
    "strike",
  ],
  allowedAttributes: {
    "*": ["class", "style", "dir", "title", "data-*"],
    a: ["href", "name", "target", "rel"],
    img: ["src", "srcset", "alt", "width", "height", "loading"],
    iframe: [
      "src",
      "width",
      "height",
      "frameborder",
      "allowfullscreen",
      "allow",
      "loading",
      "referrerpolicy",
    ],
    ol: ["start", "type", "reversed"],
    li: ["value"],
    td: ["colspan", "rowspan"],
    th: ["colspan", "rowspan"],
    col: ["span", "width"],
  },
  allowedStyles: {
    "*": {
      color: [cssColor],
      "background-color": [cssColor],
      "text-align": [/^(left|right|center|justify|start|end)$/],
      "font-weight": [/^(normal|bold|bolder|lighter|\d{3})$/],
      "font-style": [/^(normal|italic|oblique)$/],
      "text-decoration": [/^(none|underline|line-through|overline)$/],
    },
  },
  allowedSchemes: ["http", "https", "mailto", "tel"],
  allowedSchemesByTag: {
    img: ["http", "https", "data"],
    iframe: ["http", "https"],
  },
  transformTags: {
    iframe: (tagName, attribs) => ({
      tagName,
      attribs: { ...attribs, allow: "autoplay; fullscreen" },
    }),
  },
};

const withoutImagesSanitizeOptions: sanitizeHtml.IOptions = {
  ...postContentSanitizeOptions,
  allowedTags: (postContentSanitizeOptions.allowedTags || []).filter(
    (tag) => tag !== "img"
  ),
};

export const sanitizePostContent = (
  content: string,
  { images = true }: { images?: boolean } = {}
) =>
  sanitizeHtml(
    content,
    images ? postContentSanitizeOptions : withoutImagesSanitizeOptions
  );

export const sanitizeProfileEmailMessages = <T>(properties: T): T => {
  const emails = (properties as { emails?: Record<string, unknown> } | null)
    ?.emails;
  if (!emails || typeof emails !== "object") {
    return properties;
  }
  return {
    ...properties,
    emails: Object.fromEntries(
      Object.entries(emails).map(([key, value]) => [
        key,
        typeof value === "string" ? sanitizePostContent(value) : value,
      ])
    ),
  };
};

export const preparePostContent = async (
  content: string,
  imageIds: string[] = [],
  { images = true }: { images?: boolean } = {}
) =>
  stripWidgetHosts(
    addImageRefs(sanitizePostContent(content, { images }), imageIds),
    await ownWidgetOrigins()
  );

export const WIDGET_PATH = /^\/widget\/(track|trackGroup)\/(\d+)/;
const ANY_WIDGET_PATH = /^\/widget\/(track|trackGroup|merch)\//;

export const widgetBaseUrl = () =>
  (process.env.API_DOMAIN ?? "").replace(/\/+$/, "");

export const ownWidgetOrigins = async () =>
  uniq(
    compact([
      originOf(widgetBaseUrl()),
      originOf((await getClient()).applicationUrl),
    ])
  );

export const stripWidgetHosts = (content: string, origins: string[]) => {
  if (!/<iframe\b/i.test(content)) {
    return content;
  }
  const $ = cheerio.load(content, null, false);
  let changed = false;
  $("iframe[src]").each((_, el) => {
    let url: URL;
    try {
      url = new URL($(el).attr("src") ?? "");
    } catch {
      return;
    }
    if (origins.includes(url.origin) && ANY_WIDGET_PATH.test(url.pathname)) {
      $(el).attr("src", `${url.pathname}${url.search}${url.hash}`);
      changed = true;
    }
  });
  return changed ? $.html() : content;
};

export const resolveWidgetPaths = (content: string) => {
  const base = widgetBaseUrl();
  if (!base || !content.includes("/widget/")) {
    return content;
  }
  const $ = cheerio.load(content, null, false);
  let changed = false;
  $("iframe[src]").each((_, el) => {
    const src = $(el).attr("src") ?? "";
    if (ANY_WIDGET_PATH.test(src)) {
      $(el).attr("src", `${base}${src}`);
      changed = true;
    }
  });
  return changed ? $.html() : content;
};

export const resolveFundraiserDescription = <
  T extends { description?: string | null },
>(
  fundraiser: T
): T => ({
  ...fundraiser,
  description: fundraiser.description
    ? resolveWidgetPaths(fundraiser.description)
    : fundraiser.description,
});

export const resolvePostContent = (post: {
  content?: string | null;
  images: ContentImage[];
}) => {
  return post.content
    ? resolveWidgetPaths(resolveImageRefs(post.content, post.images))
    : post.content;
};
