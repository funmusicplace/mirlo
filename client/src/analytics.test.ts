import { afterEach, describe, expect, it, vi } from "vitest";

import { initAnalytics, stripUmamiPayload } from "./analytics";

describe("analytics", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    document.head.innerHTML = "";
    delete window.mirloUmamiBeforeSend;
  });

  it("strips query params other than search and utm_*", () => {
    expect(
      stripUmamiPayload("event", {
        url: "https://mirlo.space/password-reset?token=secret&email=a%40b.c",
        referrer: "/checkout-complete?email=a%40b.c&utm_source=nl",
      })
    ).toEqual({
      url: "https://mirlo.space/password-reset",
      referrer: "/checkout-complete?utm_source=nl",
    });
  });

  it("keeps search terms and campaign params", () => {
    const payload = {
      url: "https://mirlo.space/search?search=noise&utm_campaign=winter",
      referrer: "https://example.com/",
    };
    expect(stripUmamiPayload("event", payload)).toEqual(payload);
  });

  it("points the Umami script at the hook", () => {
    vi.stubEnv("VITE_UMAMI_WEBSITE_ID", "site-id");
    initAnalytics();
    const script = document.head.querySelector("script");
    expect(script?.dataset.beforeSend).toBe("mirloUmamiBeforeSend");
    expect(window.mirloUmamiBeforeSend).toBe(stripUmamiPayload);
  });
});
