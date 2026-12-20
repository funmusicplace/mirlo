import { describe, expect, test } from "vitest";

import {
  profileHasCapability,
  profileLacksAllCapabilities,
  profileLacksCapability,
} from "./profileCapabilities";

describe("profile capabilities", () => {
  const listener = {
    capabilities: ["posts", "yearGrid"] as ProfileCapability[],
  };

  test("treats missing capabilities as unknown, never as a refusal", () => {
    expect(profileLacksCapability({}, "tips")).toBe(false);
    expect(profileLacksAllCapabilities({}, ["support", "tips"])).toBe(false);
    expect(profileHasCapability({}, "tips")).toBe(false);
  });

  test("reports what a listener profile lacks", () => {
    expect(profileLacksCapability(listener, "tips")).toBe(true);
    expect(profileLacksCapability(listener, "posts")).toBe(false);
    expect(profileLacksAllCapabilities(listener, ["support", "tips"])).toBe(
      true
    );
    expect(profileLacksAllCapabilities(listener, ["posts", "tips"])).toBe(
      false
    );
  });
});
