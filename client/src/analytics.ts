/**
 * Loads the Umami tracking script (self-hosted, see render.yaml).
 *
 * Only runs when VITE_UMAMI_WEBSITE_ID is set — it's unset in local dev so
 * no events are recorded there. Umami automatically tracks SPA route
 * changes by hooking the History API, so loading the script once is enough.
 */
type UmamiPayload = { url?: string; referrer?: string };

declare global {
  interface Window {
    mirloUmamiBeforeSend?: typeof stripUmamiPayload;
  }
}

const isTrackedParam = (key: string) =>
  key === "search" || key.startsWith("utm_");

const stripQuery = (value?: string) => {
  if (!value) {
    return value;
  }
  const url = new URL(value, window.location.origin);
  for (const key of Array.from(url.searchParams.keys())) {
    if (!isTrackedParam(key)) {
      url.searchParams.delete(key);
    }
  }
  return value.startsWith("/")
    ? `${url.pathname}${url.search}${url.hash}`
    : url.toString();
};

export const stripUmamiPayload = <T extends UmamiPayload>(
  _type: string,
  payload: T
): T => ({
  ...payload,
  url: stripQuery(payload.url),
  referrer: stripQuery(payload.referrer),
});

export const initAnalytics = () => {
  const websiteId = import.meta.env.VITE_UMAMI_WEBSITE_ID;
  if (!websiteId) {
    return;
  }

  window.mirloUmamiBeforeSend = stripUmamiPayload;

  const script = document.createElement("script");
  script.defer = true;
  script.src =
    import.meta.env.VITE_UMAMI_SRC ?? "https://stats.mirlo.space/script.js";
  script.dataset.websiteId = websiteId;
  script.dataset.beforeSend = "mirloUmamiBeforeSend";
  document.head.appendChild(script);
};
