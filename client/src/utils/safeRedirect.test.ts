import { describe, expect, it } from "vitest";

import { safeRedirect, withRedirect } from "./safeRedirect";

describe("safeRedirect", () => {
  it("keeps paths on this site", () => {
    expect(safeRedirect("/profile/year/2026?a=1")).toBe(
      "/profile/year/2026?a=1"
    );
  });

  it.each([
    null,
    "",
    "profile",
    "https://evil.example/",
    "//evil.example/",
    "/\\evil.example/",
  ])("drops %s", (value) => {
    expect(safeRedirect(value)).toBeUndefined();
  });
});

describe("withRedirect", () => {
  it("adds an encoded redirect", () => {
    expect(withRedirect("/signup", "/profile/year/2026")).toBe(
      "/signup?redirect=%2Fprofile%2Fyear%2F2026"
    );
  });

  it("leaves the path alone without one", () => {
    expect(withRedirect("/signup", undefined)).toBe("/signup");
  });
});
